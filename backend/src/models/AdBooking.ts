import mongoose, { Schema, Document } from 'mongoose';
import { AdBookingPeriod, AdDurationSeconds, AdShowMode } from '../utils/adPricing';

export interface IAdBooking extends Document {
  bookingRef: string;
  theatreId: mongoose.Types.ObjectId;
  theatreNameSnapshot: string;
  rateCardId: mongoose.Types.ObjectId;
  rateCardTitleSnapshot: string;
  businessName: string;
  contactName: string;
  mobileNumber: string;
  email?: string;
  durationSeconds: AdDurationSeconds;
  bookingPeriod: AdBookingPeriod;
  showMode: AdShowMode;
  numberOfScreens: number;
  totalShows: number;
  perShowRate: number;
  baseAdPrice: number;
  transactionFee: number;
  platformFee: number;
  infrastructureFee: number;
  applicationFee: number;
  applicationFeeGst: number;
  convenienceFee: number;
  convenienceFeeGst: number;
  gstAmount: number;
  totalPayable: number;
  videoUrl: string;
  videoFileName: string;
  videoSizeBytes: number;
  notes?: string;
  paymentMethod: 'online' | 'cod';
  paymentStatus: 'pending' | 'paid' | 'failed';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  status: 'enquiry' | 'confirmed' | 'rejected' | 'cancelled';
  createdAt: Date;
  updatedAt: Date;
}

const AdBookingSchema = new Schema<IAdBooking>(
  {
    bookingRef: { type: String, required: true, unique: true, index: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    theatreNameSnapshot: { type: String, required: true },
    rateCardId: { type: Schema.Types.ObjectId, ref: 'TheatreAdRateCard', required: true },
    rateCardTitleSnapshot: { type: String, required: true },
    businessName: { type: String, required: true, trim: true },
    contactName: { type: String, required: true, trim: true },
    mobileNumber: { type: String, required: true, trim: true },
    email: { type: String, trim: true },
    durationSeconds: { type: Number, enum: [10, 15, 20, 30, 60], required: true },
    bookingPeriod: { type: String, enum: ['day', 'week', 'month'], required: true },
    showMode: { type: String, enum: ['all_shows', 'single_show'], required: true },
    numberOfScreens: { type: Number, required: true, min: 1 },
    totalShows: { type: Number, required: true, min: 1 },
    perShowRate: { type: Number, required: true, min: 0 },
    baseAdPrice: { type: Number, required: true, min: 0 },
    transactionFee: { type: Number, required: true, min: 0 },
    platformFee: { type: Number, required: true, min: 0 },
    infrastructureFee: { type: Number, required: true, min: 0 },
    applicationFee: { type: Number, required: true, min: 0 },
    applicationFeeGst: { type: Number, required: true, min: 0 },
    convenienceFee: { type: Number, required: true, min: 0 },
    convenienceFeeGst: { type: Number, required: true, min: 0 },
    gstAmount: { type: Number, required: true, min: 0 },
    totalPayable: { type: Number, required: true, min: 0 },
    videoUrl: { type: String, required: true },
    videoFileName: { type: String, required: true },
    videoSizeBytes: { type: Number, required: true, min: 1 },
    notes: { type: String, trim: true },
    paymentMethod: { type: String, enum: ['online', 'cod'], default: 'online' },
    paymentStatus: { type: String, enum: ['pending', 'paid', 'failed'], default: 'pending' },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    status: { type: String, enum: ['enquiry', 'confirmed', 'rejected', 'cancelled'], default: 'enquiry' },
  },
  { timestamps: true, collection: 'adBookings' }
);

export const AdBooking = mongoose.model<IAdBooking>('AdBooking', AdBookingSchema);
