import mongoose, { Schema, Document } from 'mongoose';

export interface IShowSession extends Document {
  theatreId: mongoose.Types.ObjectId;
  screenId: mongoose.Types.ObjectId;
  movieTitle: string;
  language?: string;
  showTimeLabel: string;
  startTime: Date;
  endTime: Date;
  orderingCutoffTime: Date;
  isOrderingAllowed: boolean;
  status: 'scheduled' | 'active' | 'completed' | 'cancelled';
  createdAt: Date;
  updatedAt: Date;
}

const ShowSessionSchema = new Schema<IShowSession>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    screenId: { type: Schema.Types.ObjectId, ref: 'TheatreScreen', required: true, index: true },
    movieTitle: { type: String, required: true, trim: true },
    language: { type: String, default: 'English' },
    showTimeLabel: { type: String, required: true },
    startTime: { type: Date, required: true, index: true },
    endTime: { type: Date, required: true, index: true },
    orderingCutoffTime: { type: Date, required: true },
    isOrderingAllowed: { type: Boolean, default: true },
    status: { type: String, enum: ['scheduled', 'active', 'completed', 'cancelled'], default: 'active', index: true },
  },
  { timestamps: true, collection: 'showSessions' }
);

export interface ISeatOrderingSession extends Document {
  customerId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  screenId: mongoose.Types.ObjectId;
  seatId: mongoose.Types.ObjectId;
  showSessionId: mongoose.Types.ObjectId;
  qrId: mongoose.Types.ObjectId;
  status: 'active' | 'expired' | 'completed' | 'invalidated';
  createdAt: Date;
  expiresAt: Date;
  lastActivityAt: Date;
}

const SeatOrderingSessionSchema = new Schema<ISeatOrderingSession>(
  {
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true },
    screenId: { type: Schema.Types.ObjectId, ref: 'TheatreScreen', required: true },
    seatId: { type: Schema.Types.ObjectId, ref: 'TheatreSeat', required: true },
    showSessionId: { type: Schema.Types.ObjectId, ref: 'ShowSession', required: true, index: true },
    qrId: { type: Schema.Types.ObjectId, ref: 'SeatQRCode', required: true },
    status: { type: String, enum: ['active', 'expired', 'completed', 'invalidated'], default: 'active', index: true },
    expiresAt: { type: Date, required: true, index: true },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'seatOrderingSessions' }
);

export const ShowSession = mongoose.model<IShowSession>('ShowSession', ShowSessionSchema);
export const SeatOrderingSession = mongoose.model<ISeatOrderingSession>('SeatOrderingSession', SeatOrderingSessionSchema);
