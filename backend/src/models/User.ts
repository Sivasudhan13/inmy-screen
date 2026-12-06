import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
  email: string;
  passwordHash?: string;
  fullName: string;
  mobileNumber?: string;
  isMobileVerified: boolean;
  otpCodeHash?: string;
  otpExpiresAt?: Date;
  googleId?: string;
  avatarUrl?: string;
  role: 'customer' | 'admin' | 'super_admin';
  roleId?: mongoose.Types.ObjectId;
  fcmTokens: string[];
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String },
    fullName: { type: String, required: true, trim: true },
    mobileNumber: { type: String, trim: true, index: true },
    isMobileVerified: { type: Boolean, default: false },
    otpCodeHash: { type: String },
    otpExpiresAt: { type: Date },
    googleId: { type: String, sparse: true, unique: true },
    avatarUrl: { type: String },
    role: { type: String, enum: ['customer', 'admin', 'super_admin'], default: 'customer', index: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role' },
    fcmTokens: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true, collection: 'users' }
);

export const User = mongoose.model<IUser>('User', UserSchema);
