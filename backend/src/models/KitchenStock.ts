import mongoose, { Schema, Document } from 'mongoose';

export interface IKitchenStockLog {
  action: 'added' | 'taken';
  quantity: number;
  balanceAfter: number;
  note?: string;
  byName: string;
  at: Date;
}

export interface IKitchenStock extends Document {
  theatreId: mongoose.Types.ObjectId;
  itemName: string;
  unit: 'kg' | 'liters' | 'pcs' | 'packets' | 'boxes';
  currentStock: number;
  lowStockAlertLevel: number;
  lastUpdatedBy?: string;
  usageLogs: IKitchenStockLog[];
  createdAt: Date;
  updatedAt: Date;
}

const KitchenStockSchema = new Schema<IKitchenStock>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    itemName: { type: String, required: true, trim: true },
    unit: { type: String, enum: ['kg', 'liters', 'pcs', 'packets', 'boxes'], default: 'pcs' },
    currentStock: { type: Number, required: true, min: 0, default: 0 },
    lowStockAlertLevel: { type: Number, default: 10, min: 0 },
    lastUpdatedBy: { type: String },
    usageLogs: [
      {
        action: { type: String, enum: ['added', 'taken'], required: true },
        quantity: { type: Number, required: true, min: 0 },
        balanceAfter: { type: Number, required: true, min: 0 },
        note: { type: String },
        byName: { type: String, required: true },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true, collection: 'kitchenStocks' }
);

export const KitchenStock = mongoose.model<IKitchenStock>('KitchenStock', KitchenStockSchema);
