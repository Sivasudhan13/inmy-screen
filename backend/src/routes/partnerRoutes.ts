import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  Order,
  PartnerWallet,
  BankAccount,
  WithdrawalRequest,
  FinancialTransaction,
  Partner,
  PartnerStaff,
  Theatre,
  TheatreScreen,
  TheatreSeat,
  SeatQRCode,
  SosAlert,
} from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor, assertTheatreAccess } from '../middleware/auth';
import { generateRef, hashPassword } from '../utils/crypto';
import { emitSosAlert } from '../services/socketService';

const router = Router();
router.use(authenticate, requireActor('partner', 'staff', 'admin'));

function resolvePartnerDateRange(range?: string, from?: string, to?: string): { start?: Date; end?: Date; label: string } {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  if (range === 'custom' && (from || to)) {
    const start = from ? new Date(from) : undefined;
    const end = to ? new Date(to) : now;
    if (end && to && to.length <= 10) {
      end.setHours(23, 59, 59, 999);
    }
    return { start, end, label: 'custom' };
  }
  if (range === 'today') {
    return { start: startOfToday, end: now, label: 'today' };
  }
  if (range === '3d') {
    return { start: new Date(startOfToday.getTime() - 2 * 86400000), end: now, label: '3d' };
  }
  if (range === '7d') {
    return { start: new Date(startOfToday.getTime() - 6 * 86400000), end: now, label: '7d' };
  }
  if (range === '30d') {
    return { start: new Date(startOfToday.getTime() - 29 * 86400000), end: now, label: '30d' };
  }
  return { label: 'all' };
}

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const theatreIdParam = req.query.theatreId ? String(req.query.theatreId) : undefined;
    let theatreIds: mongoose.Types.ObjectId[] = [];

    if (theatreIdParam) {
      assertTheatreAccess(req.auth!, theatreIdParam);
      theatreIds = [new mongoose.Types.ObjectId(theatreIdParam)];
    } else if (req.auth!.theatreIds?.length) {
      theatreIds = req.auth!.theatreIds.map((id) => new mongoose.Types.ObjectId(id));
    }

    const rangeParam = typeof req.query.range === 'string' ? req.query.range : undefined;
    const fromParam = typeof req.query.from === 'string' ? req.query.from : undefined;
    const toParam = typeof req.query.to === 'string' ? req.query.to : undefined;
    const { start, end, label } = resolvePartnerDateRange(
      rangeParam || (fromParam || toParam ? 'custom' : 'all'),
      fromParam,
      toParam
    );

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const match: Record<string, unknown> = theatreIds.length > 0 ? { theatreId: { $in: theatreIds } } : {};
    const dateFilter: Record<string, Date> = {};
    if (start) dateFilter.$gte = start;
    if (end) dateFilter.$lte = end;
    const orderMatch: Record<string, unknown> =
      start || end ? { ...match, createdAt: dateFilter } : { ...match };

    const [
      todayOrders,
      filteredOrdersCount,
      pendingOrders,
      preparingOrders,
      readyOrders,
      deliveredOrders,
      periodOrders,
      wallets,
      withdrawals,
    ] = await Promise.all([
      Order.countDocuments({ ...match, createdAt: { $gte: startOfDay } }),
      Order.countDocuments({ ...orderMatch, status: { $nin: ['rejected', 'cancelled'] } }),
      Order.countDocuments({ ...orderMatch, status: { $in: ['placed', 'received', 'accepted'] } }),
      Order.countDocuments({ ...orderMatch, status: 'preparing' }),
      Order.countDocuments({ ...orderMatch, status: 'ready' }),
      Order.countDocuments({ ...orderMatch, status: { $in: ['delivered', 'completed'] } }),
      Order.find({ ...orderMatch, status: { $nin: ['rejected', 'cancelled'] } }).select(
        'totalAmount platformFee paymentMethod'
      ),
      PartnerWallet.find(match),
      WithdrawalRequest.find(match).sort({ createdAt: -1 }).limit(10),
    ]);

    const summary = wallets.reduce(
      (acc, w) => {
        acc.grossSales += w.grossSales;
        acc.onlineSales += w.onlineSales;
        acc.codCollections += w.codCollections;
        acc.totalPlatformFees += w.totalPlatformFees;
        acc.totalRefunds += w.totalRefunds;
        acc.availableBalance += w.availableBalance;
        acc.pendingSettlement += w.pendingSettlement;
        acc.totalWithdrawn += w.totalWithdrawn;
        return acc;
      },
      {
        grossSales: 0,
        onlineSales: 0,
        codCollections: 0,
        totalPlatformFees: 0,
        totalRefunds: 0,
        availableBalance: 0,
        pendingSettlement: 0,
        totalWithdrawn: 0,
      }
    );

    const periodAgg = periodOrders.reduce(
      (acc, o) => {
        const amt = Number(o.totalAmount || 0);
        const fee = Number(o.platformFee ?? 1);
        acc.grossSales += amt;
        acc.platformFees += fee;
        if (o.paymentMethod === 'cod') {
          acc.codCollections += amt;
        } else {
          acc.onlineSales += amt;
        }
        return acc;
      },
      { grossSales: 0, onlineSales: 0, codCollections: 0, platformFees: 0 }
    );

    const isFiltered = label !== 'all';
    const effectiveGrossSales = isFiltered ? Number(periodAgg.grossSales.toFixed(2)) : summary.grossSales;
    const effectiveOnlineSales = isFiltered ? Number(periodAgg.onlineSales.toFixed(2)) : summary.onlineSales;
    const effectiveCodCollections = isFiltered ? Number(periodAgg.codCollections.toFixed(2)) : summary.codCollections;
    const effectivePlatformFees = isFiltered ? Number(periodAgg.platformFees.toFixed(2)) : summary.totalPlatformFees;
    const effectivePartnerEarnings = isFiltered
      ? Math.max(0, Number((periodAgg.grossSales - periodAgg.platformFees).toFixed(2)))
      : Math.max(0, summary.grossSales - summary.totalPlatformFees - summary.totalRefunds);

    res.json({
      success: true,
      data: {
        todayOrders,
        filteredOrdersCount,
        pendingOrders,
        preparingOrders,
        readyOrders,
        deliveredOrders,
        ...summary,
        grossSales: effectiveGrossSales,
        onlineSales: effectiveOnlineSales,
        codCollections: effectiveCodCollections,
        totalPlatformFees: effectivePlatformFees,
        partnerEarnings: effectivePartnerEarnings,
        range: {
          label,
          start: start || null,
          end: end || null,
        },
        recentWithdrawals: withdrawals,
      },
    });
  })
);

router.get(
  '/theatres',
  asyncHandler(async (req, res) => {
    let filter: Record<string, unknown> = {};
    if (req.auth!.actorType === 'partner') {
      const p = await Partner.findById(req.auth!.sub).select('assignedTheatres');
      filter = { _id: { $in: p?.assignedTheatres || [] } };
    } else if (req.auth!.actorType === 'staff') {
      const ids = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
      filter = { _id: { $in: ids } };
    }
    const theatres = await Theatre.find(filter).sort({ createdAt: -1 });
    const screens = await TheatreScreen.find({ theatreId: { $in: theatres.map((t) => t._id) } }).sort({ screenNumber: 1 });
    res.json({ success: true, data: { theatres, screens } });
  })
);

router.get(
  '/screens/:screenId/seats',
  asyncHandler(async (req, res) => {
    const screen = await TheatreScreen.findById(req.params.screenId);
    if (!screen) throw new AppError('Screen not found', 404, 'SCREEN_NOT_FOUND');
    assertTheatreAccess(req.auth!, screen.theatreId.toString());

    const seats = await TheatreSeat.find({ screenId: screen._id }).sort({ gridRow: 1, gridCol: 1 });
    const qrs = await SeatQRCode.find({ screenId: screen._id, status: { $ne: 'revoked' } });
    const qrMap = new Map(qrs.map((q) => [q.seatId.toString(), q]));

    res.json({
      success: true,
      data: seats.map((s) => ({ ...s.toObject(), qr: qrMap.get(s._id.toString()) || null })),
    });
  })
);

// --- FINANCE & WITHDRAWALS ---
router.get(
  '/finance',
  asyncHandler(async (req, res) => {
    const ids = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
    const match = req.auth!.actorType === 'admin' ? {} : { theatreId: { $in: ids } };

    const [wallets, transactions, bankAccounts, withdrawals] = await Promise.all([
      PartnerWallet.find(match).populate('theatreId', 'name theatreCode'),
      FinancialTransaction.find(match).sort({ createdAt: -1 }).limit(100),
      BankAccount.find(match),
      WithdrawalRequest.find(match).sort({ createdAt: -1 }).limit(50),
    ]);

    res.json({ success: true, data: { wallets, transactions, bankAccounts, withdrawals } });
  })
);

router.post(
  '/bank-accounts',
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      accountHolderName: z.string().min(2),
      accountNumber: z.string().min(6),
      ifscCode: z.string().min(6),
      bankName: z.string().min(2),
      upiId: z.string().optional(),
    });
    const body = schema.parse(req.body);
    assertTheatreAccess(req.auth!, body.theatreId);

    const bank = await BankAccount.create({
      theatreId: body.theatreId,
      partnerId: req.auth!.sub,
      accountHolderName: body.accountHolderName,
      accountNumberLast4: body.accountNumber.slice(-4),
      accountNumberEncrypted: Buffer.from(body.accountNumber).toString('base64'),
      ifscCode: body.ifscCode.toUpperCase(),
      bankName: body.bankName,
      upiId: body.upiId,
    });

    res.status(201).json({ success: true, data: bank });
  })
);

router.post(
  '/withdrawals',
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      bankAccountId: z.string(),
      amount: z.number().min(10),
    });
    const body = schema.parse(req.body);
    assertTheatreAccess(req.auth!, body.theatreId);

    const wallet = await PartnerWallet.findOne({ theatreId: body.theatreId });
    if (!wallet || wallet.availableBalance < body.amount) {
      throw new AppError('Insufficient available balance for withdrawal', 400, 'INSUFFICIENT_BALANCE');
    }

    wallet.availableBalance -= body.amount;
    wallet.pendingSettlement += body.amount;
    await wallet.save();

    const wr = await WithdrawalRequest.create({
      requestRef: generateRef('WDR'),
      theatreId: body.theatreId,
      partnerId: req.auth!.sub,
      bankAccountId: body.bankAccountId,
      amount: body.amount,
      status: 'pending',
    });

    res.status(201).json({ success: true, data: wr });
  })
);

// --- PARTNER STAFF ---
router.get(
  '/staff',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const filter = req.auth!.actorType === 'admin' ? {} : { partnerId: req.auth!.sub };
    const staff = await PartnerStaff.find(filter)
      .select('-passwordHash')
      .populate('theatreId', 'name theatreCode')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: staff });
  })
);

router.post(
  '/staff',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      staffCode: z.string().trim().min(3).max(20).optional(),
      name: z.string().min(2),
      email: z.string().email(),
      phone: z.string().min(8),
      password: z.string().min(6),
      staffRole: z.enum(['manager', 'kitchen', 'delivery', 'cashier']),
      permittedModules: z.array(z.string()).optional(),
    });
    const body = schema.parse(req.body);
    assertTheatreAccess(req.auth!, body.theatreId);

    const staffCode = (body.staffCode || generateRef('STF')).toUpperCase();

    const staff = await PartnerStaff.create({
      staffCode,
      partnerId: req.auth!.actorType === 'partner' ? req.auth!.sub : req.body.partnerId,
      theatreId: body.theatreId,
      name: body.name,
      email: body.email,
      phone: body.phone,
      passwordHash: await hashPassword(body.password),
      staffRole: body.staffRole,
      permittedModules: body.permittedModules || ['orders'],
    });

    const populated = await PartnerStaff.findById(staff._id)
      .select('-passwordHash')
      .populate('theatreId', 'name theatreCode');

    res.status(201).json({ success: true, data: populated });
  })
);

router.patch(
  '/staff/:id',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      isActive: z.boolean().optional(),
      password: z.string().min(6).optional(),
      staffRole: z.enum(['manager', 'kitchen', 'delivery', 'cashier']).optional(),
    });
    const body = schema.parse(req.body);
    const staff = await PartnerStaff.findById(req.params.id);
    if (!staff) throw new AppError('Staff not found', 404, 'STAFF_NOT_FOUND');
    assertTheatreAccess(req.auth!, String(staff.theatreId));

    if (typeof body.isActive === 'boolean') staff.isActive = body.isActive;
    if (body.staffRole) staff.staffRole = body.staffRole;
    if (body.password) staff.passwordHash = await hashPassword(body.password);
    await staff.save();

    const updated = await PartnerStaff.findById(staff._id)
      .select('-passwordHash')
      .populate('theatreId', 'name theatreCode');
    res.json({ success: true, data: updated });
  })
);

// --- SOS ALERTS ---
router.get(
  '/sos-alerts',
  asyncHandler(async (req, res) => {
    const theatreIds = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
    const match = req.auth!.actorType === 'admin' ? {} : { theatreId: { $in: theatreIds } };
    const alerts = await SosAlert.find(match).sort({ createdAt: -1 }).limit(100);
    res.json({ success: true, data: alerts });
  })
);

router.patch(
  '/sos-alerts/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['acknowledged', 'resolved']),
    });
    const { status } = schema.parse(req.body);

    const alert = await SosAlert.findById(req.params.id);
    if (!alert) throw new AppError('SOS alert not found', 404, 'SOS_NOT_FOUND');

    if (alert.theatreId) {
      assertTheatreAccess(req.auth!, String(alert.theatreId));
    }

    alert.status = status;
    const actorId = new mongoose.Types.ObjectId(req.auth!.sub);
    if (status === 'acknowledged') {
      alert.acknowledgedBy = actorId;
      alert.acknowledgedAt = new Date();
    } else if (status === 'resolved') {
      alert.resolvedBy = actorId;
      alert.resolvedAt = new Date();
    }
    await alert.save();

    emitSosAlert(alert.toObject() as unknown as { theatreId?: unknown; [key: string]: unknown });
    res.json({ success: true, data: alert });
  })
);

export default router;
