import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  Theatre,
  TheatreScreen,
  TheatreSeat,
  SeatQRCode,
  QRScanLog,
  ShowSession,
  SeatOrderingSession,
  AuditLog,
} from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, optionalAuthenticate, requireActor, requirePartnerPermission, assertTheatreAccess } from '../middleware/auth';
import { qrValidationLimiter } from '../middleware/rateLimit';
import { extractTokenFromQrInput, hashQrToken } from '../utils/crypto';
import {
  generateSeatQRCodesBulk,
  regenerateSingleQR,
  generateQrPngBuffer,
  generateQrSvgString,
  fetchPrintableQrItems,
  streamQrZipDownload,
  streamPrintableQrPdf,
} from '../services/qrService';

export const adminQrRouter = Router();
export const customerQrRouter = Router();

// --- ADMIN / AUTHORIZED PARTNER QR MANAGEMENT ---
adminQrRouter.use(authenticate, requireActor('admin', 'partner'));

adminQrRouter.post(
  '/generate',
  requireActor('admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      seatId: z.string(),
    });
    const { seatId } = schema.parse(req.body);
    const result = await generateSeatQRCodesBulk({
      seatIds: [seatId],
      mode: 'missing_only',
      adminId: req.auth!.sub,
    });
    res.status(201).json({ success: true, data: result });
  })
);

adminQrRouter.post(
  '/generate-bulk',
  requireActor('admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string().optional(),
      screenId: z.string().optional(),
      seatIds: z.array(z.string()).optional(),
      mode: z.enum(['missing_only', 'selected', 'regenerate_selected', 'regenerate_all']).optional(),
      confirmRegenerateAll: z.boolean().optional(),
    });
    const body = schema.parse(req.body);

    const result = await generateSeatQRCodesBulk({
      ...body,
      adminId: req.auth!.sub,
    });

    await AuditLog.create({
      actorType: 'admin',
      actorId: req.auth!.sub,
      action: 'QR_BULK_GENERATED',
      entityType: 'SeatQRCode',
      metadata: {
        theatreId: body.theatreId,
        screenId: body.screenId,
        mode: body.mode || 'missing_only',
        totalSeats: result.totalSeats,
        newQrGenerated: result.newQrGenerated,
        existingActiveQr: result.existingActiveQr,
      },
    });

    res.status(201).json({ success: true, data: result });
  })
);

adminQrRouter.get(
  '/',
  requirePartnerPermission('canViewQR'),
  asyncHandler(async (req, res) => {
    const { theatreId, screenId, status, page = '1', limit = '100' } = req.query;
    const filter: Record<string, unknown> = {};

    if (req.auth!.actorType === 'partner') {
      const allowed = req.auth!.theatreIds || [];
      if (theatreId) {
        assertTheatreAccess(req.auth!, String(theatreId));
        filter.theatreId = new mongoose.Types.ObjectId(String(theatreId));
      } else {
        filter.theatreId = { $in: allowed.map((id) => new mongoose.Types.ObjectId(id)) };
      }
    } else if (theatreId) {
      filter.theatreId = new mongoose.Types.ObjectId(String(theatreId));
    }

    if (screenId) filter.screenId = new mongoose.Types.ObjectId(String(screenId));
    if (status) filter.status = String(status);

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(500, Math.max(1, parseInt(String(limit), 10) || 100));

    const [items, total] = await Promise.all([
      SeatQRCode.find(filter)
        .populate('theatreId', 'name theatreCode')
        .populate('screenId', 'name screenNumber')
        .populate('seatId', 'seatCode rowLabel seatNumber seatType')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      SeatQRCode.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: {
        items,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      },
    });
  })
);

adminQrRouter.get(
  '/analytics',
  requirePartnerPermission('canViewQR'),
  asyncHandler(async (req, res) => {
    const { theatreId, screenId, from, to } = req.query;
    const qrMatch: Record<string, unknown> = {};
    const logMatch: Record<string, unknown> = {};

    if (req.auth!.actorType === 'partner') {
      const allowed = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
      if (theatreId) {
        assertTheatreAccess(req.auth!, String(theatreId));
        qrMatch.theatreId = new mongoose.Types.ObjectId(String(theatreId));
        logMatch.theatreId = new mongoose.Types.ObjectId(String(theatreId));
      } else {
        qrMatch.theatreId = { $in: allowed };
        logMatch.theatreId = { $in: allowed };
      }
    } else if (theatreId) {
      qrMatch.theatreId = new mongoose.Types.ObjectId(String(theatreId));
      logMatch.theatreId = new mongoose.Types.ObjectId(String(theatreId));
    }

    if (screenId) {
      qrMatch.screenId = new mongoose.Types.ObjectId(String(screenId));
      logMatch.screenId = new mongoose.Types.ObjectId(String(screenId));
    }
    if (from || to) {
      const dateFilter: Record<string, Date> = {};
      if (from) dateFilter.$gte = new Date(String(from));
      if (to) dateFilter.$lte = new Date(String(to));
      logMatch.scannedAt = dateFilter;
    }

    const [
      totalGenerated,
      activeCount,
      inactiveCount,
      revokedCount,
      totalScans,
      validScans,
      invalidScans,
      ordersFromScans,
      scansByTheatre,
      scansByScreen,
    ] = await Promise.all([
      SeatQRCode.countDocuments(qrMatch),
      SeatQRCode.countDocuments({ ...qrMatch, status: 'active' }),
      SeatQRCode.countDocuments({ ...qrMatch, status: { $in: ['inactive', 'suspended', 'generated'] } }),
      SeatQRCode.countDocuments({ ...qrMatch, status: 'revoked' }),
      QRScanLog.countDocuments(logMatch),
      QRScanLog.countDocuments({ ...logMatch, scanStatus: 'valid' }),
      QRScanLog.countDocuments({ ...logMatch, scanStatus: { $ne: 'valid' } }),
      QRScanLog.countDocuments({ ...logMatch, orderCreated: true }),
      QRScanLog.aggregate([
        { $match: logMatch },
        { $group: { _id: '$theatreId', scans: { $sum: 1 }, validScans: { $sum: { $cond: [{ $eq: ['$scanStatus', 'valid'] }, 1, 0] } } } },
        { $lookup: { from: 'theatres', localField: '_id', foreignField: '_id', as: 'theatre' } },
        { $unwind: { path: '$theatre', preserveNullAndEmptyArrays: true } },
        { $project: { theatreId: '$_id', theatreName: '$theatre.name', scans: 1, validScans: 1 } },
      ]),
      QRScanLog.aggregate([
        { $match: logMatch },
        { $group: { _id: '$screenId', scans: { $sum: 1 }, validScans: { $sum: { $cond: [{ $eq: ['$scanStatus', 'valid'] }, 1, 0] } } } },
        { $lookup: { from: 'theatreScreens', localField: '_id', foreignField: '_id', as: 'screen' } },
        { $unwind: { path: '$screen', preserveNullAndEmptyArrays: true } },
        { $project: { screenId: '$_id', screenName: '$screen.name', scans: 1, validScans: 1 } },
      ]),
    ]);

    res.json({
      success: true,
      data: {
        totalGenerated,
        activeCount,
        inactiveCount,
        revokedCount,
        totalScans,
        validScans,
        invalidScans,
        ordersFromScans,
        conversionRate: validScans > 0 ? Number(((ordersFromScans / validScans) * 100).toFixed(2)) : 0,
        scansByTheatre,
        scansByScreen,
      },
    });
  })
);

adminQrRouter.get(
  '/download',
  requirePartnerPermission('canDownloadQR'),
  asyncHandler(async (req, res) => {
    const { qrId, qrIds, theatreId, screenId, rows, format = 'png', status } = req.query;

    if (req.auth!.actorType === 'partner' && theatreId) {
      assertTheatreAccess(req.auth!, String(theatreId));
    }

    const parsedIds = qrId
      ? [String(qrId)]
      : qrIds
      ? String(qrIds).split(',').filter(Boolean)
      : undefined;

    const items = await fetchPrintableQrItems({
      qrIds: parsedIds,
      theatreId: theatreId ? String(theatreId) : undefined,
      screenId: screenId ? String(screenId) : undefined,
      rows: rows ? String(rows).split(',').filter(Boolean) : undefined,
      status: status ? String(status) : undefined,
    });

    if (items.length === 0) {
      throw new AppError('No matching QR codes found for download', 404, 'NO_QR_FOUND');
    }

    const fmt = String(format).toLowerCase();
    if (fmt === 'png' && items.length === 1) {
      const buf = await generateQrPngBuffer(items[0].qrUrl, 600);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="${items[0].seatCode}.png"`);
      return res.send(buf);
    }
    if (fmt === 'svg' && items.length === 1) {
      const svg = await generateQrSvgString(items[0].qrUrl);
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Content-Disposition', `attachment; filename="${items[0].seatCode}.svg"`);
      return res.send(svg);
    }
    if (fmt === 'pdf') {
      return streamPrintableQrPdf(items, { template: 'a4_grid', labelsPerPage: 8 }, res);
    }
    // Default or zip or multiple PNG/SVG -> ZIP
    const zipFmt = fmt === 'svg' ? 'svg' : 'png';
    return streamQrZipDownload(items, zipFmt, res);
  })
);

adminQrRouter.post(
  '/print-pdf',
  requirePartnerPermission('canDownloadQR'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string().optional(),
      screenId: z.string().optional(),
      rows: z.array(z.string()).optional(),
      seatIds: z.array(z.string()).optional(),
      qrIds: z.array(z.string()).optional(),
      template: z.enum(['a4_grid', 'single_large', 'custom']).optional(),
      labelsPerPage: z.number().int().min(1).max(24).optional(),
      labelWidthMm: z.number().min(20).max(200).optional(),
      labelHeightMm: z.number().min(20).max(280).optional(),
      fontColor: z.string().optional(),
      bgColor: z.string().optional(),
      backgroundImageDataUrl: z.string().optional(),
    });
    const body = schema.parse(req.body);

    if (req.auth!.actorType === 'partner' && body.theatreId) {
      assertTheatreAccess(req.auth!, body.theatreId);
    }

    const items = await fetchPrintableQrItems(body);
    if (items.length === 0) {
      throw new AppError('No active QR codes found for selected filters', 404, 'NO_QR_FOUND');
    }

    return streamPrintableQrPdf(items, body, res);
  })
);

adminQrRouter.get(
  '/:id/image',
  requirePartnerPermission('canViewQR'),
  asyncHandler(async (req, res) => {
    const qr = await SeatQRCode.findById(req.params.id);
    if (!qr) throw new AppError('QR not found', 404, 'QR_NOT_FOUND');
    assertTheatreAccess(req.auth!, qr.theatreId.toString());

    const format = String(req.query.format || 'png').toLowerCase();
    if (format === 'svg') {
      const svg = await generateQrSvgString(qr.qrUrl);
      res.setHeader('Content-Type', 'image/svg+xml');
      return res.send(svg);
    }
    const buf = await generateQrPngBuffer(qr.qrUrl, 360);
    res.setHeader('Content-Type', 'image/png');
    return res.send(buf);
  })
);

adminQrRouter.get(
  '/:id',
  requirePartnerPermission('canViewQR'),
  asyncHandler(async (req, res) => {
    const qr = await SeatQRCode.findById(req.params.id)
      .populate('theatreId', 'name theatreCode city')
      .populate('screenId', 'name screenNumber')
      .populate('seatId', 'seatCode rowLabel seatNumber seatType');
    if (!qr) throw new AppError('QR code not found', 404, 'QR_NOT_FOUND');
    assertTheatreAccess(req.auth!, qr.theatreId._id ? qr.theatreId._id.toString() : qr.theatreId.toString());

    const [versionHistory, scanHistory] = await Promise.all([
      SeatQRCode.find({ seatId: qr.seatId }).sort({ qrVersion: -1 }).select('qrVersion status generatedAt revokedAt revokeReason'),
      QRScanLog.find({ qrId: qr._id }).sort({ scannedAt: -1 }).limit(50),
    ]);

    res.json({ success: true, data: { qr, versionHistory, scanHistory } });
  })
);

adminQrRouter.post(
  '/:id/approve',
  requireActor('admin'),
  asyncHandler(async (req, res) => {
    const qr = await SeatQRCode.findById(req.params.id);
    if (!qr) throw new AppError('QR code not found', 404, 'QR_NOT_FOUND');
    if (qr.status === 'revoked') {
      throw new AppError('Cannot approve a revoked QR code', 400, 'QR_REVOKED');
    }
    qr.approvalStatus = 'approved';
    qr.status = 'active';
    qr.approvedBy = new mongoose.Types.ObjectId(req.auth!.sub);
    qr.approvedAt = new Date();
    await qr.save();

    await AuditLog.create({
      actorType: 'admin',
      actorId: req.auth!.sub,
      action: 'QR_APPROVED',
      entityType: 'SeatQRCode',
      entityId: qr._id,
    });

    res.json({ success: true, data: qr });
  })
);

adminQrRouter.patch(
  '/:id/status',
  requireActor('admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['active', 'inactive', 'suspended']),
    });
    const { status } = schema.parse(req.body);
    const qr = await SeatQRCode.findById(req.params.id);
    if (!qr) throw new AppError('QR code not found', 404, 'QR_NOT_FOUND');
    if (qr.status === 'revoked') {
      throw new AppError('Cannot reactivate a revoked QR code. Regenerate instead.', 400, 'QR_REVOKED');
    }
    qr.status = status;
    await qr.save();
    res.json({ success: true, data: qr });
  })
);

adminQrRouter.post(
  '/:id/revoke',
  requirePartnerPermission('canRegenerateQR'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ reason: z.string().optional() });
    const { reason } = schema.parse(req.body || {});
    const qr = await SeatQRCode.findById(req.params.id);
    if (!qr) throw new AppError('QR code not found', 404, 'QR_NOT_FOUND');
    assertTheatreAccess(req.auth!, qr.theatreId.toString());

    qr.status = 'revoked';
    qr.revokedAt = new Date();
    qr.revokedBy = new mongoose.Types.ObjectId(req.auth!.sub);
    qr.revokeReason = reason || 'Revoked by administrator';
    await qr.save();

    await AuditLog.create({
      actorType: req.auth!.actorType === 'admin' ? 'admin' : 'partner',
      actorId: req.auth!.sub,
      action: 'QR_REVOKED',
      entityType: 'SeatQRCode',
      entityId: qr._id,
      metadata: { reason: qr.revokeReason },
    });

    res.json({ success: true, data: qr });
  })
);

adminQrRouter.post(
  '/:id/regenerate',
  requirePartnerPermission('canRegenerateQR'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ reason: z.string().optional() });
    const { reason } = schema.parse(req.body || {});
    const existing = await SeatQRCode.findById(req.params.id);
    if (!existing) throw new AppError('QR code not found', 404, 'QR_NOT_FOUND');
    assertTheatreAccess(req.auth!, existing.theatreId.toString());

    const newQr = await regenerateSingleQR(String(req.params.id), req.auth!.sub, reason);

    await AuditLog.create({
      actorType: req.auth!.actorType === 'admin' ? 'admin' : 'partner',
      actorId: req.auth!.sub,
      action: 'QR_REGENERATED',
      entityType: 'SeatQRCode',
      entityId: newQr._id,
      metadata: { previousQrId: existing._id, newVersion: newQr.qrVersion },
    });

    res.status(201).json({ success: true, data: newQr });
  })
);

// --- CUSTOMER QR VALIDATION & SEAT SESSION ---
customerQrRouter.get(
  '/demo-seat',
  asyncHandler(async (_req, res) => {
    const theatre =
      (await Theatre.findOne({ theatreCode: 'IMC001', isActive: true, operatingStatus: 'active' })) ||
      (await Theatre.findOne({ isActive: true, operatingStatus: 'active' }));
    if (!theatre) {
      throw new AppError('Demo theatre IN MY CINEMAS is not available', 404, 'DEMO_THEATRE_NOT_FOUND');
    }

    const screen = await TheatreScreen.findOne({ theatreId: theatre._id, isActive: true }).sort({ screenNumber: 1 });
    if (!screen) throw new AppError('No active screen found', 404, 'SCREEN_NOT_FOUND');

    const seat = await TheatreSeat.findOne({
      screenId: screen._id,
      isActive: true,
      isAisleGap: false,
      isAvailable: true,
    }).sort({ gridRow: 1, gridCol: 1 });
    if (!seat) throw new AppError('No active seat found', 404, 'SEAT_NOT_FOUND');

    const qr = await SeatQRCode.findOne({ seatId: seat._id, status: { $in: ['active', 'generated'] } });
    if (!qr) throw new AppError('No active QR found for demo seat', 404, 'QR_NOT_FOUND');

    const now = new Date();
    let activeShow = await ShowSession.findOne({
      screenId: screen._id,
      status: 'active',
      endTime: { $gte: now },
      isOrderingAllowed: true,
    }).sort({ startTime: 1 });

    if (!activeShow) {
      activeShow = await ShowSession.create({
        theatreId: theatre._id,
        screenId: screen._id,
        movieTitle: 'Now Showing',
        showTimeLabel: 'Open',
        startTime: now,
        endTime: new Date(now.getTime() + 12 * 60 * 60 * 1000),
        orderingCutoffTime: new Date(now.getTime() + 12 * 60 * 60 * 1000),
        isOrderingAllowed: true,
        status: 'active',
      });
    }

    res.json({
      success: true,
      data: {
        verified: true,
        isDemoEntry: true,
        qrId: qr._id,
        theatre: {
          id: theatre._id,
          name: theatre.name,
          city: theatre.city,
          codEnabled: theatre.codEnabled,
          logoUrl: theatre.logoUrl,
          managerPhone: theatre.managerPhone || theatre.contactNumber,
        },
        screen: {
          id: screen._id,
          name: screen.name,
        },
        seat: {
          id: seat._id,
          seatCode: seat.seatCode,
          rowLabel: seat.rowLabel,
          seatType: seat.seatType,
        },
        showSession: {
          id: activeShow._id,
          movieTitle: activeShow.movieTitle,
          showTimeLabel: activeShow.showTimeLabel,
          orderingCutoffTime: activeShow.orderingCutoffTime,
          endTime: activeShow.endTime,
        },
      },
    });
  })
);

customerQrRouter.post(
  '/validate',
  optionalAuthenticate,
  qrValidationLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      qrContent: z.string().min(8).optional(),
      secureToken: z.string().min(8).optional(),
    });
    const parsed = schema.parse(req.body);
    const input = parsed.qrContent || parsed.secureToken || '';
    const rawToken = extractTokenFromQrInput(input);
    const customerId = req.auth?.actorType === 'customer' ? req.auth.sub : undefined;
    if (!rawToken || rawToken.length < 16) {
      await QRScanLog.create({
        customerId,
        scanStatus: 'invalid_token',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      throw new AppError('Invalid QR code format', 400, 'INVALID_QR_FORMAT');
    }

    const tokenHash = hashQrToken(rawToken);
    const qr = await SeatQRCode.findOne({ secureTokenHash: tokenHash });

    if (!qr) {
      await QRScanLog.create({
        customerId,
        scanStatus: 'invalid_token',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
      throw new AppError('QR code not recognized', 404, 'QR_NOT_FOUND');
    }

    if (qr.status === 'revoked') {
      await QRScanLog.create({
        qrId: qr._id,
        theatreId: qr.theatreId,
        screenId: qr.screenId,
        seatId: qr.seatId,
        customerId,
        scanStatus: 'revoked',
        ipAddress: req.ip,
      });
      throw new AppError('This seat QR code has been revoked. Please contact theatre staff.', 403, 'QR_REVOKED');
    }

    if (qr.approvalStatus && qr.approvalStatus !== 'approved') {
      await QRScanLog.create({
        qrId: qr._id,
        theatreId: qr.theatreId,
        screenId: qr.screenId,
        seatId: qr.seatId,
        customerId,
        scanStatus: 'inactive_qr',
        ipAddress: req.ip,
      });
      throw new AppError('This seat QR code is pending admin approval.', 403, 'QR_PENDING_APPROVAL');
    }

    if (qr.status !== 'active' && qr.status !== 'generated') {
      await QRScanLog.create({
        qrId: qr._id,
        theatreId: qr.theatreId,
        screenId: qr.screenId,
        seatId: qr.seatId,
        customerId,
        scanStatus: 'inactive_qr',
        ipAddress: req.ip,
      });
      throw new AppError('This seat QR code is currently inactive.', 403, 'QR_INACTIVE');
    }

    const [theatre, screen, seat] = await Promise.all([
      Theatre.findById(qr.theatreId),
      TheatreScreen.findById(qr.screenId),
      TheatreSeat.findById(qr.seatId),
    ]);

    if (!theatre || !theatre.isActive || theatre.operatingStatus !== 'active') {
      await QRScanLog.create({
        qrId: qr._id,
        theatreId: qr.theatreId,
        customerId,
        scanStatus: 'inactive_theatre',
        ipAddress: req.ip,
      });
      throw new AppError('Theatre is currently not accepting orders.', 403, 'THEATRE_INACTIVE');
    }

    if (!screen || !screen.isActive) {
      await QRScanLog.create({
        qrId: qr._id,
        theatreId: qr.theatreId,
        screenId: qr.screenId,
        customerId,
        scanStatus: 'inactive_screen',
        ipAddress: req.ip,
      });
      throw new AppError('Screen is currently inactive.', 403, 'SCREEN_INACTIVE');
    }

    if (!seat || !seat.isActive || seat.isAisleGap || !seat.isAvailable) {
      await QRScanLog.create({
        qrId: qr._id,
        theatreId: qr.theatreId,
        screenId: qr.screenId,
        seatId: qr.seatId,
        customerId,
        scanStatus: 'inactive_seat',
        ipAddress: req.ip,
      });
      throw new AppError('This seat is not available for ordering.', 403, 'SEAT_INACTIVE');
    }

    const now = new Date();
    let activeShow = await ShowSession.findOne({
      screenId: screen._id,
      status: 'active',
      startTime: { $lte: new Date(now.getTime() + 60 * 60 * 1000) },
      endTime: { $gte: now },
    }).sort({ startTime: 1 });

    if (activeShow && (!activeShow.isOrderingAllowed || now > activeShow.orderingCutoffTime)) {
      await QRScanLog.create({
        qrId: qr._id,
        theatreId: theatre._id,
        screenId: screen._id,
        seatId: seat._id,
        showSessionId: activeShow._id,
        customerId,
        scanStatus: 'show_expired',
        ipAddress: req.ip,
      });
      throw new AppError('Ordering cutoff time for this show has passed.', 400, 'ORDERING_CUTOFF_PASSED');
    }

    if (!activeShow) {
      // Allow direct ordering by Theatre + Screen + Seat without requiring manual show timing setup
      activeShow = await ShowSession.create({
        theatreId: theatre._id,
        screenId: screen._id,
        movieTitle: 'Now Showing',
        showTimeLabel: 'Open',
        startTime: now,
        endTime: new Date(now.getTime() + 12 * 60 * 60 * 1000),
        orderingCutoffTime: new Date(now.getTime() + 12 * 60 * 60 * 1000),
        isOrderingAllowed: true,
        status: 'active',
      });
    }

    qr.lastScannedAt = now;
    qr.totalScans += 1;
    await qr.save();

    const scanLog = await QRScanLog.create({
      qrId: qr._id,
      theatreId: theatre._id,
      screenId: screen._id,
      seatId: seat._id,
      showSessionId: activeShow._id,
      customerId,
      scanStatus: 'valid',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json({
      success: true,
      data: {
        verified: true,
        message: 'Your seat has been successfully verified.',
        scanLogId: scanLog._id,
        qrId: qr._id,
        theatre: {
          id: theatre._id,
          name: theatre.name,
          city: theatre.city,
          codEnabled: theatre.codEnabled,
          logoUrl: theatre.logoUrl,
          managerPhone: theatre.managerPhone || theatre.contactNumber,
        },
        screen: {
          id: screen._id,
          name: screen.name,
        },
        seat: {
          id: seat._id,
          seatCode: seat.seatCode,
          rowLabel: seat.rowLabel,
          seatType: seat.seatType,
        },
        showSession: {
          id: activeShow._id,
          movieTitle: activeShow.movieTitle,
          showTimeLabel: activeShow.showTimeLabel,
          orderingCutoffTime: activeShow.orderingCutoffTime,
          endTime: activeShow.endTime,
        },
      },
    });
  })
);

customerQrRouter.post(
  '/create-seat-session',
  authenticate,
  requireActor('customer'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      qrId: z.string(),
    });
    const { qrId } = schema.parse(req.body);

    const qr = await SeatQRCode.findById(qrId);
    if (!qr || (qr.status !== 'active' && qr.status !== 'generated')) {
      throw new AppError('Invalid or inactive QR code', 403, 'QR_INVALID');
    }

    const now = new Date();
    let activeShow = await ShowSession.findOne({
      screenId: qr.screenId,
      status: 'active',
      endTime: { $gte: now },
      orderingCutoffTime: { $gte: now },
      isOrderingAllowed: true,
    }).sort({ startTime: 1 });

    if (!activeShow) {
      activeShow = await ShowSession.create({
        theatreId: qr.theatreId,
        screenId: qr.screenId,
        movieTitle: 'Now Showing',
        showTimeLabel: 'Open',
        startTime: now,
        endTime: new Date(now.getTime() + 12 * 60 * 60 * 1000),
        orderingCutoffTime: new Date(now.getTime() + 12 * 60 * 60 * 1000),
        isOrderingAllowed: true,
        status: 'active',
      });
    }

    // Expire any stale sessions for this customer on older shows
    await SeatOrderingSession.updateMany(
      {
        customerId: req.auth!.sub,
        status: 'active',
        showSessionId: { $ne: activeShow._id },
      },
      { $set: { status: 'expired' } }
    );

    // Reuse existing active session for same customer + seat + show or create new one
    let session = await SeatOrderingSession.findOne({
      customerId: req.auth!.sub,
      seatId: qr.seatId,
      showSessionId: activeShow._id,
      status: 'active',
      expiresAt: { $gt: now },
    });

    if (!session) {
      session = await SeatOrderingSession.create({
        customerId: req.auth!.sub,
        theatreId: qr.theatreId,
        screenId: qr.screenId,
        seatId: qr.seatId,
        showSessionId: activeShow._id,
        qrId: qr._id,
        status: 'active',
        expiresAt: activeShow.endTime,
        lastActivityAt: now,
      });
    } else {
      session.lastActivityAt = now;
      await session.save();
    }

    res.status(201).json({ success: true, data: session });
  })
);

customerQrRouter.get(
  '/seat-session/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const session = await SeatOrderingSession.findById(req.params.id)
      .populate('theatreId', 'name codEnabled logoUrl managerPhone contactNumber')
      .populate('screenId', 'name')
      .populate('seatId', 'seatCode rowLabel seatType')
      .populate('showSessionId', 'movieTitle showTimeLabel orderingCutoffTime endTime status');

    if (!session) throw new AppError('Seat session not found', 404, 'SESSION_NOT_FOUND');
    if (session.customerId.toString() !== req.auth!.sub && req.auth!.actorType !== 'admin') {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    if (session.status !== 'active' || session.expiresAt < new Date()) {
      session.status = 'expired';
      await session.save();
      throw new AppError('Seat ordering session has expired. Please re-scan your seat QR.', 410, 'SESSION_EXPIRED');
    }

    res.json({ success: true, data: session });
  })
);
