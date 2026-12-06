import mongoose, { Schema, Document } from 'mongoose';

export interface IFoodCategory extends Document {
  theatreId: mongoose.Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  imageUrl?: string;
  sortOrder: number;
  isActive: boolean;
}

const FoodCategorySchema = new Schema<IFoodCategory>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String },
    imageUrl: { type: String },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'foodCategories' }
);
FoodCategorySchema.index({ theatreId: 1, slug: 1 }, { unique: true });

export interface IFoodProduct extends Document {
  theatreId: mongoose.Types.ObjectId;
  categoryId: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number;
  discountPercent: number;
  taxPercent: number;
  prepTimeMinutes: number;
  isVeg: boolean;
  isAvailable: boolean;
  isActive: boolean;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

const FoodProductSchema = new Schema<IFoodProduct>(
  {
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'FoodCategory', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String },
    imageUrl: { type: String },
    price: { type: Number, required: true, min: 0 },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    taxPercent: { type: Number, default: 5, min: 0, max: 50 },
    prepTimeMinutes: { type: Number, default: 10, min: 1 },
    isVeg: { type: Boolean, default: true },
    isAvailable: { type: Boolean, default: true, index: true },
    isActive: { type: Boolean, default: true },
    tags: { type: [String], default: [] },
  },
  { timestamps: true, collection: 'foodProducts' }
);

export interface IProductVariant extends Document {
  productId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  name: string;
  priceDelta: number;
  isDefault: boolean;
  isAvailable: boolean;
}

const ProductVariantSchema = new Schema<IProductVariant>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'FoodProduct', required: true, index: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true },
    name: { type: String, required: true, trim: true },
    priceDelta: { type: Number, default: 0 },
    isDefault: { type: Boolean, default: false },
    isAvailable: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'productVariants' }
);

export interface IProductAddon extends Document {
  productId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  name: string;
  price: number;
  isAvailable: boolean;
}

const ProductAddonSchema = new Schema<IProductAddon>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'FoodProduct', required: true, index: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true },
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    isAvailable: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'productAddons' }
);

export interface IInventory extends Document {
  productId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  stockQuantity: number;
  lowStockThreshold: number;
  trackInventory: boolean;
  lastRestockedAt?: Date;
}

const InventorySchema = new Schema<IInventory>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'FoodProduct', required: true, unique: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    stockQuantity: { type: Number, default: 100, min: 0 },
    lowStockThreshold: { type: Number, default: 10 },
    trackInventory: { type: Boolean, default: true },
    lastRestockedAt: { type: Date },
  },
  { timestamps: true, collection: 'inventory' }
);

export const FoodCategory = mongoose.model<IFoodCategory>('FoodCategory', FoodCategorySchema);
export const FoodProduct = mongoose.model<IFoodProduct>('FoodProduct', FoodProductSchema);
export const ProductVariant = mongoose.model<IProductVariant>('ProductVariant', ProductVariantSchema);
export const ProductAddon = mongoose.model<IProductAddon>('ProductAddon', ProductAddonSchema);
export const Inventory = mongoose.model<IInventory>('Inventory', InventorySchema);
