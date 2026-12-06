import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  Theatre,
  TheatreScreen,
  TheatreSeat,
  SeatQRCode,
  QRScanLog,
  User,
  Partner,
  Order,
  FoodProduct,
  PartnerWallet,
  PlatformFee,
  FinancialTransaction,
  WithdrawalRequest,
  Settlement,
  AuditLog,
  Notification,
} from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor } from '../middleware/auth';
import { hashPassword, generateRef } from '../utils/crypto';

const router = Router();
router.use(authenticate, requireActor('admin'));

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const [
      totalTheatres,
      totalScreens,
      totalSeats,
      totalGeneratedQr,
      activeQr,
      inactiveQr,
      revokedQr,
      totalScans,
      totalCustomers,
      totalPartners,
      totalOrders,
      salesAgg,
      feeAgg,
      wallets,
      pendingWithdrawals,
    ] = await Promise.all([
      Theatre.countDocuments(),
      TheatreScreen.countDocuments(),
      TheatreSeat.countDocuments({ isActive: true, isAisleGap: false }),
      SeatQRCode.countDocuments(),
      SeatQRCode.countDocuments({ status: 'active' }),
      SeatQRCode.countDocuments({ status: { $in: ['inactive', 'suspended', 'generated'] } }),
      SeatQRCode.countDocuments({ status: 'revoked' }),
      QRScanLog.countDocuments(),
      User.countDocuments({ role: 'customer' }),
      Partner.countDocuments(),
      Order.countDocuments(),
      Order.aggregate([
        { $match: { status: { $nin: ['rejected', 'cancelled'] } } },
        { $group: { _id: null, totalSales: { $sum: '$totalAmount' } } },
      ]),
      PlatformFee.aggregate([
        { $match: { status: 'recorded' } },
        { $group: { _id: null, totalFees: { $sum: '$amount' } } },
      ]),
      PartnerWallet.find(),
      WithdrawalRequest.countDocuments({ status: 'pending' }),
    ]);

    const walletSummary = wallets.reduce(
      (acc, w) => {
        acc.totalRefunds += w.totalRefunds;
        acc.partnerPayable += w.availableBalance;
        acc.pendingSettlements += w.pendingSettlement;
        return acc;
      },
      { totalRefunds: 0, partnerPayable: 0, pendingSettlements: 0 }
    );

    res.json({
      success: true,
      data: {
        totalTheatres,
        totalScreens,
        totalSeats,
        totalGeneratedQr,
        activeQr,
        inactiveQr,
        revokedQr,
        qrPending: Math.max(0, totalSeats - activeQr - inactiveQr),
        totalScans,
        totalCustomers,
        totalPartners,
        totalOrders,
        totalSales: salesAgg[0]?.totalSales || 0,
        totalPlatformFees: feeAgg[0]?.totalFees || 0,
        totalRefunds: walletSummary.totalRefunds,
        partnerPayable: walletSummary.partnerPayable,
        pendingSettlements: walletSummary.pendingSettlements,
        withdrawalRequests: pendingWithdrawals,
      },
    });
  })
);

// --- PARTNER MANAGEMENT ---
router.get(
  '/partners',
  asyncHandler(async (_req, res) => {
    const partners = await Partner.find()
      .select('-passwordHash')
      .populate('assignedTheatres', 'name theatreCode city')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: partners });
  })
);

router.post(
  '/partners',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().min(2),
      businessName: z.string().optional(),
      theatreName: z.string().optional(),
      email: z.string().email(),
      phone: z.string().min(8),
      businessAddress: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      postalCode: z.string().optional(),
      logoUrl: z.string().optional(),
      partnerType: z.enum(['theatre_owner', 'canteen_partner', 'both']).optional(),
      qrGenerationPolicy: z.enum(['direct', 'admin_approval', 'restricted']).optional(),
      password: z.string().min(6).optional(),
      assignedTheatres: z.array(z.string()).default([]),
      status: z.enum(['active', 'suspended', 'inactive']).optional(),
      permissions: z.record(z.boolean()).optional(),
    });
    const body = schema.parse(req.body);

    const assignedTheatreIds: string[] = [...body.assignedTheatres];
    if (body.theatreName && body.theatreName.trim() && assignedTheatreIds.length === 0) {
      const tName = body.theatreName.trim();
      let existingTheatre = await Theatre.findOne({
        name: { $regex: new RegExp(`^${tName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      });
      if (!existingTheatre) {
        const prefix = tName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'TH';
        const theatreCode = `${prefix}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        existingTheatre = await Theatre.create({
          theatreCode,
          name: tName,
          ownerName: body.name,
          contactNumber: body.phone,
          email: body.email.toLowerCase(),
          address: body.businessAddress || 'Main Road',
          city: body.city || 'Chennai',
          state: body.state || 'Tamil Nadu',
          postalCode: body.postalCode || '600001',
          codEnabled: true,
          operatingStatus: 'active',
          isActive: true,
          createdBy: req.auth!.sub,
        });
        await PartnerWallet.create({ theatreId: existingTheatre._id });
      }
      assignedTheatreIds.push(existingTheatre._id.toString());
    }

    const partnerCode = generateRef('PRT');
    const cleanName = body.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'partner';
    const username = `${cleanName}_${crypto.randomBytes(2).toString('hex')}`;
    const temporaryPassword = body.password || `Ims@${crypto.randomBytes(4).toString('hex')}`;

    const partner = await Partner.create({
      partnerCode,
      username,
      name: body.name,
      businessName: body.businessName || body.theatreName,
      email: body.email.toLowerCase(),
      phone: body.phone,
      businessAddress: body.businessAddress,
      city: body.city,
      state: body.state,
      postalCode: body.postalCode,
      logoUrl: body.logoUrl,
      partnerType: body.partnerType || 'both',
      qrGenerationPolicy: body.qrGenerationPolicy || 'direct',
      passwordHash: await hashPassword(temporaryPassword),
      mustChangePassword: true,
      assignedTheatres: assignedTheatreIds,
      status: body.status || 'active',
      permissions: body.permissions || {},
      createdBy: req.auth!.sub,
    });

    await AuditLog.create({
      actorType: 'admin',
      actorId: req.auth!.sub,
      action: 'ADMIN_CREATED_PARTNER',
      entityType: 'Partner',
      entityId: partner._id,
      metadata: { partnerCode, username, assignedTheatres: assignedTheatreIds },
    });

    const populatedPartner = await Partner.findById(partner._id)
      .select('-passwordHash')
      .populate('assignedTheatres', 'name theatreCode city');

    res.status(201).json({
      success: true,
      data: {
        partner: populatedPartner,
        credentials: {
          partnerCode,
          username,
          email: partner.email,
          temporaryPassword,
        },
      },
    });
  })
);

router.post(
  '/partners/:id/reset-password',
  asyncHandler(async (req, res) => {
    const partner = await Partner.findById(req.params.id);
    if (!partner) throw new AppError('Partner not found', 404, 'PARTNER_NOT_FOUND');

    const temporaryPassword = `Ims@${crypto.randomBytes(4).toString('hex')}`;
    partner.passwordHash = await hashPassword(temporaryPassword);
    partner.mustChangePassword = true;
    await partner.save();

    await AuditLog.create({
      actorType: 'admin',
      actorId: req.auth!.sub,
      action: 'ADMIN_RESET_PARTNER_PASSWORD',
      entityType: 'Partner',
      entityId: partner._id,
    });

    res.json({
      success: true,
      data: {
        partnerId: partner._id,
        username: partner.username,
        email: partner.email,
        temporaryPassword,
      },
    });
  })
);

router.post(
  '/partners/:id/assign-theatre',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreIds: z.array(z.string()),
      mode: z.enum(['set', 'add', 'remove']).default('set'),
    });
    const { theatreIds, mode } = schema.parse(req.body);

    const partner = await Partner.findById(req.params.id);
    if (!partner) throw new AppError('Partner not found', 404, 'PARTNER_NOT_FOUND');

    const current = new Set(partner.assignedTheatres.map((id) => id.toString()));
    if (mode === 'set') {
      partner.assignedTheatres = theatreIds.map((id) => new mongoose.Types.ObjectId(id));
    } else if (mode === 'add') {
      theatreIds.forEach((id) => current.add(id));
      partner.assignedTheatres = Array.from(current).map((id) => new mongoose.Types.ObjectId(id));
    } else {
      theatreIds.forEach((id) => current.delete(id));
      partner.assignedTheatres = Array.from(current).map((id) => new mongoose.Types.ObjectId(id));
    }
    await partner.save();

    await AuditLog.create({
      actorType: 'admin',
      actorId: req.auth!.sub,
      action: 'PARTNER_THEATRE_ASSIGNED',
      entityType: 'Partner',
      entityId: partner._id,
      metadata: { mode, theatreIds },
    });

    const populated = await Partner.findById(partner._id)
      .select('-passwordHash')
      .populate('assignedTheatres', 'name theatreCode city');
    res.json({ success: true, data: populated });
  })
);

router.get(
  '/partners/:id/activity',
  asyncHandler(async (req, res) => {
    const partnerId = new mongoose.Types.ObjectId(String(req.params.id));
    const [logs, loginHistory] = await Promise.all([
      AuditLog.find({ actorId: partnerId }).sort({ createdAt: -1 }).limit(100),
      AuditLog.find({ actorId: partnerId, action: 'PARTNER_LOGIN' }).sort({ createdAt: -1 }).limit(30),
    ]);
    res.json({ success: true, data: { logs, loginHistory } });
  })
);

router.put(
  '/partners/:id',
  asyncHandler(async (req, res) => {
    const { password, ...rest } = req.body;
    const updates: Record<string, unknown> = { ...rest };
    if (password) {
      updates.passwordHash = await hashPassword(String(password));
    }
    const partner = await Partner.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true }).select(
      '-passwordHash'
    );
    if (!partner) throw new AppError('Partner not found', 404, 'PARTNER_NOT_FOUND');
    res.json({ success: true, data: partner });
  })
);

// --- GLOBAL ORDERS & PRODUCT MONITORING ---
router.get(
  '/orders',
  asyncHandler(async (req, res) => {
    const { theatreId, screenId, status, paymentMethod, from, to } = req.query;
    const filter: Record<string, unknown> = {};
    if (theatreId) filter.theatreId = new mongoose.Types.ObjectId(String(theatreId));
    if (screenId) filter.screenId = new mongoose.Types.ObjectId(String(screenId));
    if (status) filter.status = String(status);
    if (paymentMethod) filter.paymentMethod = String(paymentMethod);
    if (from || to) {
      const df: Record<string, Date> = {};
      if (from) df.$gte = new Date(String(from));
      if (to) df.$lte = new Date(String(to));
      filter.createdAt = df;
    }

    const orders = await Order.find(filter)
      .populate('customerId', 'fullName mobileNumber email')
      .sort({ createdAt: -1 })
      .limit(200);
    res.json({ success: true, data: orders });
  })
);

router.get(
  '/products',
  asyncHandler(async (req, res) => {
    const { theatreId } = req.query;
    const filter: Record<string, unknown> = theatreId ? { theatreId } : {};
    const products = await FoodProduct.find(filter)
      .populate('theatreId', 'name theatreCode')
      .populate('categoryId', 'name')
      .sort({ createdAt: -1 })
      .limit(200);
    res.json({ success: true, data: products });
  })
);

// --- FINANCIAL MANAGEMENT ---
router.get(
  '/finance',
  asyncHandler(async (_req, res) => {
    const [wallets, transactions, withdrawals, settlements, platformFees] = await Promise.all([
      PartnerWallet.find().populate('theatreId', 'name theatreCode city'),
      FinancialTransaction.find().populate('theatreId', 'name').sort({ createdAt: -1 }).limit(100),
      WithdrawalRequest.find()
        .populate('theatreId', 'name')
        .populate('partnerId', 'name email')
        .sort({ createdAt: -1 }),
      Settlement.find().populate('theatreId', 'name').sort({ createdAt: -1 }),
      PlatformFee.find().sort({ createdAt: -1 }).limit(100),
    ]);

    res.json({
      success: true,
      data: { wallets, transactions, withdrawals, settlements, platformFees },
    });
  })
);

router.patch(
  '/withdrawals/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(['approved', 'rejected', 'paid']),
      utrNumber: z.string().optional(),
      adminNote: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const wr = await WithdrawalRequest.findById(req.params.id);
    if (!wr) throw new AppError('Withdrawal request not found', 404, 'NOT_FOUND');

    const wallet = await PartnerWallet.findOne({ theatreId: wr.theatreId });
    if (body.status === 'rejected' && wr.status === 'pending' && wallet) {
      wallet.pendingSettlement -= wr.amount;
      wallet.availableBalance += wr.amount;
      await wallet.save();
    } else if (body.status === 'paid' && wr.status !== 'paid' && wallet) {
      wallet.pendingSettlement = Math.max(0, wallet.pendingSettlement - wr.amount);
      wallet.totalWithdrawn += wr.amount;
      await wallet.save();

      await FinancialTransaction.create({
        transactionRef: generateRef('PAYOUT'),
        theatreId: wr.theatreId,
        type: 'withdrawal_debit',
        amount: wr.amount,
        direction: 'debit',
        balanceAfter: wallet.availableBalance,
        description: `Withdrawal ${wr.requestRef} paid (UTR: ${body.utrNumber || 'N/A'})`,
        isImmutable: true,
      });
    }

    wr.status = body.status;
    wr.utrNumber = body.utrNumber;
    wr.adminNote = body.adminNote;
    wr.reviewedBy = new mongoose.Types.ObjectId(req.auth!.sub);
    wr.reviewedAt = new Date();
    await wr.save();

    res.json({ success: true, data: wr });
  })
);

router.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100);
    res.json({ success: true, data: logs });
  })
);

router.get(
  '/notifications',
  asyncHandler(async (_req, res) => {
    const items = await Notification.find({ recipientType: 'admin' }).sort({ createdAt: -1 }).limit(50);
    res.json({ success: true, data: items });
  })
);

// --- SUPER ADMIN DAILY BUSINESS MONITORING ---
router.get(
  '/business-monitoring',
  asyncHandler(async (req, res) => {
    const { range = 'today', from, to, partnerId, theatreId } = req.query;

    const now = new Date();
    let startDate = new Date();
    startDate.setHours(0, 0, 0, 0);
    let endDate = new Date();

    if (range === 'yesterday') {
      startDate = new Date(startDate.getTime() - 24 * 60 * 60 * 1000);
      endDate = new Date(startDate.getTime() + 24 * 60 * 60 * 1000 - 1);
    } else if (range === '7d') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (range === '30d') {
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (range === 'custom' && from && to) {
      startDate = new Date(String(from));
      endDate = new Date(String(to));
    }

    const orderMatch: Record<string, unknown> = { createdAt: { $gte: startDate, $lte: endDate } };
    if (theatreId) {
      orderMatch.theatreId = new mongoose.Types.ObjectId(String(theatreId));
    } else if (partnerId) {
      const p = await Partner.findById(String(partnerId)).select('assignedTheatres');
      if (p) orderMatch.theatreId = { $in: p.assignedTheatres };
    }

    const [
      totalPartners,
      activePartners,
      suspendedPartners,
      periodOrders,
      salesAgg,
      onlineAgg,
      codAgg,
      dailyChart,
    ] = await Promise.all([
      Partner.countDocuments(),
      Partner.countDocuments({ status: 'active' }),
      Partner.countDocuments({ status: 'suspended' }),
      Order.countDocuments(orderMatch),
      Order.aggregate([
        { $match: { ...orderMatch, status: { $nin: ['rejected', 'cancelled'] } } },
        { $group: { _id: null, totalSales: { $sum: '$totalAmount' }, totalFees: { $sum: '$platformFee' } } },
      ]),
      Order.aggregate([
        { $match: { ...orderMatch, paymentMethod: 'online', paymentStatus: 'paid' } },
        { $group: { _id: null, total: { $sum: '$totalAmount' } } },
      ]),
      Order.aggregate([
        { $match: { ...orderMatch, paymentMethod: 'cod' } },
        { $group: { _id: null, total: { $sum: '$totalAmount' } } },
      ]),
      Order.aggregate([
        { $match: { ...orderMatch, status: { $nin: ['rejected', 'cancelled'] } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            orders: { $sum: 1 },
            sales: { $sum: '$totalAmount' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    res.json({
      success: true,
      data: {
        totalPartners,
        activePartners,
        suspendedPartners,
        periodOrders,
        periodSales: salesAgg[0]?.totalSales || 0,
        periodPlatformFees: salesAgg[0]?.totalFees || 0,
        onlinePayments: onlineAgg[0]?.total || 0,
        codCollections: codAgg[0]?.total || 0,
        dailyChart,
      },
    });
  })
);

router.get(
  '/partner-performance',
  asyncHandler(async (_req, res) => {
    const partners = await Partner.find().select('name partnerCode email status assignedTheatres qrGenerationPolicy');
    const results = await Promise.all(
      partners.map(async (p) => {
        const [ordersCount, salesAgg, qrCount] = await Promise.all([
          Order.countDocuments({ theatreId: { $in: p.assignedTheatres } }),
          Order.aggregate([
            { $match: { theatreId: { $in: p.assignedTheatres }, status: { $nin: ['rejected', 'cancelled'] } } },
            { $group: { _id: null, sales: { $sum: '$totalAmount' }, fees: { $sum: '$platformFee' } } },
          ]),
          SeatQRCode.countDocuments({ theatreId: { $in: p.assignedTheatres }, status: 'active' }),
        ]);
        return {
          partnerId: p._id,
          partnerCode: p.partnerCode,
          name: p.name,
          status: p.status,
          theatresCount: p.assignedTheatres.length,
          activeQrCount: qrCount,
          ordersCount,
          totalSales: salesAgg[0]?.sales || 0,
          platformFees: salesAgg[0]?.fees || 0,
        };
      })
    );
    res.json({ success: true, data: results });
  })
);

router.get(
  '/theatre-performance',
  asyncHandler(async (_req, res) => {
    const agg = await Order.aggregate([
      { $match: { status: { $nin: ['rejected', 'cancelled'] } } },
      {
        $group: {
          _id: '$theatreId',
          theatreName: { $first: '$theatreNameSnapshot' },
          ordersCount: { $sum: 1 },
          totalSales: { $sum: '$totalAmount' },
          platformFees: { $sum: '$platformFee' },
        },
      },
      { $sort: { totalSales: -1 } },
    ]);
    res.json({ success: true, data: agg });
  })
);

export default router;
