import mongoose, { Schema, Document } from 'mongoose';

export interface INotification extends Document {
  recipientType: 'customer' | 'partner' | 'admin';
  recipientId: mongoose.Types.ObjectId;
  title: string;
  body: string;
  type: 'order_update' | 'invoice' | 'qr_alert' | 'withdrawal' | 'system';
  data?: Record<string, unknown>;
  isRead: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    recipientType: { type: String, enum: ['customer', 'partner', 'admin'], required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, required: true, index: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    type: { type: String, enum: ['order_update', 'invoice', 'qr_alert', 'withdrawal', 'system'], default: 'system' },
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

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);
export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
export const SystemSetting = mongoose.model<ISystemSetting>('SystemSetting', SystemSettingSchema);
