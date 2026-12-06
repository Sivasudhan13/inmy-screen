import { Router } from 'express';
import { z } from 'zod';
import { User, AuditLog, Notification } from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor } from '../middleware/auth';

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

export default router;
