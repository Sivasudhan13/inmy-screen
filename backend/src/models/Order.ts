import mongoose, { Schema, Document } from 'mongoose';

export interface ICartItem {
  productId: mongoose.Types.ObjectId;
  variantId?: mongoose.Types.ObjectId;
  addonIds: mongoose.Types.ObjectId[];
  quantity: number;
  specialInstructions?: string;
}

export interface ICart extends Document {
  customerId: mongoose.Types.ObjectId;
  seatOrderingSessionId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  items: ICartItem[];
  updatedAt: Date;
}

const CartSchema = new Schema<ICart>(
  {
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    seatOrderingSessionId: { type: Schema.Types.ObjectId, ref: 'SeatOrderingSession', required: true, unique: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true },
    items: [
      {
        productId: { type: Schema.Types.ObjectId, ref: 'FoodProduct', required: true },
        variantId: { type: Schema.Types.ObjectId, ref: 'ProductVariant' },
        addonIds: [{ type: Schema.Types.ObjectId, ref: 'ProductAddon' }],
        quantity: { type: Number, required: true, min: 1 },
        specialInstructions: { type: String },
      },
    ],
  },
  { timestamps: true, collection: 'carts' }
);

export type OrderStatus =
  | 'placed'
  | 'received'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'refund_pending'
  | 'refunded';

export interface IOrder extends Document {
  orderNumber: string;
  customerId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  screenId: mongoose.Types.ObjectId;
  seatId: mongoose.Types.ObjectId;
  qrId: mongoose.Types.ObjectId;
  showSessionId: mongoose.Types.ObjectId;
  seatOrderingSessionId: mongoose.Types.ObjectId;
  seatCodeSnapshot: string;
  screenNameSnapshot: string;
  theatreNameSnapshot: string;
  movieTitleSnapshot: string;
  showTimeSnapshot: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  platformFee: number;
  transactionFee: number;
  infrastructureFee: number;
  applicationFee: number;
  applicationFeeGst: number;
  convenienceFee: number;
  convenienceFeeGst: number;
  gstAmount: number;
  totalAmount: number;
  paymentMethod: 'online' | 'cod';
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refund_pending' | 'refunded';
  codCollected: boolean;
  codCollectedBy?: mongoose.Types.ObjectId;
  codCollectedAt?: Date;
  status: OrderStatus;
  etaMinutes?: number;
  assignedDeliveryStaffId?: mongoose.Types.ObjectId;
  rejectionReason?: string;
  cancellationReason?: string;
  deliveryOtp?: string;
  deliveryRating?: number;
  deliveryFeedback?: string;
  ratedAt?: Date;
  idempotencyKey?: string;
  statusHistory: { status: OrderStatus; timestamp: Date; note?: string; updatedBy?: mongoose.Types.ObjectId }[];
  createdAt: Date;
  updatedAt: Date;
}

const OrderSchema = new Schema<IOrder>(
  {
    orderNumber: { type: String, required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    screenId: { type: Schema.Types.ObjectId, ref: 'TheatreScreen', required: true, index: true },
    seatId: { type: Schema.Types.ObjectId, ref: 'TheatreSeat', required: true, index: true },
    qrId: { type: Schema.Types.ObjectId, ref: 'SeatQRCode', required: true, index: true },
    showSessionId: { type: Schema.Types.ObjectId, ref: 'ShowSession', required: true, index: true },
    seatOrderingSessionId: { type: Schema.Types.ObjectId, ref: 'SeatOrderingSession', required: true },
    seatCodeSnapshot: { type: String, required: true },
    screenNameSnapshot: { type: String, required: true },
    theatreNameSnapshot: { type: String, required: true },
    movieTitleSnapshot: { type: String, required: true },
    showTimeSnapshot: { type: String, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    platformFee: { type: Number, default: 1, min: 0 },
    transactionFee: { type: Number, default: 0, min: 0 },
    infrastructureFee: { type: Number, default: 0, min: 0 },
    applicationFee: { type: Number, default: 0, min: 0 },
    applicationFeeGst: { type: Number, default: 0, min: 0 },
    convenienceFee: { type: Number, default: 0, min: 0 },
    convenienceFeeGst: { type: Number, default: 0, min: 0 },
    gstAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    paymentMethod: { type: String, enum: ['online', 'cod'], required: true, index: true },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'refund_pending', 'refunded'],
      default: 'pending',
      index: true,
    },
    codCollected: { type: Boolean, default: false },
    codCollectedBy: { type: Schema.Types.ObjectId, ref: 'PartnerStaff' },
    codCollectedAt: { type: Date },
    status: {
      type: String,
      enum: [
        'placed',
        'received',
        'accepted',
        'preparing',
        'ready',
        'out_for_delivery',
        'delivered',
        'completed',
        'rejected',
        'cancelled',
        'refund_pending',
        'refunded',
      ],
      default: 'placed',
      index: true,
    },
    etaMinutes: { type: Number },
    assignedDeliveryStaffId: { type: Schema.Types.ObjectId, ref: 'PartnerStaff' },
    rejectionReason: { type: String },
    cancellationReason: { type: String },
    deliveryOtp: { type: String },
    deliveryRating: { type: Number, min: 1, max: 5 },
    deliveryFeedback: { type: String, trim: true },
    ratedAt: { type: Date },
    idempotencyKey: { type: String, sparse: true, unique: true },
    statusHistory: [
      {
        status: { type: String, required: true },
        timestamp: { type: Date, default: Date.now },
        note: { type: String },
        updatedBy: { type: Schema.Types.ObjectId },
      },
    ],
  },
  { timestamps: true, collection: 'orders' }
);

export interface IOrderItem extends Document {
  orderId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  productName: string;
  variantName?: string;
  addons: { name: string; price: number }[];
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  specialInstructions?: string;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'FoodProduct', required: true },
    productName: { type: String, required: true },
    variantName: { type: String },
    addons: [{ name: String, price: Number }],
    unitPrice: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true },
    specialInstructions: { type: String },
  },
  { timestamps: true, collection: 'orderItems' }
);

export const Cart = mongoose.model<ICart>('Cart', CartSchema);
export const Order = mongoose.model<IOrder>('Order', OrderSchema);
export const OrderItem = mongoose.model<IOrderItem>('OrderItem', OrderItemSchema);
