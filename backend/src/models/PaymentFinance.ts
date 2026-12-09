import mongoose, { Schema, Document } from 'mongoose';

export interface IPayment extends Document {
  orderId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  gateway: 'razorpay' | 'cod';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  amount: number;
  currency: string;
  method?: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  webhookEventId?: string;
  rawResponse?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSchema = new Schema<IPayment>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    gateway: { type: String, enum: ['razorpay', 'cod'], required: true },
    razorpayOrderId: { type: String, sparse: true, unique: true },
    razorpayPaymentId: { type: String, sparse: true, unique: true },
    razorpaySignature: { type: String },
    amount: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    method: { type: String },
    status: {
      type: String,
      enum: ['created', 'authorized', 'captured', 'failed', 'refunded'],
      default: 'created',
      index: true,
    },
    webhookEventId: { type: String, sparse: true, unique: true },
    rawResponse: { type: Schema.Types.Mixed },
  },
  { timestamps: true, collection: 'payments' }
);

export interface IRefund extends Document {
  orderId: mongoose.Types.ObjectId;
  paymentId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  amount: number;
  reason: string;
  gatewayRefundId?: string;
  status: 'pending' | 'processed' | 'failed';
  initiatedBy: mongoose.Types.ObjectId;
  processedAt?: Date;
}

const RefundSchema = new Schema<IRefund>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment', required: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true },
    amount: { type: Number, required: true },
    reason: { type: String, required: true },
    gatewayRefundId: { type: String },
    status: { type: String, enum: ['pending', 'processed', 'failed'], default: 'pending' },
    initiatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    processedAt: { type: Date },
  },
  { timestamps: true, collection: 'refunds' }
);

export interface IInvoice extends Document {
  invoiceNumber: string;
  orderId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  platformFee: number;
  transactionFee?: number;
  infrastructureFee?: number;
  applicationFee?: number;
  convenienceFee?: number;
  gstAmount?: number;
  totalAmount: number;
  issuedAt: Date;
  pdfUrl?: string;
}

const InvoiceSchema = new Schema<IInvoice>(
  {
    invoiceNumber: { type: String, required: true, unique: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true },
    subtotal: { type: Number, required: true },
    discountAmount: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    platformFee: { type: Number, default: 1 },
    transactionFee: { type: Number, default: 0 },
    infrastructureFee: { type: Number, default: 0 },
    applicationFee: { type: Number, default: 0 },
    convenienceFee: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true },
    issuedAt: { type: Date, default: Date.now },
    pdfUrl: { type: String },
  },
  { timestamps: true, collection: 'invoices' }
);

export interface IPlatformFee extends Document {
  orderId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  amount: number;
  status: 'recorded' | 'reversed';
  recordedAt: Date;
}

const PlatformFeeSchema = new Schema<IPlatformFee>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    amount: { type: Number, required: true, default: 1 },
    status: { type: String, enum: ['recorded', 'reversed'], default: 'recorded' },
    recordedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'platformFees' }
);

export interface IFinancialTransaction extends Document {
  transactionRef: string;
  theatreId: mongoose.Types.ObjectId;
  orderId?: mongoose.Types.ObjectId;
  type: 'order_credit' | 'platform_fee_debit' | 'cod_settlement_debit' | 'refund_debit' | 'withdrawal_debit' | 'settlement_credit';
  amount: number;
  direction: 'credit' | 'debit';
  balanceAfter: number;
  description: string;
  isImmutable: boolean;
  createdAt: Date;
}

const FinancialTransactionSchema = new Schema<IFinancialTransaction>(
  {
    transactionRef: { type: String, required: true, unique: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
    type: {
      type: String,
      enum: [
        'order_credit',
        'platform_fee_debit',
        'cod_settlement_debit',
        'refund_debit',
        'withdrawal_debit',
        'settlement_credit',
      ],
      required: true,
    },
    amount: { type: Number, required: true, min: 0 },
    direction: { type: String, enum: ['credit', 'debit'], required: true },
    balanceAfter: { type: Number, required: true },
    description: { type: String, required: true },
    isImmutable: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'financialTransactions' }
);

export interface IPartnerWallet extends Document {
  theatreId: mongoose.Types.ObjectId;
  partnerId?: mongoose.Types.ObjectId;
  grossSales: number;
  onlineSales: number;
  codCollections: number;
  totalPlatformFees: number;
  totalRefunds: number;
  availableBalance: number;
  pendingSettlement: number;
  totalSettled: number;
  totalWithdrawn: number;
}

const PartnerWalletSchema = new Schema<IPartnerWallet>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, unique: true },
    partnerId: { type: Schema.Types.ObjectId, ref: 'Partner' },
    grossSales: { type: Number, default: 0 },
    onlineSales: { type: Number, default: 0 },
    codCollections: { type: Number, default: 0 },
    totalPlatformFees: { type: Number, default: 0 },
    totalRefunds: { type: Number, default: 0 },
    availableBalance: { type: Number, default: 0 },
    pendingSettlement: { type: Number, default: 0 },
    totalSettled: { type: Number, default: 0 },
    totalWithdrawn: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'partnerWallets' }
);

export interface IBankAccount extends Document {
  theatreId: mongoose.Types.ObjectId;
  partnerId: mongoose.Types.ObjectId;
  accountHolderName: string;
  accountNumberLast4: string;
  accountNumberEncrypted: string;
  ifscCode: string;
  bankName: string;
  upiId?: string;
  isDefault: boolean;
  isVerified: boolean;
}

const BankAccountSchema = new Schema<IBankAccount>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    partnerId: { type: Schema.Types.ObjectId, ref: 'Partner', required: true },
    accountHolderName: { type: String, required: true },
    accountNumberLast4: { type: String, required: true },
    accountNumberEncrypted: { type: String, required: true },
    ifscCode: { type: String, required: true, uppercase: true },
    bankName: { type: String, required: true },
    upiId: { type: String },
    isDefault: { type: Boolean, default: true },
    isVerified: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'bankAccounts' }
);

export interface ISettlement extends Document {
  settlementRef: string;
  theatreId: mongoose.Types.ObjectId;
  amount: number;
  periodStart: Date;
  periodEnd: Date;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  processedBy?: mongoose.Types.ObjectId;
  processedAt?: Date;
  utrNumber?: string;
}

const SettlementSchema = new Schema<ISettlement>(
  {
    settlementRef: { type: String, required: true, unique: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    status: { type: String, enum: ['pending', 'processing', 'completed', 'failed'], default: 'pending' },
    processedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    processedAt: { type: Date },
    utrNumber: { type: String },
  },
  { timestamps: true, collection: 'settlements' }
);

export interface IWithdrawalRequest extends Document {
  requestRef: string;
  theatreId: mongoose.Types.ObjectId;
  partnerId: mongoose.Types.ObjectId;
  bankAccountId: mongoose.Types.ObjectId;
  amount: number;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  adminNote?: string;
  utrNumber?: string;
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
}

const WithdrawalRequestSchema = new Schema<IWithdrawalRequest>(
  {
    requestRef: { type: String, required: true, unique: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    partnerId: { type: Schema.Types.ObjectId, ref: 'Partner', required: true },
    bankAccountId: { type: Schema.Types.ObjectId, ref: 'BankAccount', required: true },
    amount: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'paid'], default: 'pending', index: true },
    adminNote: { type: String },
    utrNumber: { type: String },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
  },
  { timestamps: true, collection: 'withdrawalRequests' }
);

export const Payment = mongoose.model<IPayment>('Payment', PaymentSchema);
export const Refund = mongoose.model<IRefund>('Refund', RefundSchema);
export const Invoice = mongoose.model<IInvoice>('Invoice', InvoiceSchema);
export const PlatformFee = mongoose.model<IPlatformFee>('PlatformFee', PlatformFeeSchema);
export const FinancialTransaction = mongoose.model<IFinancialTransaction>('FinancialTransaction', FinancialTransactionSchema);
export const PartnerWallet = mongoose.model<IPartnerWallet>('PartnerWallet', PartnerWalletSchema);
export const BankAccount = mongoose.model<IBankAccount>('BankAccount', BankAccountSchema);
export const Settlement = mongoose.model<ISettlement>('Settlement', SettlementSchema);
export const WithdrawalRequest = mongoose.model<IWithdrawalRequest>('WithdrawalRequest', WithdrawalRequestSchema);
