import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User, AuditLog, Notification, SosAlert, Order, SeatOrderingSession } from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor } from '../middleware/auth';
import { generateRef } from '../utils/crypto';
import { emitSosAlert } from '../services/socketService';
import { sendRoleBasedStaffNotification } from '../services/notificationService';

const router = Router();
router.use(authenticate, requireActor('customer'));

router.get(
  '/profile',
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.auth!.sub).select('-passwordHash -otpCodeHash');
    if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    res.json({ success: true, data: user });
  })
);

router.put(
  '/profile',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      fullName: z.string().min(2).max(100),
    });
    const { fullName } = schema.parse(req.body);
    const user = await User.findByIdAndUpdate(
      req.auth!.sub,
      { $set: { fullName } },
      { new: true }
    ).select('-passwordHash -otpCodeHash');
    res.json({ success: true, data: user });
  })
);

router.delete(
  '/account',
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');

    // Anonymize PII while preserving immutable financial/order audit records
    user.fullName = 'Deleted Customer';
    user.email = `deleted_${user._id}@deleted.inmyscreen.local`;
    user.mobileNumber = undefined;
    user.googleId = undefined;
    user.fcmTokens = [];
    user.isActive = false;
    await user.save();

    await AuditLog.create({
      actorType: 'customer',
      actorId: user._id,
      action: 'CUSTOMER_ACCOUNT_DELETED',
      entityType: 'User',
      entityId: user._id,
    });

    res.json({ success: true, message: 'Account deleted successfully' });
  })
);

router.post(
  '/support',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      orderId: z.string().optional(),
      category: z.enum(['payment_issue', 'missing_item', 'wrong_item', 'order_delay', 'refund_issue', 'other']),
      message: z.string().min(5).max(1000),
    });
    const body = schema.parse(req.body);

    const ticket = await AuditLog.create({
      actorType: 'customer',
      actorId: req.auth!.sub,
      action: `SUPPORT_${body.category.toUpperCase()}`,
      entityType: body.orderId ? 'Order' : 'Support',
      entityId: body.orderId as unknown as never,
      metadata: { category: body.category, message: body.message },
    });

    await Notification.create({
      recipientType: 'admin',
      recipientId: req.auth!.sub,
      title: `Customer Support: ${body.category.replace(/_/g, ' ')}`,
      body: body.message,
      type: 'system',
      data: { orderId: body.orderId, ticketId: ticket._id },
    });

    res.status(201).json({ success: true, data: { ticketId: ticket._id, status: 'received' } });
  })
);

router.post(
  '/sos',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string().optional(),
      theatreName: z.string().optional(),
      screenName: z.string().optional(),
      seatCode: z.string().optional(),
      message: z.string().max(500).optional(),
    });
    const body = schema.parse(req.body || {});

    const user = await User.findById(req.auth!.sub).select('fullName mobileNumber email');
    if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');

    let theatreId: mongoose.Types.ObjectId | undefined =
      body.theatreId && mongoose.Types.ObjectId.isValid(body.theatreId)
        ? new mongoose.Types.ObjectId(body.theatreId)
        : undefined;
    let theatreName = body.theatreName;
    let screenName = body.screenName;
    let seatCode = body.seatCode;

    if (!theatreId || !seatCode) {
      const latestOrder = await Order.findOne({ customerId: user._id }).sort({ createdAt: -1 });
      if (latestOrder) {
        theatreId = theatreId || latestOrder.theatreId;
        theatreName = theatreName || latestOrder.theatreNameSnapshot;
        screenName = screenName || latestOrder.screenNameSnapshot;
        seatCode = seatCode || latestOrder.seatCodeSnapshot;
      } else {
        const latestSess = await SeatOrderingSession.findOne({ customerId: user._id })
          .sort({ createdAt: -1 })
          .populate('theatreId', 'name')
          .populate('screenId', 'name')
          .populate('seatId', 'seatCode');
        if (latestSess) {
          const th = latestSess.theatreId as unknown as { _id?: mongoose.Types.ObjectId; name?: string } | undefined;
          const scr = latestSess.screenId as unknown as { name?: string } | undefined;
          const st = latestSess.seatId as unknown as { seatCode?: string } | undefined;
          theatreId = theatreId || th?._id;
          theatreName = theatreName || th?.name;
          screenName = screenName || scr?.name;
          seatCode = seatCode || st?.seatCode;
        }
      }
    }

    const alert = await SosAlert.create({
      alertRef: generateRef('SOS'),
      customerId: user._id,
      customerName: user.fullName || 'Customer',
      customerPhone: user.mobileNumber || user.email || 'Not provided',
      theatreId,
      theatreName,
      screenName,
      seatCode,
      message: body.message || 'Emergency SOS triggered by customer',
      status: 'active',
    });

    emitSosAlert(alert.toObject() as unknown as { theatreId?: unknown; [key: string]: unknown });

    if (theatreId) {
      await sendRoleBasedStaffNotification({
        theatreId,
        roles: ['manager', 'kitchen', 'delivery', 'cashier'],
        title: `🚨 SOS Alert — Seat ${seatCode || 'Unknown'}`,
        body: `${alert.customerName} (${alert.customerPhone}): ${alert.message}`,
        type: 'sos_alert',
        data: {
          alertId: String(alert._id),
          alertRef: alert.alertRef,
          seatCode: seatCode || '',
          screenName: screenName || '',
          customerPhone: alert.customerPhone,
        },
      });
    }

    await AuditLog.create({
      actorType: 'customer',
      actorId: user._id,
      action: 'CUSTOMER_SOS_TRIGGERED',
      entityType: 'SosAlert',
      entityId: alert._id,
      metadata: {
        theatreId: theatreId ? String(theatreId) : undefined,
        seatCode,
        customerPhone: alert.customerPhone,
      },
    });

    res.status(201).json({ success: true, data: alert });
  })
);

export default router;
