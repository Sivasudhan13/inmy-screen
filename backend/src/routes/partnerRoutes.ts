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
} from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor, assertTheatreAccess } from '../middleware/auth';
import { generateRef, hashPassword } from '../utils/crypto';

const router = Router();
router.use(authenticate, requireActor('partner', 'staff', 'admin'));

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

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const match = theatreIds.length > 0 ? { theatreId: { $in: theatreIds } } : {};

    const [
      todayOrders,
      pendingOrders,
      preparingOrders,
      readyOrders,
      deliveredOrders,
      wallets,
      withdrawals,
    ] = await Promise.all([
      Order.countDocuments({ ...match, createdAt: { $gte: startOfDay } }),
      Order.countDocuments({ ...match, status: { $in: ['placed', 'received', 'accepted'] } }),
      Order.countDocuments({ ...match, status: 'preparing' }),
      Order.countDocuments({ ...match, status: 'ready' }),
      Order.countDocuments({ ...match, status: { $in: ['delivered', 'completed'] } }),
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

    res.json({
      success: true,
      data: {
        todayOrders,
        pendingOrders,
        preparingOrders,
        readyOrders,
        deliveredOrders,
        ...summary,
        partnerEarnings: Math.max(0, summary.grossSales - summary.totalPlatformFees - summary.totalRefunds),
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
    const staff = await PartnerStaff.find(filter).select('-passwordHash');
    res.json({ success: true, data: staff });
  })
);

router.post(
  '/staff',
  requireActor('partner', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      name: z.string().min(2),
      email: z.string().email(),
      phone: z.string().min(8),
      password: z.string().min(6),
      staffRole: z.enum(['manager', 'kitchen', 'delivery', 'cashier']),
      permittedModules: z.array(z.string()).optional(),
    });
    const body = schema.parse(req.body);
    assertTheatreAccess(req.auth!, body.theatreId);

    const staff = await PartnerStaff.create({
      partnerId: req.auth!.actorType === 'partner' ? req.auth!.sub : req.body.partnerId,
      theatreId: body.theatreId,
      name: body.name,
      email: body.email,
      phone: body.phone,
      passwordHash: await hashPassword(body.password),
      staffRole: body.staffRole,
      permittedModules: body.permittedModules || ['orders'],
    });

    res.status(201).json({ success: true, data: { ...staff.toObject(), passwordHash: undefined } });
  })
);

export default router;
