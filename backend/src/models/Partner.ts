import mongoose, { Schema, Document } from 'mongoose';

export interface IPartnerPermissions {
  canManageTheatres: boolean;
  canManageScreens: boolean;
  canManageSeats: boolean;
  canViewQR: boolean;
  canGenerateQR: boolean;
  canDownloadQR: boolean;
  canPrintQR: boolean;
  canActivateQR: boolean;
  canSuspendQR: boolean;
  canRevokeQR: boolean;
  canRegenerateQR: boolean;
  canViewQRAnalytics: boolean;
  canViewCustomerPhone: boolean;
  canManageMenu: boolean;
  canManageOrders: boolean;
  canViewFinance: boolean;
}

export type QRGenerationPolicy = 'direct' | 'admin_approval' | 'restricted';

export interface IPartner extends Document {
  partnerCode: string;
  username: string;
  name: string;
  businessName?: string;
  email: string;
  phone: string;
  businessAddress?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  logoUrl?: string;
  partnerType: 'theatre_owner' | 'canteen_partner' | 'both';
  passwordHash: string;
  mustChangePassword: boolean;
  assignedTheatres: mongoose.Types.ObjectId[];
  qrGenerationPolicy: QRGenerationPolicy;
  permissions: IPartnerPermissions;
  status: 'active' | 'suspended' | 'inactive';
  lastLoginAt?: Date;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PartnerSchema = new Schema<IPartner>(
  {
    partnerCode: {
      type: String,
      unique: true,
      sparse: true,
      uppercase: true,
      trim: true,
    },
    username: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true },
    businessName: { type: String, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    businessAddress: { type: String },
    city: { type: String },
    state: { type: String },
    postalCode: { type: String },
    logoUrl: { type: String },
    partnerType: {
      type: String,
      enum: ['theatre_owner', 'canteen_partner', 'both'],
      default: 'both',
    },
    passwordHash: { type: String, required: true },
    mustChangePassword: { type: Boolean, default: false },
    assignedTheatres: [{ type: Schema.Types.ObjectId, ref: 'Theatre', index: true }],
    qrGenerationPolicy: {
      type: String,
      enum: ['direct', 'admin_approval', 'restricted'],
      default: 'direct',
    },
    permissions: {
      canManageTheatres: { type: Boolean, default: true },
      canManageScreens: { type: Boolean, default: true },
      canManageSeats: { type: Boolean, default: true },
      canViewQR: { type: Boolean, default: true },
      canGenerateQR: { type: Boolean, default: true },
      canDownloadQR: { type: Boolean, default: true },
      canPrintQR: { type: Boolean, default: true },
      canActivateQR: { type: Boolean, default: true },
      canSuspendQR: { type: Boolean, default: true },
      canRevokeQR: { type: Boolean, default: true },
      canRegenerateQR: { type: Boolean, default: true },
      canViewQRAnalytics: { type: Boolean, default: true },
      canViewCustomerPhone: { type: Boolean, default: true },
      canManageMenu: { type: Boolean, default: true },
      canManageOrders: { type: Boolean, default: true },
      canViewFinance: { type: Boolean, default: true },
    },
    status: { type: String, enum: ['active', 'suspended', 'inactive'], default: 'active', index: true },
    lastLoginAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'partners' }
);

export interface IPartnerStaff extends Document {
  staffCode?: string;
  partnerId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  staffRole: 'manager' | 'kitchen' | 'delivery' | 'cashier';
  permittedModules: string[];
  monthlySalary: number;
  lastSalaryPaidAt?: Date;
  lastSalaryAmount?: number;
  fcmTokens: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PartnerStaffSchema = new Schema<IPartnerStaff>(
  {
    staffCode: {
      type: String,
      unique: true,
      sparse: true,
      uppercase: true,
      trim: true,
    },
    partnerId: { type: Schema.Types.ObjectId, ref: 'Partner', required: true, index: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    passwordHash: { type: String, required: true },
    staffRole: { type: String, enum: ['manager', 'kitchen', 'delivery', 'cashier'], default: 'delivery' },
    permittedModules: { type: [String], default: ['orders'] },
    monthlySalary: { type: Number, default: 0, min: 0 },
    lastSalaryPaidAt: { type: Date },
    lastSalaryAmount: { type: Number, min: 0 },
    fcmTokens: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'partnerStaff' }
);

export const Partner = mongoose.model<IPartner>('Partner', PartnerSchema);
export const PartnerStaff = mongoose.model<IPartnerStaff>('PartnerStaff', PartnerStaffSchema);
