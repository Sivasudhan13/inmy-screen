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
  Order,
  Partner,
  AuditLog,
} from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import {
  authenticate,
  requireActor,
  requirePartnerPermission,
  assertTheatreAccess,
} from '../middleware/auth';
import {
  generateSeatQRCodesBulk,
  regenerateSingleQR,
  fetchPrintableQrItems,
  streamQrZipDownload,
  streamPrintableQrPdf,
  generateQrPngBuffer,
  generateQrSvgString,
} from '../services/qrService';

const router = Router();
router.use(authenticate, requireActor('partner'));

async function getAuthenticatedPartner(partnerId: string) {
  const partner = await Partner.findById(partnerId);
  if (!partner || partner.status !== 'active') {
    throw new AppError('Partner account is inactive or suspended', 403, 'PARTNER_SUSPENDED');
  }
  return partner;
}

async function assertLiveTheatreAccess(partnerId: string, theatreId: string) {
  const partner = await getAuthenticatedPartner(partnerId);
  const assigned = partner.assignedTheatres.map((id) => id.toString());
  if (!assigned.includes(theatreId.toString())) {
    throw new AppError('Cross-theatre access denied', 403, 'CROSS_THEATRE_FORBIDDEN');
  }
  return partner;
}

// --- PARTNER SCREENS ---
router.get(
  '/theatres/:theatreId/screens',
  asyncHandler(async (req, res) => {
    const theatreId = String(req.params.theatreId);
    await assertLiveTheatreAccess(req.auth!.sub, theatreId);

    const screens = await TheatreScreen.find({ theatreId }).sort({ screenNumber: 1 });
    const screenIds = screens.map((s) => s._id);

    const [seatCounts, qrCounts] = await Promise.all([
      TheatreSeat.aggregate([
        { $match: { screenId: { $in: screenIds }, isActive: true, isAisleGap: false } },
        { $group: { _id: '$screenId', count: { $sum: 1 } } },
      ]),
      SeatQRCode.aggregate([
        { $match: { screenId: { $in: screenIds }, status: { $in: ['active', 'generated'] } } },
        { $group: { _id: '$screenId', count: { $sum: 1 } } },
      ]),
    ]);
    const sMap = new Map(seatCounts.map((x) => [x._id.toString(), x.count]));
    const qMap = new Map(qrCounts.map((x) => [x._id.toString(), x.count]));

    res.json({
      success: true,
      data: screens.map((s) => ({
        ...s.toObject(),
        seatsCount: sMap.get(s._id.toString()) || 0,
        qrCount: qMap.get(s._id.toString()) || 0,
      })),
    });
  })
);

router.post(
  '/theatres/:theatreId/screens',
  requirePartnerPermission('canManageScreens'),
  asyncHandler(async (req, res) => {
    const theatreId = String(req.params.theatreId);
    await assertLiveTheatreAccess(req.auth!.sub, theatreId);

    const theatre = await Theatre.findById(theatreId);
    if (!theatre) throw new AppError('Theatre not found', 404, 'THEATRE_NOT_FOUND');

    const schema = z.object({
      name: z.string().min(1),
      screenNumber: z.number().int().min(1),
      capacity: z.number().int().min(0).optional(),
      aisleAfterColumns: z.array(z.number().int()).optional(),
      seatTypesConfig: z.array(z.string()).optional(),
    });
    const body = schema.parse(req.body);

    const screen = await TheatreScreen.create({ ...body, theatreId: theatre._id });

    await AuditLog.create({
      actorType: 'partner',
      actorId: req.auth!.sub,
      action: 'PARTNER_SCREEN_CREATED',
      entityType: 'TheatreScreen',
      entityId: screen._id,
      metadata: { theatreId, name: screen.name },
    });

    res.status(201).json({ success: true, data: screen });
  })
);

router.put(
  '/screens/:screenId',
  requirePartnerPermission('canManageScreens'),
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findById(req.params.screenId);
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');
    assertTheatreAccess(req.auth!, screen.theatreId.toString());

    const updated = await TheatreScreen.findByIdAndUpdate(screen._id, { $set: req.body }, { new: true });
    res.json({ success: true, data: updated });
  })
);

router.delete(
  '/screens/:screenId',
  requirePartnerPermission('canManageScreens'),
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findById(req.params.screenId);
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');
    await assertLiveTheatreAccess(req.auth!.sub, screen.theatreId.toString());

    const activeOrders = await Order.countDocuments({
      screenId: screen._id,
      status: { $nin: ['completed', 'delivered', 'cancelled', 'rejected', 'refunded'] },
    });
    if (activeOrders > 0) {
      throw new AppError('Cannot delete screen with active orders', 400, 'SCREEN_HAS_ACTIVE_ORDERS');
    }
    await TheatreSeat.deleteMany({ screenId: screen._id });
    await SeatQRCode.updateMany(
      { screenId: screen._id, status: { $ne: 'revoked' } },
      { $set: { status: 'revoked', revokedAt: new Date(), revokeReason: 'Screen deleted by partner' } }
    );
    await TheatreScreen.findByIdAndDelete(screen._id);
    res.json({ success: true, message: 'Screen deleted safely' });
  })
);

// --- PARTNER SHOW SESSIONS ---
router.post(
  '/screens/:screenId/shows',
  requirePartnerPermission('canManageScreens'),
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findById(req.params.screenId);
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');
    assertTheatreAccess(req.auth!, screen.theatreId.toString());

    const schema = z.object({
      movieTitle: z.string().min(1),
      showTimeLabel: z.string().min(1),
      durationMinutes: z.number().int().min(30).max(360).default(240),
    });
    const body = schema.parse(req.body);
    const now = new Date();
    const end = new Date(now.getTime() + body.durationMinutes * 60 * 1000);

    const show = await ShowSession.create({
      theatreId: screen.theatreId,
      screenId: screen._id,
      movieTitle: body.movieTitle,
      showTimeLabel: body.showTimeLabel,
      startTime: now,
      endTime: end,
      orderingCutoffTime: end,
      isOrderingAllowed: true,
      status: 'active',
    });

    res.status(201).json({ success: true, data: show });
  })
);

// --- PARTNER SEATS & VISUAL LAYOUT ---
router.post(
  '/screens/:screenId/seats/bulk',
  requirePartnerPermission('canManageSeats'),
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findById(req.params.screenId);
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');
    await assertLiveTheatreAccess(req.auth!.sub, screen.theatreId.toString());

    const schema = z.object({
      rowLabels: z.array(z.string()).optional(),
      startRow: z.string().optional(),
      endRow: z.string().optional(),
      seatsPerRow: z.number().int().min(1).max(60).optional(),
      totalSeats: z.number().int().min(1).max(1000).optional(),
      aisleAfterColumns: z.array(z.number().int()).optional(),
      defaultSeatType: z.string().optional(),
      excludedSeatCodes: z.array(z.string()).optional(),
      replaceExisting: z.boolean().optional(),
    });
    const body = schema.parse(req.body);

    if (body.replaceExisting) {
      const hasOrders = await Order.exists({ screenId: screen._id });
      const hasActiveQr = await SeatQRCode.exists({ screenId: screen._id, status: { $ne: 'revoked' } });
      if (hasOrders || hasActiveQr) {
        throw new AppError(
          'Cannot replace seats when orders or active QR codes already exist on this screen.',
          400,
          'SCREEN_SEATS_IN_USE'
        );
      }
      await TheatreSeat.deleteMany({ screenId: screen._id });
    }

    const perRow = body.seatsPerRow || 10;
    let rows: string[] = body.rowLabels || [];
    const indexToRowLabel = (idx: number): string => {
      let label = '';
      let n = idx;
      while (n >= 0) {
        label = String.fromCharCode(65 + (n % 26)) + label;
        n = Math.floor(n / 26) - 1;
      }
      return label;
    };
    if (rows.length === 0 && body.totalSeats) {
      const neededRows = Math.ceil(body.totalSeats / perRow);
      for (let i = 0; i < neededRows; i++) {
        rows.push(indexToRowLabel(i));
      }
    } else if (rows.length === 0 && body.startRow && body.endRow) {
      const startCode = body.startRow.toUpperCase().charCodeAt(0);
      const endCode = body.endRow.toUpperCase().charCodeAt(0);
      for (let c = startCode; c <= endCode; c++) rows.push(String.fromCharCode(c));
    }
    const excluded = new Set((body.excludedSeatCodes || []).map((c) => c.toUpperCase()));

    let createdCount = 0;
    let totalGeneratedNow = 0;
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const upperRow = rows[rIdx].toUpperCase();
      for (let col = 1; col <= perRow; col++) {
        if (body.totalSeats && totalGeneratedNow >= body.totalSeats) break;
        const seatCode = `${upperRow}${col}`;
        if (excluded.has(seatCode)) continue;
        totalGeneratedNow++;
        const resUpsert = await TheatreSeat.updateOne(
          { screenId: screen._id, seatCode },
          {
            $setOnInsert: {
              theatreId: screen.theatreId,
              screenId: screen._id,
              rowLabel: upperRow,
              seatNumber: col,
              seatCode,
              gridRow: rIdx + 1,
              gridCol: col,
              seatType: body.defaultSeatType || 'Regular',
              isAisleGap: false,
              isAvailable: true,
              isActive: true,
            },
          },
          { upsert: true }
        );
        if (resUpsert.upsertedCount > 0) createdCount++;
      }
    }

    const totalSeats = await TheatreSeat.countDocuments({
      screenId: screen._id,
      isActive: true,
      isAisleGap: false,
    });
    screen.capacity = totalSeats;
    if (body.aisleAfterColumns) screen.aisleAfterColumns = body.aisleAfterColumns;
    await screen.save();

    await AuditLog.create({
      actorType: 'partner',
      actorId: req.auth!.sub,
      action: 'PARTNER_SEATS_BULK_CREATED',
      entityType: 'TheatreScreen',
      entityId: screen._id,
      metadata: { createdCount, totalCapacity: totalSeats },
    });

    const seats = await TheatreSeat.find({ screenId: screen._id }).sort({ gridRow: 1, gridCol: 1 });
    res.status(201).json({ success: true, data: { createdCount, totalCapacity: totalSeats, seats } });
  })
);

router.put(
  '/seats/:seatId',
  requirePartnerPermission('canManageSeats'),
  asyncHandler(async (req, res) => {
    const seat = await TheatreSeat.findById(req.params.seatId);
    if (!seat) throw new AppError('Seat not found', 404, 'SEAT_NOT_FOUND');
    assertTheatreAccess(req.auth!, seat.theatreId.toString());

    // Prevent unsafe deletion if orders or QR exist
    if (req.body.isActive === false) {
      const [hasOrders, hasActiveQr] = await Promise.all([
        Order.exists({ seatId: seat._id }),
        SeatQRCode.exists({ seatId: seat._id, status: 'active' }),
      ]);
      if (hasOrders || hasActiveQr) {
        // Deactivate availability safely rather than breaking historical links
        seat.isAvailable = false;
        await seat.save();
        return res.json({ success: true, data: seat, note: 'Seat marked unavailable safely' });
      }
    }

    const updated = await TheatreSeat.findByIdAndUpdate(seat._id, { $set: req.body }, { new: true });
    await AuditLog.create({
      actorType: 'partner',
      actorId: req.auth!.sub,
      action: 'PARTNER_SEAT_UPDATED',
      entityType: 'TheatreSeat',
      entityId: seat._id,
      metadata: req.body,
    });

    res.json({ success: true, data: updated });
  })
);

// --- PARTNER INDIVIDUAL SEAT QR GENERATION & MANAGEMENT ---
router.post(
  '/qr/generate',
  requirePartnerPermission('canGenerateQR'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ seatId: z.string() });
    const { seatId } = schema.parse(req.body);

    const seat = await TheatreSeat.findById(seatId);
    if (!seat) throw new AppError('Seat not found', 404, 'SEAT_NOT_FOUND');
    assertTheatreAccess(req.auth!, seat.theatreId.toString());

    const partner = await getAuthenticatedPartner(req.auth!.sub);
    if (partner.qrGenerationPolicy === 'restricted') {
      throw new AppError('QR generation is restricted to Super Admin for your account', 403, 'QR_POLICY_RESTRICTED');
    }

    const result = await generateSeatQRCodesBulk({
      seatIds: [seatId],
      mode: 'missing_only',
      adminId: partner._id.toString(),
      generatedByType: 'partner',
      approvalStatus: partner.qrGenerationPolicy === 'admin_approval' ? 'pending_approval' : 'approved',
    });

    res.status(201).json({ success: true, data: result });
  })
);

router.post(
  '/qr/generate-bulk',
  requirePartnerPermission('canGenerateQR'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      screenId: z.string().optional(),
      seatIds: z.array(z.string()).optional(),
      mode: z.enum(['missing_only', 'selected']).optional(),
    });
    const body = schema.parse(req.body);
    const partner = await assertLiveTheatreAccess(req.auth!.sub, body.theatreId);
    if (partner.qrGenerationPolicy === 'restricted') {
      throw new AppError('QR generation is restricted to Super Admin for your account', 403, 'QR_POLICY_RESTRICTED');
    }

    const result = await generateSeatQRCodesBulk({
      theatreId: body.theatreId,
      screenId: body.screenId,
      seatIds: body.seatIds,
      mode: body.mode || 'missing_only',
      adminId: partner._id.toString(),
      generatedByType: 'partner',
      approvalStatus: partner.qrGenerationPolicy === 'admin_approval' ? 'pending_approval' : 'approved',
    });

    await AuditLog.create({
      actorType: 'partner',
      actorId: partner._id,
      action: 'PARTNER_QR_BULK_GENERATED',
      entityType: 'SeatQRCode',
      metadata: {
        theatreId: body.theatreId,
        screenId: body.screenId,
        policy: partner.qrGenerationPolicy,
        newQrGenerated: result.newQrGenerated,
        existingActiveQr: result.existingActiveQr,
      },
    });

    res.status(201).json({
      success: true,
      data: {
        ...result,
        pendingQr: Math.max(0, result.totalSeats - result.existingActiveQr - result.newQrGenerated),
        policy: partner.qrGenerationPolicy,
      },
    });
  })
);

router.get(
  '/qr',
  requirePartnerPermission('canViewQR'),
  asyncHandler(async (req, res) => {
    const partner = await getAuthenticatedPartner(req.auth!.sub);
    const allowed = partner.assignedTheatres;
    const { theatreId, screenId, status } = req.query;
    const filter: Record<string, unknown> = {};

    if (theatreId) {
      await assertLiveTheatreAccess(req.auth!.sub, String(theatreId));
      filter.theatreId = new mongoose.Types.ObjectId(String(theatreId));
    } else {
      filter.theatreId = { $in: allowed };
    }
    if (screenId) filter.screenId = new mongoose.Types.ObjectId(String(screenId));
    if (status) filter.status = String(status);

    const items = await SeatQRCode.find(filter)
      .populate('theatreId', 'name theatreCode')
      .populate('screenId', 'name screenNumber')
      .populate('seatId', 'seatCode rowLabel seatNumber seatType')
      .sort({ createdAt: -1 })
      .limit(500);

    res.json({ success: true, data: { items } });
  })
);

router.get(
  '/qr/analytics',
  requirePartnerPermission('canViewQRAnalytics'),
  asyncHandler(async (req, res) => {
    const partner = await getAuthenticatedPartner(req.auth!.sub);
    const match = { theatreId: { $in: partner.assignedTheatres } };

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
      SeatQRCode.countDocuments(match),
      SeatQRCode.countDocuments({ ...match, status: 'active' }),
      SeatQRCode.countDocuments({ ...match, status: { $in: ['inactive', 'suspended', 'generated'] } }),
      SeatQRCode.countDocuments({ ...match, status: 'revoked' }),
      QRScanLog.countDocuments(match),
      QRScanLog.countDocuments({ ...match, scanStatus: 'valid' }),
      QRScanLog.countDocuments({ ...match, scanStatus: { $ne: 'valid' } }),
      QRScanLog.countDocuments({ ...match, orderCreated: true }),
      QRScanLog.aggregate([
        { $match: match },
        { $group: { _id: '$theatreId', scans: { $sum: 1 }, validScans: { $sum: { $cond: [{ $eq: ['$scanStatus', 'valid'] }, 1, 0] } } } },
        { $lookup: { from: 'theatres', localField: '_id', foreignField: '_id', as: 'theatre' } },
        { $unwind: { path: '$theatre', preserveNullAndEmptyArrays: true } },
        { $project: { theatreId: '$_id', theatreName: '$theatre.name', scans: 1, validScans: 1 } },
      ]),
      QRScanLog.aggregate([
        { $match: match },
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

router.get(
  '/qr/audit-logs',
  requirePartnerPermission('canViewQR'),
  asyncHandler(async (req, res) => {
    const logs = await AuditLog.find({
      actorId: new mongoose.Types.ObjectId(req.auth!.sub),
    })
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ success: true, data: logs });
  })
);

router.get(
  '/qr/download',
  requirePartnerPermission('canDownloadQR'),
  asyncHandler(async (req, res) => {
    const { qrId, theatreId, screenId, format = 'zip' } = req.query;
    if (theatreId) assertTheatreAccess(req.auth!, String(theatreId));

    const items = await fetchPrintableQrItems({
      qrIds: qrId ? [String(qrId)] : undefined,
      theatreId: theatreId ? String(theatreId) : undefined,
      screenId: screenId ? String(screenId) : undefined,
    });
    if (items.length === 0) throw new AppError('No QR codes found', 404, 'NO_QR_FOUND');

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
    return streamQrZipDownload(items, fmt === 'svg' ? 'svg' : 'png', res);
  })
);

router.post(
  '/qr/print-pdf',
  requirePartnerPermission('canPrintQR'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string().optional(),
      screenId: z.string().optional(),
      rows: z.array(z.string()).optional(),
      template: z.enum(['a4_grid', 'single_large', 'custom']).optional(),
      labelsPerPage: z.number().int().min(1).max(24).optional(),
      labelWidthMm: z.number().min(20).max(200).optional(),
      labelHeightMm: z.number().min(20).max(280).optional(),
      fontColor: z.string().optional(),
      bgColor: z.string().optional(),
      backgroundImageDataUrl: z.string().optional(),
    });
    const body = schema.parse(req.body);
    if (body.theatreId) assertTheatreAccess(req.auth!, body.theatreId);

    const items = await fetchPrintableQrItems(body);
    if (items.length === 0) throw new AppError('No active QR codes found', 404, 'NO_QR_FOUND');
    return streamPrintableQrPdf(items, body, res);
  })
);

router.get(
  '/qr/:qrId/image',
  requirePartnerPermission('canViewQR'),
  asyncHandler(async (req, res) => {
    const qr = await SeatQRCode.findById(req.params.qrId);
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

router.post(
  '/qr/:qrId/revoke',
  requirePartnerPermission('canRevokeQR'),
  asyncHandler(async (req, res) => {
    const qr = await SeatQRCode.findById(req.params.qrId);
    if (!qr) throw new AppError('QR not found', 404, 'QR_NOT_FOUND');
    assertTheatreAccess(req.auth!, qr.theatreId.toString());

    qr.status = 'revoked';
    qr.revokedAt = new Date();
    qr.revokedBy = new mongoose.Types.ObjectId(req.auth!.sub);
    qr.revokeReason = req.body?.reason || 'Revoked by partner';
    await qr.save();

    await AuditLog.create({
      actorType: 'partner',
      actorId: req.auth!.sub,
      action: 'PARTNER_QR_REVOKED',
      entityType: 'SeatQRCode',
      entityId: qr._id,
    });

    res.json({ success: true, data: qr });
  })
);

router.get(
  '/qr/:qrId',
  requirePartnerPermission('canViewQR'),
  asyncHandler(async (req, res) => {
    const qr = await SeatQRCode.findById(req.params.qrId)
      .populate('theatreId', 'name')
      .populate('screenId', 'name')
      .populate('seatId', 'seatCode seatType');
    if (!qr) throw new AppError('QR not found', 404, 'QR_NOT_FOUND');
    assertTheatreAccess(req.auth!, qr.theatreId._id ? qr.theatreId._id.toString() : qr.theatreId.toString());
    res.json({ success: true, data: qr });
  })
);

router.post(
  '/qr/:qrId/regenerate',
  requirePartnerPermission('canRegenerateQR'),
  asyncHandler(async (req, res) => {
    const existing = await SeatQRCode.findById(req.params.qrId);
    if (!existing) throw new AppError('QR not found', 404, 'QR_NOT_FOUND');
    assertTheatreAccess(req.auth!, existing.theatreId.toString());

    const newQr = await regenerateSingleQR(String(req.params.qrId), req.auth!.sub, 'Partner regenerated QR');
    res.status(201).json({ success: true, data: newQr });
  })
);

export default router;
