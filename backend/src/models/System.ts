import mongoose, { Schema, Document } from 'mongoose';

export interface INotification extends Document {
  recipientType: 'customer' | 'partner' | 'admin' | 'staff';
  recipientId: mongoose.Types.ObjectId;
  title: string;
  body: string;
  type: 'order_update' | 'invoice' | 'qr_alert' | 'withdrawal' | 'sos_alert' | 'system';
  data?: Record<string, unknown>;
  isRead: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    recipientType: { type: String, enum: ['customer', 'partner', 'admin', 'staff'], required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, required: true, index: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    type: { type: String, enum: ['order_update', 'invoice', 'qr_alert', 'withdrawal', 'sos_alert', 'system'], default: 'system' },
    data: { type: Schema.Types.Mixed },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'notifications' }
);

export interface IAuditLog extends Document {
  actorType: 'admin' | 'partner' | 'staff' | 'customer' | 'system';
  actorId?: mongoose.Types.ObjectId;
  action: string;
  entityType: string;
  entityId?: mongoose.Types.ObjectId;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorType: { type: String, enum: ['admin', 'partner', 'staff', 'customer', 'system'], required: true },
    actorId: { type: Schema.Types.ObjectId },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: Schema.Types.ObjectId, index: true },
    metadata: { type: Schema.Types.Mixed },
    ipAddress: { type: String },
  },
  { timestamps: true, collection: 'auditLogs' }
);

export interface ISystemSetting extends Document {
  key: string;
  value: unknown;
  description?: string;
  updatedBy?: mongoose.Types.ObjectId;
}

const SystemSettingSchema = new Schema<ISystemSetting>(
  {
    key: { type: String, required: true, unique: true },
    value: { type: Schema.Types.Mixed, required: true },
    description: { type: String },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'systemSettings' }
);

export interface ISosAlert extends Document {
  alertRef: string;
  customerId: mongoose.Types.ObjectId;
  customerName: string;
  customerPhone: string;
  theatreId?: mongoose.Types.ObjectId;
  theatreName?: string;
  screenName?: string;
  seatCode?: string;
  message?: string;
  status: 'active' | 'acknowledged' | 'resolved';
  acknowledgedBy?: mongoose.Types.ObjectId;
  acknowledgedAt?: Date;
  resolvedBy?: mongoose.Types.ObjectId;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const SosAlertSchema = new Schema<ISosAlert>(
  {
    alertRef: { type: String, required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    customerName: { type: String, required: true },
    customerPhone: { type: String, required: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', index: true },
    theatreName: { type: String },
    screenName: { type: String },
    seatCode: { type: String },
    message: { type: String },
    status: { type: String, enum: ['active', 'acknowledged', 'resolved'], default: 'active', index: true },
    acknowledgedBy: { type: Schema.Types.ObjectId },
    acknowledgedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId },
    resolvedAt: { type: Date },
  },
  { timestamps: true, collection: 'sosAlerts' }
);

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);
export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
export const SystemSetting = mongoose.model<ISystemSetting>('SystemSetting', SystemSettingSchema);
export const SosAlert = mongoose.model<ISosAlert>('SosAlert', SosAlertSchema);
