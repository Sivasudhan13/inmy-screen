import mongoose, { Schema, Document } from 'mongoose';

export interface ITheatre extends Document {
  theatreCode: string;
  name: string;
  ownerName: string;
  contactNumber: string;
  managerPhone?: string;
  email: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  logoUrl?: string;
  images: string[];
  operatingHours: {
    open: string;
    close: string;
  };
  codEnabled: boolean;
  defaultOrderingCutoffMinutes: number;
  operatingStatus: 'active' | 'inactive' | 'maintenance';
  isActive: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const TheatreSchema = new Schema<ITheatre>(
  {
    theatreCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    ownerName: { type: String, required: true, trim: true },
    contactNumber: { type: String, required: true, trim: true },
    managerPhone: { type: String, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    address: { type: String, required: true },
    city: { type: String, required: true, index: true },
    state: { type: String, required: true },
    postalCode: { type: String, required: true },
    logoUrl: { type: String },
    images: { type: [String], default: [] },
    operatingHours: {
      open: { type: String, default: '09:00' },
      close: { type: String, default: '23:59' },
    },
    codEnabled: { type: Boolean, default: true },
    defaultOrderingCutoffMinutes: { type: Number, default: 15 },
    operatingStatus: { type: String, enum: ['active', 'inactive', 'maintenance'], default: 'active', index: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'theatres' }
);

export interface ITheatreScreen extends Document {
  theatreId: mongoose.Types.ObjectId;
  name: string;
  screenNumber: number;
  capacity: number;
  rowsCount: number;
  columnsCount: number;
  aisleAfterColumns: number[];
  seatTypesConfig: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TheatreScreenSchema = new Schema<ITheatreScreen>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    name: { type: String, required: true, trim: true },
    screenNumber: { type: Number, required: true },
    capacity: { type: Number, default: 0 },
    rowsCount: { type: Number, default: 0 },
    columnsCount: { type: Number, default: 0 },
    aisleAfterColumns: { type: [Number], default: [] },
    seatTypesConfig: { type: [String], default: ['Regular', 'Premium', 'Recliner', 'VIP'] },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, collection: 'theatreScreens' }
);

TheatreScreenSchema.index({ theatreId: 1, name: 1 }, { unique: true });

export interface ITheatreSeat extends Document {
  theatreId: mongoose.Types.ObjectId;
  screenId: mongoose.Types.ObjectId;
  rowLabel: string;
  seatNumber: number;
  seatCode: string;
  gridRow: number;
  gridCol: number;
  seatType: string;
  isAisleGap: boolean;
  isAvailable: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TheatreSeatSchema = new Schema<ITheatreSeat>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    screenId: { type: Schema.Types.ObjectId, ref: 'TheatreScreen', required: true, index: true },
    rowLabel: { type: String, required: true, uppercase: true, trim: true },
    seatNumber: { type: Number, required: true },
    seatCode: { type: String, required: true, uppercase: true, trim: true },
    gridRow: { type: Number, required: true },
    gridCol: { type: Number, required: true },
    seatType: { type: String, default: 'Regular', trim: true },
    isAisleGap: { type: Boolean, default: false },
    isAvailable: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, collection: 'theatreSeats' }
);

TheatreSeatSchema.index({ screenId: 1, seatCode: 1 }, { unique: true });
TheatreSeatSchema.index({ screenId: 1, gridRow: 1, gridCol: 1 });

export const Theatre = mongoose.model<ITheatre>('Theatre', TheatreSchema);
export const TheatreScreen = mongoose.model<ITheatreScreen>('TheatreScreen', TheatreScreenSchema);
export const TheatreSeat = mongoose.model<ITheatreSeat>('TheatreSeat', TheatreSeatSchema);
