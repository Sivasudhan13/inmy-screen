import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  Theatre,
  TheatreScreen,
  TheatreSeat,
  SeatQRCode,
  ShowSession,
  Order,
  Partner,
  PartnerWallet,
  AuditLog,
} from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireActor('admin'));

// --- THEATRES ---
router.post(
  '/theatres',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreCode: z.string().min(2).max(20),
      name: z.string().min(2).max(150),
      ownerName: z.string().min(2),
      contactNumber: z.string().min(8),
      email: z.string().email(),
      address: z.string().min(3),
      city: z.string().min(2),
      state: z.string().min(2),
      postalCode: z.string().min(4),
      logoUrl: z.string().optional(),
      images: z.array(z.string()).optional(),
      operatingHours: z.object({ open: z.string(), close: z.string() }).optional(),
      codEnabled: z.boolean().optional(),
      defaultOrderingCutoffMinutes: z.number().int().min(0).max(120).optional(),
      operatingStatus: z.enum(['active', 'inactive', 'maintenance']).optional(),
    });
    const body = schema.parse(req.body);

    const theatre = await Theatre.create({
      ...body,
      theatreCode: body.theatreCode.toUpperCase(),
      createdBy: req.auth!.sub,
    });

    await PartnerWallet.create({ theatreId: theatre._id });

    await AuditLog.create({
      actorType: 'admin',
      actorId: req.auth!.sub,
      action: 'THEATRE_CREATED',
      entityType: 'Theatre',
      entityId: theatre._id,
      metadata: { name: theatre.name, theatreCode: theatre.theatreCode },
    });

    res.status(201).json({ success: true, data: theatre });
  })
);

router.get(
  '/theatres',
  asyncHandler(async (req, res) => {
    const { city, status, search } = req.query;
    const filter: Record<string, unknown> = {};
    if (city) filter.city = String(city);
    if (status) filter.operatingStatus = String(status);
    if (search) {
      filter.$or = [
        { name: { $regex: String(search), $options: 'i' } },
        { theatreCode: { $regex: String(search), $options: 'i' } },
        { city: { $regex: String(search), $options: 'i' } },
      ];
    }

    const theatres = await Theatre.find(filter).sort({ createdAt: -1 });
    const theatreIds = theatres.map((t) => t._id);

    const [screenCounts, seatCounts, qrCounts, partnersList] = await Promise.all([
      TheatreScreen.aggregate([
        { $match: { theatreId: { $in: theatreIds } } },
        { $group: { _id: '$theatreId', count: { $sum: 1 } } },
      ]),
      TheatreSeat.aggregate([
        { $match: { theatreId: { $in: theatreIds }, isActive: true, isAisleGap: false } },
        { $group: { _id: '$theatreId', count: { $sum: 1 } } },
      ]),
      SeatQRCode.aggregate([
        { $match: { theatreId: { $in: theatreIds }, status: { $in: ['active', 'generated'] } } },
        { $group: { _id: '$theatreId', count: { $sum: 1 } } },
      ]),
      Partner.find({ assignedTheatres: { $in: theatreIds } }).select('name partnerCode partnerType assignedTheatres'),
    ]);

    const sMap = new Map(screenCounts.map((x) => [x._id.toString(), x.count]));
    const stMap = new Map(seatCounts.map((x) => [x._id.toString(), x.count]));
    const qMap = new Map(qrCounts.map((x) => [x._id.toString(), x.count]));
    const pMap = new Map<string, { name: string; partnerCode?: string; partnerType?: string }[]>();
    for (const p of partnersList) {
      for (const tid of p.assignedTheatres) {
        const k = tid.toString();
        pMap.set(k, [...(pMap.get(k) || []), { name: p.name, partnerCode: p.partnerCode, partnerType: p.partnerType }]);
      }
    }

    const enriched = theatres.map((t) => ({
      ...t.toObject(),
      screensCount: sMap.get(t._id.toString()) || 0,
      seatsCount: stMap.get(t._id.toString()) || 0,
      activeQrCount: qMap.get(t._id.toString()) || 0,
      assignedPartners: pMap.get(t._id.toString()) || [],
    }));

    res.json({ success: true, data: enriched });
  })
);

router.get(
  '/theatres/:id',
  asyncHandler(async (req, res) => {
    const theatre = await Theatre.findById(req.params.id);
    if (!theatre) throw new AppError('Theatre not found', 404, 'THEATRE_NOT_FOUND');
    const screens = await TheatreScreen.find({ theatreId: theatre._id }).sort({ screenNumber: 1 });
    res.json({ success: true, data: { ...theatre.toObject(), screens } });
  })
);

router.put(
  '/theatres/:id',
  asyncHandler(async (req, res) => {
    const theatre = await Theatre.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
    if (!theatre) throw new AppError('Theatre not found', 404, 'THEATRE_NOT_FOUND');
    res.json({ success: true, data: theatre });
  })
);

// --- SCREENS ---
router.post(
  '/theatres/:id/screens',
  asyncHandler(async (req, res) => {
    const theatre = await Theatre.findById(req.params.id);
    if (!theatre) throw new AppError('Theatre not found', 404, 'THEATRE_NOT_FOUND');

    const schema = z.object({
      name: z.string().min(1),
      screenNumber: z.number().int().min(1),
      capacity: z.number().int().min(0).optional(),
      rowsCount: z.number().int().min(0).optional(),
      columnsCount: z.number().int().min(0).optional(),
      aisleAfterColumns: z.array(z.number().int()).optional(),
      seatTypesConfig: z.array(z.string()).optional(),
      isActive: z.boolean().optional(),
    });
    const body = schema.parse(req.body);

    const screen = await TheatreScreen.create({
      ...body,
      theatreId: theatre._id,
    });

    res.status(201).json({ success: true, data: screen });
  })
);

router.get(
  '/theatres/:id/screens',
  asyncHandler(async (req, res) => {
    const screens = await TheatreScreen.find({ theatreId: req.params.id }).sort({ screenNumber: 1 });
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
    const stMap = new Map(seatCounts.map((x) => [x._id.toString(), x.count]));
    const qMap = new Map(qrCounts.map((x) => [x._id.toString(), x.count]));

    res.json({
      success: true,
      data: screens.map((s) => ({
        ...s.toObject(),
        seatsCount: stMap.get(s._id.toString()) || 0,
        qrCount: qMap.get(s._id.toString()) || 0,
      })),
    });
  })
);

router.get(
  '/screens/:id',
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findById(req.params.id).populate('theatreId', 'name theatreCode');
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');
    res.json({ success: true, data: screen });
  })
);

router.put(
  '/screens/:id',
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');
    res.json({ success: true, data: screen });
  })
);

router.delete(
  '/screens/:id',
  asyncHandler(async (req, res) => {
    const screenId = req.params.id;
    const activeOrders = await Order.countDocuments({
      screenId,
      status: { $nin: ['completed', 'delivered', 'cancelled', 'rejected', 'refunded'] },
    });
    if (activeOrders > 0) {
      throw new AppError('Cannot delete screen with active orders', 400, 'SCREEN_HAS_ACTIVE_ORDERS');
    }
    await TheatreSeat.deleteMany({ screenId });
    await SeatQRCode.updateMany(
      { screenId, status: { $ne: 'revoked' } },
      { $set: { status: 'revoked', revokedAt: new Date(), revokeReason: 'Screen deleted' } }
    );
    const deleted = await TheatreScreen.findByIdAndDelete(screenId);
    if (!deleted) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');
    res.json({ success: true, message: 'Screen deleted safely' });
  })
);

// --- SEATS & VISUAL LAYOUT BUILDER ---
router.post(
  '/screens/:id/seats/bulk',
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findById(req.params.id);
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');

    const schema = z.object({
      // Either row-based range generation OR explicit seat matrix from visual builder
      rowLabels: z.array(z.string()).optional(),
      startRow: z.string().optional(),
      endRow: z.string().optional(),
      seatsPerRow: z.number().int().min(1).max(60).optional(),
      aisleAfterColumns: z.array(z.number().int()).optional(),
      defaultSeatType: z.string().optional(),
      rowSeatTypes: z.record(z.string()).optional(),
      excludedSeatCodes: z.array(z.string()).optional(),
      replaceExisting: z.boolean().optional(),
      seats: z
        .array(
          z.object({
            rowLabel: z.string(),
            seatNumber: z.number().int(),
            seatCode: z.string(),
            gridRow: z.number().int(),
            gridCol: z.number().int(),
            seatType: z.string().default('Regular'),
            isAisleGap: z.boolean().default(false),
            isAvailable: z.boolean().default(true),
          })
        )
        .optional(),
    });
    const body = schema.parse(req.body);

    if (body.replaceExisting) {
      const existingOrders = await Order.countDocuments({ screenId: screen._id });
      if (existingOrders > 0) {
        throw new AppError(
          'Cannot replace all seats on a screen that has existing orders. Edit individual seats instead.',
          400,
          'SEATS_IN_USE'
        );
      }
      await TheatreSeat.deleteMany({ screenId: screen._id });
    }

    const toCreate: Array<{
      theatreId: mongoose.Types.ObjectId;
      screenId: mongoose.Types.ObjectId;
      rowLabel: string;
      seatNumber: number;
      seatCode: string;
      gridRow: number;
      gridCol: number;
      seatType: string;
      isAisleGap: boolean;
      isAvailable: boolean;
      isActive: boolean;
    }> = [];

    if (body.seats && body.seats.length > 0) {
      for (const s of body.seats) {
        toCreate.push({
          theatreId: screen.theatreId,
          screenId: screen._id,
          rowLabel: s.rowLabel.toUpperCase(),
          seatNumber: s.seatNumber,
          seatCode: s.seatCode.toUpperCase(),
          gridRow: s.gridRow,
          gridCol: s.gridCol,
          seatType: s.seatType || 'Regular',
          isAisleGap: s.isAisleGap,
          isAvailable: s.isAvailable,
          isActive: true,
        });
      }
    } else {
      let rows: string[] = body.rowLabels || [];
      if (rows.length === 0 && body.startRow && body.endRow) {
        const startCode = body.startRow.toUpperCase().charCodeAt(0);
        const endCode = body.endRow.toUpperCase().charCodeAt(0);
        for (let c = startCode; c <= endCode; c++) {
          rows.push(String.fromCharCode(c));
        }
      }
      const perRow = body.seatsPerRow || 10;
      const excluded = new Set((body.excludedSeatCodes || []).map((c) => c.toUpperCase()));

      rows.forEach((rowLabel, rowIdx) => {
        const upperRow = rowLabel.toUpperCase();
        const seatType = body.rowSeatTypes?.[upperRow] || body.defaultSeatType || 'Regular';
        for (let col = 1; col <= perRow; col++) {
          const seatCode = `${upperRow}${col}`;
          if (excluded.has(seatCode)) continue;
          toCreate.push({
            theatreId: screen.theatreId,
            screenId: screen._id,
            rowLabel: upperRow,
            seatNumber: col,
            seatCode,
            gridRow: rowIdx + 1,
            gridCol: col,
            seatType,
            isAisleGap: false,
            isAvailable: true,
            isActive: true,
          });
        }
      });
    }

    let createdCount = 0;
    let skippedCount = 0;
    for (const item of toCreate) {
      try {
        await TheatreSeat.findOneAndUpdate(
          { screenId: screen._id, seatCode: item.seatCode },
          { $setOnInsert: item },
          { upsert: true, new: true }
        );
        createdCount++;
      } catch {
        skippedCount++;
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

    const seats = await TheatreSeat.find({ screenId: screen._id }).sort({ gridRow: 1, gridCol: 1 });
    res.status(201).json({
      success: true,
      data: { createdCount, skippedCount, totalCapacity: totalSeats, seats },
    });
  })
);

router.get(
  '/screens/:id/seats',
  asyncHandler(async (req, res) => {
    const seats = await TheatreSeat.find({ screenId: req.params.id }).sort({ gridRow: 1, gridCol: 1 });
    const qrs = await SeatQRCode.find({
      screenId: req.params.id,
      status: { $ne: 'revoked' },
    }).select('seatId status qrVersion qrUrl generatedAt lastScannedAt totalScans');

    const qrBySeat = new Map(qrs.map((q) => [q.seatId.toString(), q]));
    const enriched = seats.map((s) => ({
      ...s.toObject(),
      qr: qrBySeat.get(s._id.toString()) || null,
    }));

    res.json({ success: true, data: enriched });
  })
);

router.put(
  '/seats/:id',
  asyncHandler(async (req, res) => {
    const seat = await TheatreSeat.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
    if (!seat) throw new AppError('Seat not found', 404, 'SEAT_NOT_FOUND');
    res.json({ success: true, data: seat });
  })
);

router.delete(
  '/seats/:id',
  asyncHandler(async (req, res) => {
    const seat = await TheatreSeat.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive: false, isAvailable: false } },
      { new: true }
    );
    if (!seat) throw new AppError('Seat not found', 404, 'SEAT_NOT_FOUND');
    await SeatQRCode.updateMany(
      { seatId: seat._id, status: { $ne: 'revoked' } },
      { $set: { status: 'revoked', revokedAt: new Date(), revokeReason: 'Seat deactivated' } }
    );
    res.json({ success: true, data: seat });
  })
);

// --- SHOW SESSIONS ---
router.post(
  '/screens/:id/shows',
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findById(req.params.id);
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');

    const schema = z.object({
      movieTitle: z.string().min(1),
      language: z.string().optional(),
      showTimeLabel: z.string().min(1),
      startTime: z.string().datetime(),
      endTime: z.string().datetime(),
      orderingCutoffTime: z.string().datetime().optional(),
      isOrderingAllowed: z.boolean().optional(),
      status: z.enum(['scheduled', 'active', 'completed', 'cancelled']).optional(),
    });
    const body = schema.parse(req.body);

    const start = new Date(body.startTime);
    const end = new Date(body.endTime);
    const cutoff = body.orderingCutoffTime ? new Date(body.orderingCutoffTime) : end;

    const show = await ShowSession.create({
      theatreId: screen.theatreId,
      screenId: screen._id,
      movieTitle: body.movieTitle,
      language: body.language || 'English',
      showTimeLabel: body.showTimeLabel,
      startTime: start,
      endTime: end,
      orderingCutoffTime: cutoff,
      isOrderingAllowed: body.isOrderingAllowed ?? true,
      status: body.status || 'active',
    });

    res.status(201).json({ success: true, data: show });
  })
);

router.get(
  '/screens/:id/shows',
  asyncHandler(async (req, res) => {
    const shows = await ShowSession.find({ screenId: req.params.id }).sort({ startTime: -1 });
    res.json({ success: true, data: shows });
  })
);

router.put(
  '/shows/:id',
  asyncHandler(async (req, res) => {
    const show = await ShowSession.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
    if (!show) throw new AppError('Show session not found', 404, 'SHOW_NOT_FOUND');
    res.json({ success: true, data: show });
  })
);

export default router;
