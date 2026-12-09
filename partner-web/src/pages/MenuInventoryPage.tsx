import React, { useEffect, useMemo, useState } from 'react';
import { api, resolveMediaUrl } from '../lib/api';
import { UtensilsCrossed, Plus, Upload, Pencil, Trash2, Image as ImageIcon } from 'lucide-react';
import { calculateDynamicFees } from '../utils/feePricing';

/** Live fee breakdown shown inside the Add/Edit Product modal. */
function FeePreview({ price }: { price: number }) {
  const fees = useMemo(() => calculateDynamicFees(Math.max(0, price || 0)), [price]);

  if (!price || price <= 0) return null;

  return (
    <div className="bg-[#0B0C0E] border border-white/10 rounded-xl p-3.5 space-y-1.5 text-xs">
      <div className="text-[#8B909A] font-bold uppercase tracking-wide mb-2">Customer Fee Breakdown (auto-calculated)</div>
      <div className="flex justify-between text-[#8B909A]">
        <span>Food Price</span>
        <span className="text-[#F7F3EB] font-semibold">₹{fees.basePrice.toFixed(2)}</span>
      </div>
      <div className="flex justify-between text-[#8B909A]">
        <span>Transaction Fee (7%)</span>
        <span>₹{fees.transactionFee.toFixed(2)}</span>
      </div>
      <div className="flex justify-between text-[#8B909A]">
        <span>Platform Fee (1%)</span>
        <span>₹{fees.platformFee.toFixed(2)}</span>
      </div>
      <div className="flex justify-between text-[#8B909A]">
        <span>Infrastructure Fee</span>
        <span>₹{fees.infrastructureFee.toFixed(2)}</span>
      </div>
      <div className="flex justify-between text-[#8B909A]">
        <span>Application Fee + GST (1% + 18%)</span>
        <span>₹{fees.applicationFeeWithGst.toFixed(2)}</span>
      </div>
      <div className="flex justify-between text-[#8B909A]">
        <span>Total GST (18%)</span>
        <span>₹{fees.gstAmount.toFixed(2)}</span>
      </div>
      <div className="flex justify-between font-bold text-sm border-t border-white/10 pt-2 mt-1">
        <span>Customer Pays</span>
        <span className="text-emerald-400">₹{fees.totalAmount.toFixed(2)}</span>
      </div>
    </div>
  );
}

interface Product {
  _id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  categoryId: string;
  price: number;
  discountPercent: number;
  prepTimeMinutes: number;
  isVeg: boolean;
  isAvailable: boolean;
  stockQuantity: number;
}

export function MenuInventoryPage() {
  const [theatres, setTheatres] = useState<{ _id: string; name: string }[]>([]);
  const [theatreId, setTheatreId] = useState('');
  const [categories, setCategories] = useState<{ _id: string; name: string }[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const [newCategoryName, setNewCategoryName] = useState('');
  const [form, setForm] = useState({
    name: '',
    description: '',
    imageUrl: '',
    categoryId: '',
    price: 150,
    discountPercent: 0,
    prepTimeMinutes: 10,
    stockQuantity: 100,
    isVeg: true,
  });

  const loadMenu = async (tid: string) => {
    if (!tid) return;
    const res = await api.get(`/menu/theatre/${tid}`);
    setCategories(res.data.data.categories);
    setProducts(res.data.data.products);
    if (res.data.data.categories[0] && !form.categoryId) {
      setForm((f) => ({ ...f, categoryId: res.data.data.categories[0]._id }));
    }
  };

  useEffect(() => {
    api.get('/partner/theatres').then((res) => {
      const list = res.data.data.theatres;
      setTheatres(list);
      if (list[0]) {
        setTheatreId(list[0]._id);
      }
    });
  }, []);

  useEffect(() => {
    if (theatreId) loadMenu(theatreId);
  }, [theatreId]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrMsg('');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/partner/menu/upload-image', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setForm((f) => ({ ...f, imageUrl: res.data.data.imageUrl }));
    } catch {
      setErrMsg('Image upload failed. Please use JPG, PNG, or WEBP under 5MB.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateCategory = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newCategoryName.trim() || !theatreId) {
      setErrMsg('Please enter a category name and select a theatre.');
      return;
    }
    setErrMsg('');
    setMsg('');
    try {
      const res = await api.post('/partner/menu/categories', {
        theatreId,
        name: newCategoryName.trim(),
      });
      setNewCategoryName('');
      await loadMenu(theatreId);
      setForm((f) => ({ ...f, categoryId: res.data.data._id }));
      setMsg(`Category "${res.data.data.name}" created!`);
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setErrMsg(m || 'Failed to create category');
    }
  };

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      name: '',
      description: '',
      imageUrl: '',
      categoryId: categories[0]?._id || '',
      price: 150,
      discountPercent: 0,
      prepTimeMinutes: 10,
      stockQuantity: 100,
      isVeg: true,
    });
    setShowModal(true);
  };

  const openEditModal = (p: Product) => {
    setEditingId(p._id);
    setForm({
      name: p.name,
      description: p.description || '',
      imageUrl: p.imageUrl || '',
      categoryId: p.categoryId,
      price: p.price,
      discountPercent: p.discountPercent || 0,
      prepTimeMinutes: p.prepTimeMinutes || 10,
      stockQuantity: p.stockQuantity ?? 100,
      isVeg: p.isVeg ?? true,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    setMsg('');
    try {
      if (editingId) {
        await api.put(`/partner/menu/products/${editingId}`, form);
        setMsg(`Product "${form.name}" updated!`);
      } else {
        await api.post('/partner/menu/products', { ...form, theatreId });
        setMsg(`Product "${form.name}" created and live on Customer Menu!`);
      }
      setShowModal(false);
      await loadMenu(theatreId);
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setErrMsg(m || 'Failed to save product');
    }
  };

  const toggleAvailable = async (p: Product) => {
    await api.put(`/partner/menu/products/${p._id}`, { isAvailable: !p.isAvailable });
    loadMenu(theatreId);
  };

  const handleDelete = async (p: Product) => {
    await api.delete(`/partner/menu/products/${p._id}`);
    setMsg(`Product "${p.name}" removed.`);
    loadMenu(theatreId);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <UtensilsCrossed className="w-6 h-6 text-[#C81E2B]" /> IN MY SCREEN Partner — Products & Inventory
          </h2>
          <p className="text-sm text-[#8B909A]">
            Add food products with images, pricing, discounts, prep times, and stock. Changes appear immediately on the Customer Website.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {theatres.length > 1 && (
            <select value={theatreId} onChange={(e) => setTheatreId(e.target.value)} className="bg-[#14161A] border border-white/10 rounded-lg px-3 py-2 text-sm">
              {theatres.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </select>
          )}
          <button onClick={openAddModal} className="bg-[#C81E2B] hover:bg-[#E02433] px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
      </div>

      {errMsg && <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-sm text-rose-300">{errMsg}</div>}
      {msg && <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-sm text-emerald-300">{msg}</div>}

      {/* Dedicated Category Management Bar */}
      <div className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold">Food Categories ({categories.length})</div>
          <form onSubmit={handleCreateCategory} className="flex gap-2">
            <input
              placeholder="New Category Name (e.g. Ice Cream)"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-1.5 text-sm w-60"
            />
            <button type="submit" className="bg-[#1B1E24] hover:bg-[#C81E2B] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition">
              + Create Category
            </button>
          </form>
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <span key={c._id} className="px-3 py-1 rounded-full bg-[#0B0C0E] border border-white/10 text-xs text-[#F7F3EB]">
              {c.name}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {products.map((p) => (
          <div key={p._id} className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-3 flex flex-col justify-between">
            <div>
              <div className="h-36 rounded-lg bg-[#0B0C0E] mb-3 overflow-hidden flex items-center justify-center border border-white/5">
                {p.imageUrl ? (
                  <img src={resolveMediaUrl(p.imageUrl)} alt={p.name} className="w-full h-full object-cover" />
                ) : (
                  <ImageIcon className="w-8 h-8 text-[#8B909A]/40" />
                )}
              </div>
              <div className="flex justify-between items-start gap-2">
                <div className="font-bold">{p.name}</div>
                <div className="font-bold text-[#C81E2B]">₹{p.price}</div>
              </div>
              {p.description && <p className="text-xs text-[#8B909A] mt-1 line-clamp-2">{p.description}</p>}
              <div className="text-xs text-[#8B909A] mt-2">
                {p.isVeg ? 'Veg' : 'Non-Veg'} • Prep: {p.prepTimeMinutes}m • Stock: {p.stockQuantity}
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                onClick={() => toggleAvailable(p)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                  p.isAvailable ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {p.isAvailable ? 'Available' : 'Disabled'}
              </button>
              <button onClick={() => openEditModal(p)} title="Edit Product" className="p-2 rounded-lg bg-[#0B0C0E] hover:bg-white/10">
                <Pencil className="w-3.5 h-3.5 text-sky-400" />
              </button>
              <button onClick={() => handleDelete(p)} title="Delete Product" className="p-2 rounded-lg bg-[#0B0C0E] hover:bg-rose-500/20">
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSave} className="bg-[#14161A] border border-white/15 rounded-2xl p-6 w-full max-w-lg space-y-3 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold">{editingId ? 'Edit Food Product' : 'Add Food Product'}</h3>

            {/* Product Image Upload Section */}
            <div className="bg-[#0B0C0E] border border-dashed border-white/20 rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-[#8B909A]">Product Image</div>
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-lg bg-[#14161A] border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                  {form.imageUrl ? (
                    <img src={resolveMediaUrl(form.imageUrl)} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-[#8B909A]" />
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#C81E2B] text-xs font-semibold cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Uploading...' : 'Upload Image File'}
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                  <input
                    placeholder="Or paste Image URL"
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    className="w-full bg-[#14161A] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <input placeholder="Product Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
            <textarea placeholder="Short Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />

            <div className="flex gap-2">
              <select required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="flex-1 bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
                <option value="">Select Category</option>
                {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
              <input placeholder="New Category" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} className="w-36 bg-[#0B0C0E] border border-white/10 rounded-lg px-2.5 py-2 text-xs" />
              <button type="button" onClick={handleCreateCategory} className="px-3 py-2 rounded-lg bg-[#1B1E24] text-xs font-semibold">+ Add</button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[#8B909A] block mb-1">Price (INR)</label>
                <input type="number" min={1} required value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#8B909A] block mb-1">Discount (%)</label>
                <input type="number" min={0} max={90} value={form.discountPercent} onChange={(e) => setForm({ ...form, discountPercent: Number(e.target.value) })} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#8B909A] block mb-1">Prep Time (mins)</label>
                <input type="number" min={1} value={form.prepTimeMinutes} onChange={(e) => setForm({ ...form, prepTimeMinutes: Number(e.target.value) })} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-[#8B909A] block mb-1">Stock Quantity</label>
                <input type="number" min={0} required value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: Number(e.target.value) })} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isVeg} onChange={(e) => setForm({ ...form, isVeg: e.target.checked })} />
              Vegetarian Item
            </label>

            <FeePreview price={form.price} />

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg bg-[#1B1E24] text-sm">Cancel</button>
              <button type="submit" disabled={uploading} className="px-4 py-2 rounded-lg bg-[#C81E2B] text-sm font-semibold">
                {editingId ? 'Save Changes' : 'Create Product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
