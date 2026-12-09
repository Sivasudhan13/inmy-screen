import mongoose, { Schema, Document } from 'mongoose';

export interface ITheatreAdRateCard extends Document {
  theatreId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  contactPhone?: string;
  pricePerShow10s: number;
  showsPerDay: number;
  durationPrices?: {
    10?: number;
    15?: number;
    20?: number;
    30?: number;
    60?: number;
  };
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TheatreAdRateCardSchema = new Schema<ITheatreAdRateCard>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    contactPhone: { type: String, trim: true },
    pricePerShow10s: { type: Number, required: true, min: 1 },
    showsPerDay: { type: Number, default: 4, min: 1, max: 12 },
    durationPrices: {
      10: { type: Number, min: 1 },
      15: { type: Number, min: 1 },
      20: { type: Number, min: 1 },
      30: { type: Number, min: 1 },
      60: { type: Number, min: 1 },
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, collection: 'theatreAdRateCards' }
);

export const TheatreAdRateCard = mongoose.model<ITheatreAdRateCard>(
  'TheatreAdRateCard',
  TheatreAdRateCardSchema
);
