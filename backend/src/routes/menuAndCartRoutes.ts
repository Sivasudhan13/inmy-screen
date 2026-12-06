import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  FoodCategory,
  FoodProduct,
  ProductVariant,
  ProductAddon,
  Inventory,
  Cart,
  SeatOrderingSession,
} from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import { authenticate, requireActor, requirePartnerPermission, assertTheatreAccess } from '../middleware/auth';

import { env } from '../config/env';
import { uploadProductImageFile } from '../services/storageService';

export const menuRouter = Router();
export const cartRouter = Router();
export const partnerMenuRouter = Router();

// --- PUBLIC / CUSTOMER MENU ---
menuRouter.get(
  '/theatre/:theatreId',
  asyncHandler(async (req, res) => {
    const { theatreId } = req.params;
    const { search, categoryId } = req.query;

    const [categories, products] = await Promise.all([
      FoodCategory.find({ theatreId, isActive: true }).sort({ sortOrder: 1, name: 1 }),
      FoodProduct.find({
        theatreId,
        isActive: true,
        ...(categoryId ? { categoryId } : {}),
        ...(search ? { name: { $regex: String(search), $options: 'i' } } : {}),
      }).sort({ name: 1 }),
    ]);

    const productIds = products.map((p) => p._id);
    const [variants, addons, inventories] = await Promise.all([
      ProductVariant.find({ productId: { $in: productIds } }),
      ProductAddon.find({ productId: { $in: productIds } }),
      Inventory.find({ productId: { $in: productIds } }),
    ]);

    const vMap = new Map<string, typeof variants>();
    for (const v of variants) {
      const k = v.productId.toString();
      vMap.set(k, [...(vMap.get(k) || []), v]);
    }
    const aMap = new Map<string, typeof addons>();
    for (const a of addons) {
      const k = a.productId.toString();
      aMap.set(k, [...(aMap.get(k) || []), a]);
    }
    const iMap = new Map(inventories.map((i) => [i.productId.toString(), i]));

    const enrichedProducts = products.map((p) => {
      const inv = iMap.get(p._id.toString());
      const inStock = !inv || !inv.trackInventory || inv.stockQuantity > 0;
      return {
        ...p.toObject(),
        variants: vMap.get(p._id.toString()) || [],
        addons: aMap.get(p._id.toString()) || [],
        stockQuantity: inv?.stockQuantity ?? 100,
        inStock: p.isAvailable && inStock,
      };
    });

    res.json({ success: true, data: { categories, products: enrichedProducts } });
  })
);

menuRouter.get(
  '/product/:id',
  asyncHandler(async (req, res) => {
    const product = await FoodProduct.findById(req.params.id);
    if (!product || !product.isActive) {
      throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
    }
    const [variants, addons, inv] = await Promise.all([
      ProductVariant.find({ productId: product._id }),
      ProductAddon.find({ productId: product._id }),
      Inventory.findOne({ productId: product._id }),
    ]);
    const inStock = !inv || !inv.trackInventory || inv.stockQuantity > 0;
    res.json({
      success: true,
      data: {
        ...product.toObject(),
        variants,
        addons,
        stockQuantity: inv?.stockQuantity ?? 100,
        inStock: product.isAvailable && inStock,
      },
    });
  })
);

menuRouter.post(
  '/validate-cart',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      items: z.array(
        z.object({
          productId: z.string(),
          variantId: z.string().optional(),
          addonIds: z.array(z.string()).default([]),
          quantity: z.number().int().min(1).max(50),
        })
      ),
    });
    const body = schema.parse(req.body);

    let subtotal = 0;
    let discountAmount = 0;
    let taxAmount = 0;
    const validatedItems = [];

    for (const reqItem of body.items) {
      const product = await FoodProduct.findOne({
        _id: reqItem.productId,
        theatreId: body.theatreId,
        isActive: true,
        isAvailable: true,
      });
      if (!product) {
        throw new AppError(`Product ${reqItem.productId} is unavailable`, 400, 'PRODUCT_UNAVAILABLE');
      }
      const inv = await Inventory.findOne({ productId: product._id });
      if (inv && inv.trackInventory && inv.stockQuantity < reqItem.quantity) {
        throw new AppError(`Insufficient stock for ${product.name}`, 400, 'OUT_OF_STOCK');
      }
      let unitPrice = product.price;
      let variantName: string | undefined;
      if (reqItem.variantId) {
        const v = await ProductVariant.findOne({ _id: reqItem.variantId, productId: product._id });
        if (v) {
          unitPrice += v.priceDelta;
          variantName = v.name;
        }
      }
      const addonsList = [];
      if (reqItem.addonIds.length > 0) {
        const addons = await ProductAddon.find({ _id: { $in: reqItem.addonIds }, productId: product._id });
        for (const a of addons) {
          addonsList.push({ _id: a._id, name: a.name, price: a.price });
          unitPrice += a.price;
        }
      }
      const lineGross = unitPrice * reqItem.quantity;
      const lineDiscount = Number(((lineGross * (product.discountPercent || 0)) / 100).toFixed(2));
      const lineNet = lineGross - lineDiscount;
      const lineTax = Number(((lineNet * (product.taxPercent || 0)) / 100).toFixed(2));
      subtotal += lineGross;
      discountAmount += lineDiscount;
      taxAmount += lineTax;
      validatedItems.push({
        productId: product._id,
        productName: product.name,
        variantName,
        addons: addonsList,
        unitPrice,
        quantity: reqItem.quantity,
        lineTotal: Number((lineNet + lineTax).toFixed(2)),
      });
    }

    const platformFee = body.items.length > 0 ? env.platformFeeInr : 0;
    const totalAmount = Number((subtotal - discountAmount + taxAmount + platformFee).toFixed(2));
    res.json({
      success: true,
      data: {
        items: validatedItems,
        subtotal: Number(subtotal.toFixed(2)),
        discountAmount: Number(discountAmount.toFixed(2)),
        taxAmount: Number(taxAmount.toFixed(2)),
        platformFee,
        totalAmount,
      },
    });
  })
);

// --- CUSTOMER CART ---
cartRouter.use(authenticate, requireActor('customer'));

cartRouter.get(
  '/:sessionId',
  asyncHandler(async (req, res) => {
    const cart = await Cart.findOne({
      seatOrderingSessionId: req.params.sessionId,
      customerId: req.auth!.sub,
    });
    res.json({ success: true, data: cart || { seatOrderingSessionId: req.params.sessionId, items: [] } });
  })
);

cartRouter.put(
  '/:sessionId',
  asyncHandler(async (req, res) => {
    const session = await SeatOrderingSession.findById(req.params.sessionId);
    if (!session || session.customerId.toString() !== req.auth!.sub) {
      throw new AppError('Invalid seat ordering session', 404, 'SESSION_NOT_FOUND');
    }
    if (session.status !== 'active' || session.expiresAt < new Date()) {
      throw new AppError('Seat ordering session expired', 410, 'SESSION_EXPIRED');
    }

    const schema = z.object({
      items: z.array(
        z.object({
          productId: z.string(),
          variantId: z.string().optional(),
          addonIds: z.array(z.string()).default([]),
          quantity: z.number().int().min(1).max(50),
          specialInstructions: z.string().optional(),
        })
      ),
    });
    const { items } = schema.parse(req.body);

    const cart = await Cart.findOneAndUpdate(
      { seatOrderingSessionId: session._id },
      {
        $set: {
          customerId: new mongoose.Types.ObjectId(req.auth!.sub),
          theatreId: session.theatreId,
          items,
        },
      },
      { upsert: true, new: true }
    );

    res.json({ success: true, data: cart });
  })
);

cartRouter.delete(
  '/:sessionId',
  asyncHandler(async (req, res) => {
    await Cart.findOneAndDelete({
      seatOrderingSessionId: req.params.sessionId,
      customerId: req.auth!.sub,
    });
    res.json({ success: true, message: 'Cart cleared' });
  })
);

// --- PARTNER / ADMIN MENU & INVENTORY MANAGEMENT ---
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WEBP, or GIF images are allowed'));
    }
  },
});

partnerMenuRouter.use(authenticate, requireActor('partner', 'admin'), requirePartnerPermission('canManageMenu'));

partnerMenuRouter.post(
  '/upload-image',
  upload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('No image file uploaded', 400, 'FILE_REQUIRED');
    }
    const result = await uploadProductImageFile(req.file);
    res.status(201).json({ success: true, data: result });
  })
);

partnerMenuRouter.post(
  '/categories',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      name: z.string().min(1),
      description: z.string().optional(),
      imageUrl: z.string().optional(),
      sortOrder: z.number().int().optional(),
    });
    const body = schema.parse(req.body);
    assertTheatreAccess(req.auth!, body.theatreId);

    const trimmedName = body.name.trim();
    const existingByName = await FoodCategory.findOne({
      theatreId: body.theatreId,
      name: { $regex: new RegExp(`^${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });
    if (existingByName) {
      if (!existingByName.isActive) {
        existingByName.isActive = true;
        await existingByName.save();
        return res.status(201).json({ success: true, data: existingByName });
      }
      throw new AppError(`Category "${trimmedName}" already exists`, 409, 'CATEGORY_EXISTS');
    }

    const baseSlug =
      trimmedName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'category';
    const slugConflict = await FoodCategory.exists({ theatreId: body.theatreId, slug: baseSlug });
    const slug = slugConflict ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const category = await FoodCategory.create({ ...body, name: trimmedName, slug, isActive: true });
    res.status(201).json({ success: true, data: category });
  })
);

partnerMenuRouter.get(
  '/categories/:theatreId',
  asyncHandler(async (req, res) => {
    assertTheatreAccess(req.auth!, String(req.params.theatreId));
    const categories = await FoodCategory.find({ theatreId: req.params.theatreId }).sort({ sortOrder: 1 });
    res.json({ success: true, data: categories });
  })
);

partnerMenuRouter.post(
  '/products',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      theatreId: z.string(),
      categoryId: z.string(),
      name: z.string().min(1),
      description: z.string().optional(),
      imageUrl: z.string().optional(),
      price: z.number().min(0),
      discountPercent: z.number().min(0).max(100).optional(),
      taxPercent: z.number().min(0).max(50).optional(),
      prepTimeMinutes: z.number().int().min(1).optional(),
      isVeg: z.boolean().optional(),
      isAvailable: z.boolean().optional(),
      stockQuantity: z.number().int().min(0).optional(),
      variants: z
        .array(z.object({ name: z.string(), priceDelta: z.number(), isDefault: z.boolean().optional() }))
        .optional(),
      addons: z.array(z.object({ name: z.string(), price: z.number().min(0) })).optional(),
    });
    const body = schema.parse(req.body);
    assertTheatreAccess(req.auth!, body.theatreId);

    const product = await FoodProduct.create({
      theatreId: body.theatreId,
      categoryId: body.categoryId,
      name: body.name,
      description: body.description,
      imageUrl: body.imageUrl,
      price: body.price,
      discountPercent: body.discountPercent ?? 0,
      taxPercent: body.taxPercent ?? 5,
      prepTimeMinutes: body.prepTimeMinutes ?? 10,
      isVeg: body.isVeg ?? true,
      isAvailable: body.isAvailable ?? true,
    });

    await Inventory.create({
      productId: product._id,
      theatreId: body.theatreId,
      stockQuantity: body.stockQuantity ?? 100,
      trackInventory: true,
    });

    if (body.variants?.length) {
      await ProductVariant.insertMany(
        body.variants.map((v) => ({ ...v, productId: product._id, theatreId: body.theatreId }))
      );
    }
    if (body.addons?.length) {
      await ProductAddon.insertMany(
        body.addons.map((a) => ({ ...a, productId: product._id, theatreId: body.theatreId }))
      );
    }

    res.status(201).json({ success: true, data: product });
  })
);

partnerMenuRouter.put(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const product = await FoodProduct.findById(req.params.id);
    if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
    assertTheatreAccess(req.auth!, product.theatreId.toString());

    const { stockQuantity, ...productUpdates } = req.body;
    const updated = await FoodProduct.findByIdAndUpdate(product._id, { $set: productUpdates }, { new: true });

    if (typeof stockQuantity === 'number') {
      await Inventory.findOneAndUpdate(
        { productId: product._id },
        { $set: { stockQuantity, lastRestockedAt: new Date() } },
        { upsert: true }
      );
    }

    res.json({ success: true, data: updated });
  })
);

partnerMenuRouter.delete(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const product = await FoodProduct.findById(req.params.id);
    if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
    assertTheatreAccess(req.auth!, product.theatreId.toString());

    product.isActive = false;
    product.isAvailable = false;
    await product.save();
    res.json({ success: true, message: 'Product deactivated' });
  })
);
