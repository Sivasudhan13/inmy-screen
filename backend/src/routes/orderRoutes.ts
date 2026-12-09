import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  Order,
  OrderItem,
  SeatOrderingSession,
  ShowSession,
  Theatre,
  TheatreScreen,
  TheatreSeat,
  FoodProduct,
  ProductVariant,
  ProductAddon,
  Inventory,
  Cart,
  QRScanLog,
  Partner,
} from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor, assertTheatreAccess } from '../middleware/auth';
import { generateRef } from '../utils/crypto';
import { env } from '../config/env';
import { calculateOrderFees } from '../utils/pricing';
import { getFeeConfig } from '../services/feeConfigService';
import { emitOrderUpdate } from '../services/socketService';
import { sendNotification, sendRoleBasedStaffNotification } from '../services/notificationService';
import { recordOrderFinancials, ensureDigitalInvoice, streamInvoicePdf } from '../services/financeService';

export const customerOrderRouter = Router();
export const partnerOrderRouter = Router();

// --- CUSTOMER ORDERS ---
customerOrderRouter.use(authenticate);

customerOrderRouter.post(
  '/',
  requireActor('customer'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      seatOrderingSessionId: z.string(),
      paymentMethod: z.enum(['online', 'cod']),
      idempotencyKey: z.string().optional(),
      items: z
        .array(
          z.object({
            productId: z.string(),
            variantId: z.string().optional(),
            addonIds: z.array(z.string()).default([]),
            quantity: z.number().int().min(1).max(50),
            specialInstructions: z.string().optional(),
          })
        )
        .min(1),
    });
    const body = schema.parse(req.body);

    if (body.idempotencyKey) {
      const existing = await Order.findOne({ idempotencyKey: body.idempotencyKey });
      if (existing) {
        const existingItems = await OrderItem.find({ orderId: existing._id });
        return res.status(200).json({ success: true, data: { order: existing, items: existingItems, duplicate: true } });
      }
    }

    const session = await SeatOrderingSession.findById(body.seatOrderingSessionId);
    if (!session || session.customerId.toString() !== req.auth!.sub) {
      throw new AppError('Invalid seat ordering session', 404, 'SESSION_NOT_FOUND');
    }
    if (session.status !== 'active' || session.expiresAt < new Date()) {
      throw new AppError('Seat ordering session has expired. Please re-scan your seat QR.', 410, 'SESSION_EXPIRED');
    }

    const [theatre, screen, seat, show] = await Promise.all([
      Theatre.findById(session.theatreId),
      TheatreScreen.findById(session.screenId),
      TheatreSeat.findById(session.seatId),
      ShowSession.findById(session.showSessionId),
    ]);

    if (!theatre || !theatre.isActive || theatre.operatingStatus !== 'active') {
      throw new AppError('Theatre is not active', 400, 'THEATRE_INACTIVE');
    }
    if (!screen || !screen.isActive || !seat || !seat.isActive) {
      throw new AppError('Screen or seat is not active', 400, 'SEAT_INACTIVE');
    }
    if (!show || show.status !== 'active' || !show.isOrderingAllowed || new Date() > show.orderingCutoffTime) {
      throw new AppError('Ordering cutoff for this show has passed', 400, 'SHOW_CUTOFF_PASSED');
    }

    if (body.paymentMethod === 'cod' && !theatre.codEnabled) {
      throw new AppError('Cash on Delivery is disabled for this theatre', 400, 'COD_DISABLED');
    }

    // Calculate authoritative pricing from DB
    let subtotal = 0;
    let discountAmount = 0;
    let taxAmount = 0;
    const preparedItems: Array<{
      productId: mongoose.Types.ObjectId;
      productName: string;
      variantName?: string;
      addons: { name: string; price: number }[];
      unitPrice: number;
      quantity: number;
      lineTotal: number;
      specialInstructions?: string;
    }> = [];

    for (const reqItem of body.items) {
      const product = await FoodProduct.findOne({
        _id: reqItem.productId,
        theatreId: theatre._id,
        isActive: true,
        isAvailable: true,
      });
      if (!product) {
        throw new AppError(`Product ${reqItem.productId} is unavailable`, 400, 'PRODUCT_UNAVAILABLE');
      }

      const inv = await Inventory.findOne({ productId: product._id });
      if (inv && inv.trackInventory && inv.stockQuantity < reqItem.quantity) {
        throw new AppError(`Insufficient stock for ${product.name}`, 400, 'OUT_OF_STOCK');
      }

      let unitPrice = product.price;
      let variantName: string | undefined;
      if (reqItem.variantId) {
        const variant = await ProductVariant.findOne({ _id: reqItem.variantId, productId: product._id });
        if (variant) {
          unitPrice += variant.priceDelta;
          variantName = variant.name;
        }
      }

      const addonsList: { name: string; price: number }[] = [];
      if (reqItem.addonIds.length > 0) {
        const addons = await ProductAddon.find({ _id: { $in: reqItem.addonIds }, productId: product._id });
        for (const a of addons) {
          addonsList.push({ name: a.name, price: a.price });
          unitPrice += a.price;
        }
      }

      const lineGross = unitPrice * reqItem.quantity;
      const lineDiscount = Number(((lineGross * (product.discountPercent || 0)) / 100).toFixed(2));
      const lineNet = lineGross - lineDiscount;
      const lineTax = Number(((lineNet * (product.taxPercent || 0)) / 100).toFixed(2));

      subtotal += lineGross;
      discountAmount += lineDiscount;
      taxAmount += lineTax;

      preparedItems.push({
        productId: product._id,
        productName: product.name,
        variantName,
        addons: addonsList,
        unitPrice,
        quantity: reqItem.quantity,
        lineTotal: Number((lineNet + lineTax).toFixed(2)),
        specialInstructions: reqItem.specialInstructions,
      });
    }

    // Decrement inventory atomically
    for (const item of preparedItems) {
      await Inventory.findOneAndUpdate(
        { productId: item.productId, trackInventory: true, stockQuantity: { $gte: item.quantity } },
        { $inc: { stockQuantity: -item.quantity } }
      );
    }

    const netFoodPrice = Number((subtotal - discountAmount).toFixed(2));
    const feeConfig = await getFeeConfig();
    const fees = calculateOrderFees(netFoodPrice, taxAmount, feeConfig);

    const deliveryOtp = String(Math.floor(1000 + Math.random() * 9000));

    const order = await Order.create({
      orderNumber: generateRef('IMS'),
      customerId: req.auth!.sub,
      theatreId: theatre._id,
      screenId: screen._id,
      seatId: seat._id,
      qrId: session.qrId,
      showSessionId: show._id,
      seatOrderingSessionId: session._id,
      seatCodeSnapshot: seat.seatCode,
      screenNameSnapshot: screen.name,
      theatreNameSnapshot: theatre.name,
      movieTitleSnapshot: show.movieTitle,
      showTimeSnapshot: show.showTimeLabel,
      subtotal: Number(subtotal.toFixed(2)),
      discountAmount: Number(discountAmount.toFixed(2)),
      taxAmount: fees.totalTaxAmount,
      platformFee: fees.platformFee,
      transactionFee: fees.transactionFee,
      infrastructureFee: fees.infrastructureFee,
      applicationFee: fees.applicationFee,
      applicationFeeGst: fees.applicationFeeGst,
      convenienceFee: fees.convenienceFee,
      convenienceFeeGst: fees.convenienceFeeGst,
      gstAmount: fees.gstAmount,
      totalAmount: fees.totalAmount,
      paymentMethod: body.paymentMethod,
      paymentStatus: body.paymentMethod === 'cod' ? 'pending' : 'pending',
      status: 'placed',
      deliveryOtp,
      idempotencyKey: body.idempotencyKey,
      statusHistory: [{ status: 'placed', timestamp: new Date(), note: 'Order placed by customer' }],
    });

    const createdItems = await OrderItem.insertMany(
      preparedItems.map((pi) => ({ ...pi, orderId: order._id }))
    );

    // Clear cart & update latest QR scan log
    await Cart.findOneAndDelete({ seatOrderingSessionId: session._id });
    await QRScanLog.findOneAndUpdate(
      { qrId: session.qrId, customerId: req.auth!.sub },
      { $set: { orderCreated: true, orderId: order._id } },
      { sort: { scannedAt: -1 } }
    );

    if (body.paymentMethod === 'cod') {
      emitOrderUpdate(order, 'order:created');
      await sendNotification({
        recipientType: 'customer',
        recipientId: req.auth!.sub,
        title: `Order ${order.orderNumber} Placed`,
        body: `Your order for Seat ${order.seatCodeSnapshot} (${order.screenNameSnapshot}) has been sent to the kitchen.`,
        type: 'order_update',
        data: { orderId: order._id },
      });
      await sendRoleBasedStaffNotification({
        theatreId: order.theatreId,
        roles: ['manager', 'kitchen', 'cashier'],
        title: `🍿 New COD Order ${order.orderNumber}`,
        body: `Seat ${order.seatCodeSnapshot} (${order.screenNameSnapshot}) • ₹${order.totalAmount.toFixed(2)}`,
        type: 'order_update',
        data: { orderId: String(order._id), orderNumber: order.orderNumber, seatCode: order.seatCodeSnapshot },
      });
    }

    res.status(201).json({ success: true, data: { order, items: createdItems } });
  })
);

customerOrderRouter.get(
  '/my',
  requireActor('customer'),
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ customerId: req.auth!.sub }).sort({ createdAt: -1 }).limit(50);
    const orderIds = orders.map((o) => o._id);
    const items = await OrderItem.find({ orderId: { $in: orderIds } });
    const itemMap = new Map<string, typeof items>();
    for (const it of items) {
      const k = it.orderId.toString();
      itemMap.set(k, [...(itemMap.get(k) || []), it]);
    }
    res.json({
      success: true,
      data: orders.map((o) => ({ ...o.toObject(), items: itemMap.get(o._id.toString()) || [] })),
    });
  })
);

customerOrderRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id).populate('customerId', 'fullName mobileNumber email');
    if (!order) throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');

    if (req.auth!.actorType === 'customer' && order.customerId._id.toString() !== req.auth!.sub) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    if (req.auth!.actorType === 'partner' || req.auth!.actorType === 'staff') {
      assertTheatreAccess(req.auth!, order.theatreId.toString());
    }

    const items = await OrderItem.find({ orderId: order._id });
    res.json({ success: true, data: { order, items } });
  })
);

customerOrderRouter.get(
  '/:id/invoice',
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    if (req.auth!.actorType === 'customer' && order.customerId.toString() !== req.auth!.sub) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    const invoice = await ensureDigitalInvoice(order);
    const items = await OrderItem.find({ orderId: order._id });
    res.json({ success: true, data: { invoice, order, items } });
  })
);

customerOrderRouter.get(
  '/:id/invoice-pdf',
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    if (req.auth!.actorType === 'customer' && order.customerId.toString() !== req.auth!.sub) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    return streamInvoicePdf(order, res);
  })
);

customerOrderRouter.post(
  '/:id/feedback',
  requireActor('customer'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      rating: z.number().int().min(1).max(5),
      feedback: z.string().trim().max(500).optional(),
    });
    const body = schema.parse(req.body);
    const order = await Order.findById(req.params.id);
    if (!order) throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    if (order.customerId.toString() !== req.auth!.sub) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    if (order.status !== 'delivered' && order.status !== 'completed') {
      throw new AppError('You can rate after delivery is completed', 400, 'NOT_DELIVERED_YET');
    }
    order.deliveryRating = body.rating;
    order.deliveryFeedback = body.feedback;
    order.ratedAt = new Date();
    await order.save();
    res.json({ success: true, data: order });
  })
);

// --- PARTNER ORDER MANAGEMENT ---
partnerOrderRouter.use(authenticate, requireActor('partner', 'staff', 'admin'));

partnerOrderRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { theatreId, status, screenId, paymentMethod } = req.query;
    const filter: Record<string, unknown> = {};

    if (req.auth!.actorType !== 'admin') {
      const allowed = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
      if (theatreId) {
        assertTheatreAccess(req.auth!, String(theatreId));
        filter.theatreId = new mongoose.Types.ObjectId(String(theatreId));
      } else {
        filter.theatreId = { $in: allowed };
      }
    } else if (theatreId) {
      filter.theatreId = new mongoose.Types.ObjectId(String(theatreId));
    }

    if (status) filter.status = String(status);
    if (screenId) filter.screenId = new mongoose.Types.ObjectId(String(screenId));
    if (paymentMethod) filter.paymentMethod = String(paymentMethod);

    // Check partner phone visibility permission
    let canViewPhone = true;
    if (req.auth!.actorType === 'partner') {
      const p = await Partner.findById(req.auth!.sub).select('permissions');
      if (p && !p.permissions.canViewCustomerPhone) canViewPhone = false;
    }

    const sortDir = req.query.sort === 'asc' ? 1 : -1;
    const orders = await Order.find(filter)
      .populate('customerId', canViewPhone ? 'fullName mobileNumber email' : 'fullName')
      .sort({ createdAt: sortDir })
      .limit(200);

    const orderIds = orders.map((o) => o._id);
    const items = await OrderItem.find({ orderId: { $in: orderIds } });
    const itemMap = new Map<string, typeof items>();
    for (const it of items) {
      const k = it.orderId.toString();
      itemMap.set(k, [...(itemMap.get(k) || []), it]);
    }

    res.json({
      success: true,
      data: orders.map((o) => ({ ...o.toObject(), items: itemMap.get(o._id.toString()) || [] })),
    });
  })
);

partnerOrderRouter.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum([
        'received',
        'accepted',
        'preparing',
        'ready',
        'out_for_delivery',
        'delivered',
        'completed',
        'rejected',
        'cancelled',
      ]),
      etaMinutes: z.number().int().min(1).max(120).optional(),
      assignedDeliveryStaffId: z.string().optional(),
      note: z.string().optional(),
      codCollected: z.boolean().optional(),
      deliveryOtp: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const order = await Order.findById(req.params.id);
    if (!order) throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    assertTheatreAccess(req.auth!, order.theatreId.toString());

    if ((body.status === 'delivered' || body.status === 'completed') && order.deliveryOtp) {
      if (!body.deliveryOtp || body.deliveryOtp.trim() !== order.deliveryOtp) {
        throw new AppError('Invalid 4-digit delivery OTP. Ask the customer for their OTP.', 400, 'INVALID_DELIVERY_OTP');
      }
    }

    order.status = body.status;
    if (body.etaMinutes) order.etaMinutes = body.etaMinutes;
    if (body.assignedDeliveryStaffId) {
      order.assignedDeliveryStaffId = new mongoose.Types.ObjectId(body.assignedDeliveryStaffId);
    }
    if (body.status === 'rejected') order.rejectionReason = body.note;
    if (body.status === 'cancelled') order.cancellationReason = body.note;

    if (order.paymentMethod === 'cod' && (body.codCollected || body.status === 'delivered' || body.status === 'completed')) {
      order.codCollected = true;
      order.codCollectedAt = new Date();
      order.paymentStatus = 'paid';
      await recordOrderFinancials(order);
      await ensureDigitalInvoice(order);
    }

    order.statusHistory.push({
      status: body.status,
      timestamp: new Date(),
      note: body.note,
      updatedBy: new mongoose.Types.ObjectId(req.auth!.sub),
    });

    await order.save();
    emitOrderUpdate(order, 'order:status_updated');

    if (body.status === 'ready') {
      await sendRoleBasedStaffNotification({
        theatreId: order.theatreId,
        roles: ['delivery', 'manager'],
        title: `🛵 Order Ready — ${order.orderNumber}`,
        body: `Deliver to Seat ${order.seatCodeSnapshot} (${order.screenNameSnapshot})`,
        type: 'order_update',
        data: { orderId: String(order._id), orderNumber: order.orderNumber, seatCode: order.seatCodeSnapshot },
      });
    }

    await sendNotification({
      recipientType: 'customer',
      recipientId: order.customerId,
      title: `Order ${order.orderNumber}: ${body.status.replace(/_/g, ' ').toUpperCase()}`,
      body: `Seat ${order.seatCodeSnapshot} (${order.screenNameSnapshot}) - ${body.note || 'Your order status has been updated.'}`,
      type: 'order_update',
      data: { orderId: order._id, status: body.status },
    });

    res.json({ success: true, data: order });
  })
);
