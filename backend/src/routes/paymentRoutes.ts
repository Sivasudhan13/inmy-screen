import { Router } from 'express';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import { z } from 'zod';
import { Order, Payment, Refund } from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor, assertTheatreAccess } from '../middleware/auth';
import { env } from '../config/env';
import { recordOrderFinancials, recordRefundFinancials, ensureDigitalInvoice } from '../services/financeService';
import { emitOrderUpdate } from '../services/socketService';
import { sendNotification, sendRoleBasedStaffNotification } from '../services/notificationService';

const router = Router();

function getRazorpayInstance(): Razorpay | null {
  if (env.nodeEnv === 'test' || !env.razorpayKeyId || !env.razorpayKeySecret) return null;
  return new Razorpay({
    key_id: env.razorpayKeyId,
    key_secret: env.razorpayKeySecret,
  });
}

router.post(
  '/create',
  authenticate,
  requireActor('customer'),
  asyncHandler(async (req, res) => {
    const schema = z.object({ orderId: z.string() });
    const { orderId } = schema.parse(req.body);

    const order = await Order.findById(orderId);
    if (!order || order.customerId.toString() !== req.auth!.sub) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }
    if (order.paymentStatus === 'paid') {
      throw new AppError('Order is already paid', 409, 'ALREADY_PAID');
    }

    const rzp = getRazorpayInstance();
    let razorpayOrderId: string;

    if (rzp) {
      const rzpOrder = await rzp.orders.create({
        amount: Math.round(order.totalAmount * 100),
        currency: 'INR',
        receipt: order.orderNumber,
      });
      razorpayOrderId = rzpOrder.id;
    } else {
      // Development fallback when Razorpay keys are not yet configured
      razorpayOrderId = `order_dev_${order.orderNumber}`;
    }

    const payment = await Payment.create({
      orderId: order._id,
      customerId: order.customerId,
      theatreId: order.theatreId,
      gateway: 'razorpay',
      razorpayOrderId,
      amount: order.totalAmount,
      currency: 'INR',
      status: 'created',
    });

    res.status(201).json({
      success: true,
      data: {
        paymentId: payment._id,
        razorpayOrderId,
        amount: Math.round(order.totalAmount * 100),
        currency: 'INR',
        keyId: env.razorpayKeyId || 'rzp_test_placeholder',
      },
    });
  })
);

router.post(
  '/verify',
  authenticate,
  requireActor('customer'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      orderId: z.string(),
      razorpayOrderId: z.string(),
      razorpayPaymentId: z.string(),
      razorpaySignature: z.string(),
    });
    const body = schema.parse(req.body);

    const order = await Order.findById(body.orderId);
    if (!order || order.customerId.toString() !== req.auth!.sub) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    // Duplicate payment prevention
    const alreadyCaptured = await Payment.findOne({
      razorpayPaymentId: body.razorpayPaymentId,
      status: 'captured',
    });
    if (alreadyCaptured || order.paymentStatus === 'paid') {
      return res.json({ success: true, data: { order, duplicate: true } });
    }

    if (env.razorpayKeySecret) {
      const expectedSig = crypto
        .createHmac('sha256', env.razorpayKeySecret)
        .update(`${body.razorpayOrderId}|${body.razorpayPaymentId}`)
        .digest('hex');
      if (expectedSig !== body.razorpaySignature) {
        await Payment.findOneAndUpdate(
          { razorpayOrderId: body.razorpayOrderId },
          { $set: { status: 'failed' } }
        );
        order.paymentStatus = 'failed';
        await order.save();
        throw new AppError('Invalid Razorpay payment signature', 400, 'INVALID_SIGNATURE');
      }
    }

    await Payment.findOneAndUpdate(
      { razorpayOrderId: body.razorpayOrderId },
      {
        $set: {
          razorpayPaymentId: body.razorpayPaymentId,
          razorpaySignature: body.razorpaySignature,
          status: 'captured',
        },
      }
    );

    order.paymentStatus = 'paid';
    order.status = 'received';
    order.statusHistory.push({
      status: 'received',
      timestamp: new Date(),
      note: 'Online payment verified',
    });
    await order.save();

    await recordOrderFinancials(order);
    const invoice = await ensureDigitalInvoice(order);

    emitOrderUpdate(order, 'order:created');
    await sendNotification({
      recipientType: 'customer',
      recipientId: order.customerId,
      title: `Payment Successful - ${order.orderNumber}`,
      body: `Invoice ${invoice.invoiceNumber} generated. Your food is being prepared for Seat ${order.seatCodeSnapshot}.`,
      type: 'invoice',
      data: { orderId: order._id, invoiceNumber: invoice.invoiceNumber },
    });
    await sendRoleBasedStaffNotification({
      theatreId: order.theatreId,
      roles: ['manager', 'kitchen', 'cashier'],
      title: `🍿 New Paid Order ${order.orderNumber}`,
      body: `Seat ${order.seatCodeSnapshot} (${order.screenNameSnapshot}) • ₹${order.totalAmount.toFixed(2)}`,
      type: 'order_update',
      data: { orderId: String(order._id), orderNumber: order.orderNumber, seatCode: order.seatCodeSnapshot },
    });

    res.json({ success: true, data: { order, invoice } });
  })
);

router.post(
  '/webhook',
  asyncHandler(async (req, res) => {
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    const eventId = req.headers['x-razorpay-event-id'] as string | undefined;

    if (env.razorpayWebhookSecret && signature) {
      const expected = crypto
        .createHmac('sha256', env.razorpayWebhookSecret)
        .update(JSON.stringify(req.body))
        .digest('hex');
      if (expected !== signature) {
        throw new AppError('Invalid webhook signature', 400, 'INVALID_WEBHOOK_SIGNATURE');
      }
    }

    if (eventId) {
      const existingEvent = await Payment.findOne({ webhookEventId: eventId });
      if (existingEvent) {
        return res.json({ success: true, duplicate: true });
      }
    }

    const event = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;
    if (event === 'payment.captured' && paymentEntity) {
      const payment = await Payment.findOne({ razorpayOrderId: paymentEntity.order_id });
      if (payment && payment.status !== 'captured') {
        payment.status = 'captured';
        payment.razorpayPaymentId = paymentEntity.id;
        payment.method = paymentEntity.method;
        if (eventId) payment.webhookEventId = eventId;
        payment.rawResponse = paymentEntity;
        await payment.save();

        const order = await Order.findById(payment.orderId);
        if (order && order.paymentStatus !== 'paid') {
          order.paymentStatus = 'paid';
          order.status = 'received';
          await order.save();
          await recordOrderFinancials(order);
          await ensureDigitalInvoice(order);
          emitOrderUpdate(order, 'order:created');
        }
      }
    }

    res.json({ success: true });
  })
);

router.post(
  '/refund',
  authenticate,
  requireActor('admin', 'partner'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      orderId: z.string(),
      amount: z.number().positive().optional(),
      reason: z.string().min(3),
    });
    const body = schema.parse(req.body);

    const order = await Order.findById(body.orderId);
    if (!order) throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    assertTheatreAccess(req.auth!, order.theatreId.toString());

    const payment = await Payment.findOne({ orderId: order._id, status: 'captured' });
    const refundAmount = body.amount || order.totalAmount;

    const refund = await Refund.create({
      orderId: order._id,
      paymentId: payment?._id || order._id,
      theatreId: order.theatreId,
      amount: refundAmount,
      reason: body.reason,
      status: 'processed',
      initiatedBy: req.auth!.sub as unknown as never,
      processedAt: new Date(),
    });

    order.status = 'refunded';
    order.paymentStatus = 'refunded';
    order.statusHistory.push({
      status: 'refunded',
      timestamp: new Date(),
      note: body.reason,
    });
    await order.save();

    await recordRefundFinancials(order, refundAmount);
    emitOrderUpdate(order, 'order:status_updated');

    res.json({ success: true, data: refund });
  })
);

export default router;
