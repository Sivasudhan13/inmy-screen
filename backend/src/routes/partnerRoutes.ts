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
  Notification,
} from '../models';
import { StaffAttendance } from '../models/StaffAttendance';
import { KitchenStock } from '../models/KitchenStock';
import { asyncHandler, AppError } from '../utils/errors';
import { getOrderFeeDeduction } from '../utils/pricing';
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
        'totalAmount platformFee convenienceFee gstAmount paymentMethod'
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
        const fee = getOrderFeeDeduction(o);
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
  requireActor('partner', 'staff', 'admin'),
  asyncHandler(async (req, res) => {
    if (req.auth!.actorType === 'staff' && req.auth!.role !== 'manager') {
      throw new AppError('Only managers can view staff list', 403, 'FORBIDDEN');
    }
    const filter =
      req.auth!.actorType === 'admin'
        ? {}
        : req.auth!.actorType === 'staff'
        ? { theatreId: { $in: req.auth!.theatreIds || [] } }
        : { partnerId: req.auth!.sub };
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
      monthlySalary: z.number().min(0).default(0),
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
      monthlySalary: body.monthlySalary,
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
  requireActor('partner', 'staff', 'admin'),
  asyncHandler(async (req, res) => {
    if (req.auth!.actorType === 'staff' && req.auth!.role !== 'manager') {
      throw new AppError('Only managers can manage staff', 403, 'FORBIDDEN');
    }
    const schema = z.object({
      name: z.string().trim().min(2).optional(),
      phone: z.string().trim().min(8).max(20).optional(),
      isActive: z.boolean().optional(),
      password: z.string().min(6).optional(),
      staffRole: z.enum(['manager', 'kitchen', 'delivery', 'cashier']).optional(),
      monthlySalary: z.number().min(0).optional(),
    });
    const body = schema.parse(req.body);
    const staff = await PartnerStaff.findById(req.params.id);
    if (!staff) throw new AppError('Staff not found', 404, 'STAFF_NOT_FOUND');
    assertTheatreAccess(req.auth!, String(staff.theatreId));

    if (body.name) staff.name = body.name;
    if (body.phone) staff.phone = body.phone;
    if (typeof body.monthlySalary === 'number') staff.monthlySalary = body.monthlySalary;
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

router.patch(
  '/theatres/:theatreId/manager-phone',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      managerPhone: z.string().trim().min(10).max(20),
    });
    const body = schema.parse(req.body);
    assertTheatreAccess(req.auth!, String(req.params.theatreId));
    const theatre = await Theatre.findByIdAndUpdate(
      req.params.theatreId,
      { $set: { managerPhone: body.managerPhone } },
      { new: true }
    );
    if (!theatre) throw new AppError('Theatre not found', 404, 'THEATRE_NOT_FOUND');
    res.json({ success: true, data: theatre });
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

// --- CRM: SALARY & ATTENDANCE ---
router.post(
  '/staff/:id/pay-salary',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ amount: z.number().min(0).optional() });
    const body = schema.parse(req.body || {});
    const staff = await PartnerStaff.findById(req.params.id);
    if (!staff) throw new AppError('Staff not found', 404, 'STAFF_NOT_FOUND');
    assertTheatreAccess(req.auth!, String(staff.theatreId));

    staff.lastSalaryPaidAt = new Date();
    staff.lastSalaryAmount = typeof body.amount === 'number' ? body.amount : staff.monthlySalary || 0;
    await staff.save();

    const updated = await PartnerStaff.findById(staff._id)
      .select('-passwordHash')
      .populate('theatreId', 'name theatreCode');
    res.json({ success: true, data: updated });
  })
);

router.get(
  '/staff/attendance',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    const theatreIds = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
    const match = req.auth!.actorType === 'admin' ? { date } : { date, theatreId: { $in: theatreIds } };
    const records = await StaffAttendance.find(match);
    res.json({ success: true, data: records });
  })
);

router.post(
  '/staff/attendance',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      staffId: z.string(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.enum(['present', 'absent', 'half_day', 'leave']),
      note: z.string().max(200).optional(),
    });
    const body = schema.parse(req.body);
    const staff = await PartnerStaff.findById(body.staffId);
    if (!staff) throw new AppError('Staff not found', 404, 'STAFF_NOT_FOUND');
    assertTheatreAccess(req.auth!, String(staff.theatreId));

    const record = await StaffAttendance.findOneAndUpdate(
      { staffId: staff._id, date: body.date },
      {
        $set: {
          partnerId: staff.partnerId,
          theatreId: staff.theatreId,
          status: body.status,
          note: body.note,
        },
      },
      { upsert: true, new: true }
    );
    res.json({ success: true, data: record });
  })
);

router.post(
  '/staff/fcm-token',
  requireActor('staff'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ fcmToken: z.string().min(10) });
    const { fcmToken } = schema.parse(req.body);
    await PartnerStaff.findByIdAndUpdate(req.auth!.sub, { $addToSet: { fcmTokens: fcmToken } });
    res.json({ success: true });
  })
);

router.post(
  '/staff/fcm-token-remove',
  requireActor('staff'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ fcmToken: z.string().min(10) });
    const { fcmToken } = schema.parse(req.body);
    await PartnerStaff.findByIdAndUpdate(req.auth!.sub, { $pull: { fcmTokens: fcmToken } });
    res.json({ success: true });
  })
);

router.get(
  '/staff/my-summary',
  requireActor('staff'),
  asyncHandler(async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const [staff, attendance, todayAttendance, notifications] = await Promise.all([
      PartnerStaff.findById(req.auth!.sub).select('-passwordHash').populate('theatreId', 'name theatreCode'),
      StaffAttendance.find({ staffId: req.auth!.sub }).sort({ date: -1 }).limit(30),
      StaffAttendance.findOne({ staffId: req.auth!.sub, date: today }),
      Notification.find({ recipientType: 'staff', recipientId: req.auth!.sub }).sort({ createdAt: -1 }).limit(25),
    ]);
    res.json({ success: true, data: { staff, attendance, todayAttendance, notifications } });
  })
);

router.post(
  '/staff/my-attendance',
  requireActor('staff'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['present', 'half_day', 'leave']),
      note: z.string().max(200).optional(),
    });
    const body = schema.parse(req.body);
    const staff = await PartnerStaff.findById(req.auth!.sub);
    if (!staff) throw new AppError('Staff not found', 404, 'STAFF_NOT_FOUND');

    const date = new Date().toISOString().slice(0, 10);
    const record = await StaffAttendance.findOneAndUpdate(
      { staffId: staff._id, date },
      {
        $set: {
          partnerId: staff.partnerId,
          theatreId: staff.theatreId,
          status: body.status,
          note: body.note || 'Self check-in via Staff App',
        },
      },
      { upsert: true, new: true }
    );
    res.json({ success: true, data: record });
  })
);

// --- DELIVERY FEEDBACK & RATINGS ---
router.get(
  '/feedbacks',
  asyncHandler(async (req, res) => {
    const theatreIds = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
    const match = req.auth!.actorType === 'admin'
      ? { deliveryRating: { $gte: 1 } }
      : { theatreId: { $in: theatreIds }, deliveryRating: { $gte: 1 } };
    const orders = await Order.find(match)
      .populate('customerId', 'fullName mobileNumber')
      .select('orderNumber seatCodeSnapshot screenNameSnapshot theatreNameSnapshot deliveryRating deliveryFeedback ratedAt customerId')
      .sort({ ratedAt: -1 })
      .limit(100);
    const avgRating =
      orders.length > 0
        ? Number((orders.reduce((s, o) => s + (o.deliveryRating || 0), 0) / orders.length).toFixed(2))
        : 0;
    res.json({ success: true, data: { avgRating, count: orders.length, feedbacks: orders } });
  })
);

// --- KITCHEN STOCK MANAGEMENT ---
router.get(
  '/kitchen-stocks',
  asyncHandler(async (req, res) => {
    const theatreIds = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
    const match = req.auth!.actorType === 'admin' ? {} : { theatreId: { $in: theatreIds } };
    const stocks = await KitchenStock.find(match).sort({ itemName: 1 });
    res.json({ success: true, data: stocks });
  })
);

router.post(
  '/kitchen-stocks',
  requireActor('partner', 'staff', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      itemName: z.string().trim().min(2).max(100),
      unit: z.enum(['kg', 'liters', 'pcs', 'packets', 'boxes']).default('pcs'),
      currentStock: z.number().min(0).default(0),
      lowStockAlertLevel: z.number().min(0).default(10),
    });
    const body = schema.parse(req.body);
    assertTheatreAccess(req.auth!, body.theatreId);

    const stock = await KitchenStock.create({
      ...body,
      lastUpdatedBy: req.auth!.actorType.toUpperCase(),
      usageLogs:
        body.currentStock > 0
          ? [
              {
                action: 'added',
                quantity: body.currentStock,
                balanceAfter: body.currentStock,
                note: 'Initial stock',
                byName: req.auth!.actorType.toUpperCase(),
                at: new Date(),
              },
            ]
          : [],
    });
    res.status(201).json({ success: true, data: stock });
  })
);

router.post(
  '/kitchen-stocks/:id/adjust',
  requireActor('partner', 'staff', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      action: z.enum(['added', 'taken']),
      quantity: z.number().positive(),
      note: z.string().max(200).optional(),
      byName: z.string().max(80).optional(),
    });
    const body = schema.parse(req.body);
    const stock = await KitchenStock.findById(req.params.id);
    if (!stock) throw new AppError('Kitchen stock item not found', 404, 'STOCK_NOT_FOUND');
    assertTheatreAccess(req.auth!, String(stock.theatreId));

    const nextStock =
      body.action === 'added'
        ? Number((stock.currentStock + body.quantity).toFixed(2))
        : Math.max(0, Number((stock.currentStock - body.quantity).toFixed(2)));

    const actorLabel = body.byName || req.auth!.role || req.auth!.actorType;
    stock.currentStock = nextStock;
    stock.lastUpdatedBy = actorLabel;
    stock.usageLogs.unshift({
      action: body.action,
      quantity: body.quantity,
      balanceAfter: nextStock,
      note: body.note,
      byName: actorLabel,
      at: new Date(),
    });
    if (stock.usageLogs.length > 50) stock.usageLogs = stock.usageLogs.slice(0, 50);
    await stock.save();

    res.json({ success: true, data: stock });
  })
);

router.delete(
  '/kitchen-stocks/:id',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const stock = await KitchenStock.findById(req.params.id);
    if (!stock) throw new AppError('Kitchen stock item not found', 404, 'STOCK_NOT_FOUND');
    assertTheatreAccess(req.auth!, String(stock.theatreId));
    await stock.deleteOne();
    res.json({ success: true });
  })
);

export default router;
