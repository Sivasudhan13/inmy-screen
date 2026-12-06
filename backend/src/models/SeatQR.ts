import mongoose, { Schema, Document } from 'mongoose';

export type QRStatus = 'generated' | 'active' | 'inactive' | 'suspended' | 'revoked';
export type QRApprovalStatus = 'approved' | 'pending_approval' | 'rejected';

export interface ISeatQRCode extends Document {
  theatreId: mongoose.Types.ObjectId;
  screenId: mongoose.Types.ObjectId;
  seatId: mongoose.Types.ObjectId;
  secureTokenHash: string;
  qrUrl: string;
  qrVersion: number;
  status: QRStatus;
  approvalStatus: QRApprovalStatus;
  generatedByType: 'admin' | 'partner';
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  generatedAt: Date;
  revokedAt?: Date;
  revokeReason?: string;
  generatedBy: mongoose.Types.ObjectId;
  revokedBy?: mongoose.Types.ObjectId;
  lastScannedAt?: Date;
  totalScans: number;
  createdAt: Date;
  updatedAt: Date;
}

const SeatQRCodeSchema = new Schema<ISeatQRCode>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    screenId: { type: Schema.Types.ObjectId, ref: 'TheatreScreen', required: true, index: true },
    seatId: { type: Schema.Types.ObjectId, ref: 'TheatreSeat', required: true, index: true },
    secureTokenHash: { type: String, required: true, unique: true },
    qrUrl: { type: String, required: true },
    qrVersion: { type: Number, required: true, default: 1 },
    status: {
      type: String,
      enum: ['generated', 'active', 'inactive', 'suspended', 'revoked'],
      default: 'active',
      index: true,
    },
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending_approval', 'rejected'],
      default: 'approved',
      index: true,
    },
    generatedByType: {
      type: String,
      enum: ['admin', 'partner'],
      default: 'admin',
    },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    generatedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date },
    revokeReason: { type: String },
    generatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    revokedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    lastScannedAt: { type: Date },
    totalScans: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'seatQRCodes' }
);

// Prevent duplicate non-revoked QR codes for the same seat
SeatQRCodeSchema.index(
  { seatId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['generated', 'active', 'inactive', 'suspended'] } },
  }
);
SeatQRCodeSchema.index({ seatId: 1, qrVersion: 1 }, { unique: true });

export interface IQRScanLog extends Document {
  qrId?: mongoose.Types.ObjectId;
  theatreId?: mongoose.Types.ObjectId;
  screenId?: mongoose.Types.ObjectId;
  seatId?: mongoose.Types.ObjectId;
  showSessionId?: mongoose.Types.ObjectId;
  customerId?: mongoose.Types.ObjectId;
  sessionTokenHash?: string;
  scanStatus: 'valid' | 'invalid_token' | 'revoked' | 'inactive_qr' | 'inactive_theatre' | 'inactive_screen' | 'inactive_seat' | 'no_active_show' | 'show_expired' | 'rate_limited';
  orderCreated: boolean;
  orderId?: mongoose.Types.ObjectId;
  ipAddress?: string;
  userAgent?: string;
  scannedAt: Date;
}

const QRScanLogSchema = new Schema<IQRScanLog>(
  {
    qrId: { type: Schema.Types.ObjectId, ref: 'SeatQRCode', index: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', index: true },
    screenId: { type: Schema.Types.ObjectId, ref: 'TheatreScreen', index: true },
    seatId: { type: Schema.Types.ObjectId, ref: 'TheatreSeat', index: true },
    showSessionId: { type: Schema.Types.ObjectId, ref: 'ShowSession' },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    sessionTokenHash: { type: String },
    scanStatus: {
      type: String,
      enum: [
        'valid',
        'invalid_token',
        'revoked',
        'inactive_qr',
        'inactive_theatre',
        'inactive_screen',
        'inactive_seat',
        'no_active_show',
        'show_expired',
        'rate_limited',
      ],
      required: true,
      index: true,
    },
    orderCreated: { type: Boolean, default: false },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    ipAddress: { type: String },
    userAgent: { type: String },
    scannedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true, collection: 'qrScanLogs' }
);

export const SeatQRCode = mongoose.model<ISeatQRCode>('SeatQRCode', SeatQRCodeSchema);
export const QRScanLog = mongoose.model<IQRScanLog>('QRScanLog', QRScanLogSchema);
