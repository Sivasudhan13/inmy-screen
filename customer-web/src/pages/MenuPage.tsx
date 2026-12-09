import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, X, Clock, Plus, Minus, ShoppingBag, Utensils, Megaphone, ArrowRight, KeyRound } from 'lucide-react';
import { api, resolveMediaUrl } from '../lib/api';
import { useSession, MenuProduct, ProductVariant, ProductAddon } from '../context/SessionContext';
import { CustomerHeader } from '../components/CustomerHeader';

interface Category {
  _id: string;
  name: string;
}

export function MenuPage() {
  const navigate = useNavigate();
  const { verifiedSeat, token, socket, cart, addToCart } = useSession();
  const [activeOtpOrders, setActiveOtpOrders] = useState<
    { _id: string; orderNumber: string; seatCodeSnapshot: string; status: string; deliveryOtp?: string }[]
  >([]);

  useEffect(() => {
    if (!token) {
      setActiveOtpOrders([]);
      return;
    }
    const fetchActive = () => {
      api
        .get('/orders/my')
        .then((res) => {
          const list = (res.data.data || []) as {
            _id: string;
            orderNumber: string;
            seatCodeSnapshot: string;
            status: string;
            deliveryOtp?: string;
          }[];
          const active = list.filter(
            (o) =>
              o.deliveryOtp &&
              !['delivered', 'completed', 'cancelled', 'rejected', 'refunded'].includes(o.status)
          );
          setActiveOtpOrders(active);
        })
        .catch(() => {});
    };
    fetchActive();
    const timer = setInterval(() => {
      if (!socket?.connected) fetchActive();
    }, 20000);
    socket?.on('order:status_updated', fetchActive);
    socket?.on('order:created', fetchActive);
    return () => {
      clearInterval(timer);
      socket?.off('order:status_updated', fetchActive);
      socket?.off('order:created', fetchActive);
    };
  }, [token, socket]);

  const [selectedCat, setSelectedCat] = useState('');
  const [search, setSearch] = useState('');
  const [customizing, setCustomizing] = useState<MenuProduct | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | undefined>();
  const [selectedAddons, setSelectedAddons] = useState<ProductAddon[]>([]);
  const [qty, setQty] = useState(1);
  const [instructions, setInstructions] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['menu', verifiedSeat?.theatre.id],
    enabled: !!verifiedSeat?.theatre.id,
    queryFn: async () => {
      const res = await api.get(`/menu/theatre/${verifiedSeat!.theatre.id}`);
      return res.data.data as { categories: Category[]; products: MenuProduct[] };
    },
    staleTime: 60_000,
  });

  if (!verifiedSeat) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <Utensils className="w-10 h-10 text-[#E53935]" />
        <h2 className="text-xl font-bold">Scan Your Seat QR First</h2>
        <p className="text-sm text-[#777777] max-w-xs">
          Please scan the QR code on your theatre seat to view your theatre's live food menu.
        </p>
        <button onClick={() => navigate('/')} className="px-6 py-3 rounded-xl bg-[#E53935] text-white font-bold text-sm">
          Go to QR Entry
        </button>
      </div>
    );
  }

  const categories = data?.categories || [];
  const products = (data?.products || []).filter((p) => {
    if (selectedCat && p.categoryId !== selectedCat) return false;
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const openProductModal = (p: MenuProduct) => {
    if (p.variants.length === 0 && p.addons.length === 0) {
      addToCart({ product: p, addons: [], quantity: 1 });
      return;
    }
    setCustomizing(p);
    setSelectedVariant(p.variants.find((v) => v.isDefault) || p.variants[0]);
    setSelectedAddons([]);
    setQty(1);
    setInstructions('');
  };

  const confirmCustomize = () => {
    if (!customizing) return;
    addToCart({
      product: customizing,
      variant: selectedVariant,
      addons: selectedAddons,
      quantity: qty,
      specialInstructions: instructions.trim() || undefined,
    });
    setCustomizing(null);
  };

  const totalItems = cart.reduce((s, c) => s + c.quantity, 0);
  const cartSubtotal = cart.reduce((s, c) => {
    const unit =
      c.product.price +
      (c.variant?.priceDelta || 0) +
      c.addons.reduce((a, x) => a + x.price, 0);
    return s + unit * c.quantity;
  }, 0);

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] pb-28">
      <CustomerHeader />

      <div className="max-w-5xl mx-auto px-4 pt-4 space-y-4">
        {/* Top Screen Advertising Banner */}
        <Link
          to="/advertise"
          className="block bg-gradient-to-r from-[#E53935]/20 via-[#151515] to-[#151515] border border-[#E53935]/40 rounded-2xl p-4 hover:border-[#E53935] transition"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#E53935] text-white flex items-center justify-center shrink-0">
                <Megaphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E53935]">
                  Tamil Nadu Theatre Screen Ads
                </div>
                <div className="text-sm font-extrabold truncate">
                  Advertise Your Business on Theatre Screens • From ₹2,500/week
                </div>
                <div className="text-[11px] text-[#777777] truncate">
                  10s–60s video ads • ~₹89/show avg • Instant quote &amp; slot booking
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#E53935] shrink-0" />
          </div>
        </Link>

        {/* Active Order 4-Digit Delivery OTP (hidden once delivered or when no active order) */}
        {activeOtpOrders.map((ord) => (
          <Link
            key={ord._id}
            to={`/orders/${ord._id}/track`}
            className="block bg-[#E53935]/15 border border-[#E53935] rounded-2xl p-4 hover:bg-[#E53935]/20 transition"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#E53935] flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5" /> Active Order Delivery OTP • {ord.orderNumber}
                </div>
                <div className="text-xs text-[#FFF8EE] font-semibold mt-0.5">
                  Seat {ord.seatCodeSnapshot} • Status: {ord.status.replace(/_/g, ' ').toUpperCase()}
                </div>
                <div className="text-[11px] text-[#777777] mt-0.5">
                  Share this 4-digit OTP with our staff at your seat
                </div>
              </div>
              <div className="text-xl font-black tracking-[0.22em] bg-[#0B0B0B] border border-white/15 px-3.5 py-2 rounded-xl text-[#FFF8EE] shrink-0">
                {ord.deliveryOtp}
              </div>
            </div>
          </Link>
        ))}

        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#777777] absolute left-3.5 top-3.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search popcorn, nachos, cold drinks..."
            className="w-full bg-[#151515] border border-white/10 rounded-2xl pl-10 pr-10 py-3 text-sm text-[#FFF8EE] placeholder-[#777777] focus:outline-none focus:border-[#E53935]"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3.5 top-3.5 text-[#777777]">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Sticky Category Tabs */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
          <button
            onClick={() => setSelectedCat('')}
            className={`px-4 py-2 rounded-full text-xs font-semibold shrink-0 transition ${
              selectedCat === '' ? 'bg-[#E53935] text-white' : 'bg-[#151515] text-[#FFF8EE] border border-white/10'
            }`}
          >
            All
          </button>
          {categories.map((c) => (
            <button
              key={c._id}
              onClick={() => setSelectedCat(c._id)}
              className={`px-4 py-2 rounded-full text-xs font-semibold shrink-0 transition ${
                selectedCat === c._id ? 'bg-[#E53935] text-white' : 'bg-[#151515] text-[#FFF8EE] border border-white/10'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        {/* States */}
        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-48 rounded-2xl bg-[#151515] animate-pulse" />
            ))}
          </div>
        ) : isError ? (
          <div className="p-6 rounded-2xl bg-[#151515] border border-[#E53935]/40 text-center space-y-3">
            <p className="text-sm">Failed to load theatre menu.</p>
            <button onClick={() => refetch()} className="px-4 py-2 rounded-xl bg-[#E53935] text-xs font-bold">
              Retry
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#151515] text-center text-sm text-[#777777]">
            No food items match your search.
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
            {products.map((p) => {
              const discountedPrice =
                p.discountPercent > 0 ? Math.round(p.price * (1 - p.discountPercent / 100)) : p.price;
              return (
                <div
                  key={p._id}
                  className="bg-[#151515] border border-white/10 rounded-2xl p-3.5 flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="h-28 rounded-xl bg-[#0B0B0B] mb-2.5 overflow-hidden flex items-center justify-center">
                      {p.imageUrl ? (
                        <img src={resolveMediaUrl(p.imageUrl)} alt={p.name} loading="lazy" className="w-full h-full object-cover" />
                      ) : (
                        <Utensils className="w-8 h-8 text-[#777777]/40" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className={`w-3 h-3 rounded-sm border flex items-center justify-center ${
                          p.isVeg ? 'border-[#16834A]' : 'border-[#E53935]'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${p.isVeg ? 'bg-[#16834A]' : 'bg-[#E53935]'}`} />
                      </span>
                      <span className="text-[10px] text-[#777777] flex items-center gap-0.5">
                        <Clock className="w-3 h-3" /> {p.prepTimeMinutes}m
                      </span>
                    </div>
                    <h3 className="font-bold text-sm leading-snug text-[#FFF8EE]">{p.name}</h3>
                    {p.description && (
                      <p className="text-[11px] text-[#777777] line-clamp-2 mt-0.5">{p.description}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div>
                      <span className="font-extrabold text-sm text-[#FFF8EE]">₹{discountedPrice}</span>
                      {p.discountPercent > 0 && (
                        <span className="text-[11px] text-[#777777] line-through ml-1.5">₹{p.price}</span>
                      )}
                    </div>
                    <button
                      disabled={!p.inStock}
                      onClick={() => openProductModal(p)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#E53935] hover:bg-[#d32f2f] disabled:bg-white/10 disabled:text-[#777777] text-white text-xs font-bold transition"
                    >
                      {p.inStock ? (p.variants.length || p.addons.length ? 'ADD +' : 'ADD') : 'SOLD OUT'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sticky Bottom Cart Bar */}
      {totalItems > 0 && (
        <div className="fixed bottom-4 left-4 right-4 max-w-5xl mx-auto z-40">
          <button
            onClick={() => navigate('/cart')}
            className="w-full bg-[#E53935] hover:bg-[#d32f2f] text-white rounded-2xl px-5 py-3.5 shadow-2xl flex items-center justify-between font-bold text-sm"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              {totalItems} {totalItems === 1 ? 'Item' : 'Items'} • ₹{cartSubtotal.toFixed(0)}
            </span>
            <span>View Cart →</span>
          </button>
        </div>
      )}

      {/* Product Customization Bottom Sheet / Modal */}
      {customizing && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#151515] border border-white/15 w-full max-w-md rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold text-[#FFF8EE]">{customizing.name}</h3>
                <p className="text-xs text-[#777777]">{customizing.description}</p>
              </div>
              <button onClick={() => setCustomizing(null)} className="p-1 text-[#777777]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {customizing.variants.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase text-[#777777]">Select Size / Variant</div>
                {customizing.variants.map((v) => (
                  <label key={v._id} className="flex items-center justify-between p-3 rounded-xl bg-[#0B0B0B] border border-white/10 cursor-pointer">
                    <span className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="variant"
                        checked={selectedVariant?._id === v._id}
                        onChange={() => setSelectedVariant(v)}
                      />
                      {v.name}
                    </span>
                    <span className="text-xs font-semibold">
                      {v.priceDelta > 0 ? `+₹${v.priceDelta}` : 'Included'}
                    </span>
                  </label>
                ))}
              </div>
            )}

            {customizing.addons.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase text-[#777777]">Add-ons</div>
                {customizing.addons.map((a) => {
                  const checked = selectedAddons.some((x) => x._id === a._id);
                  return (
                    <label key={a._id} className="flex items-center justify-between p-3 rounded-xl bg-[#0B0B0B] border border-white/10 cursor-pointer">
                      <span className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedAddons((prev) =>
                              checked ? prev.filter((x) => x._id !== a._id) : [...prev, a]
                            )
                          }
                        />
                        {a.name}
                      </span>
                      <span className="text-xs font-semibold">+₹{a.price}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <input
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Special instructions (e.g. extra butter, less ice)..."
              className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2.5 text-sm"
            />

            <div className="flex items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-3 bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2">
                <button onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="w-4 h-4" /></button>
                <span className="font-bold text-sm w-4 text-center">{qty}</span>
                <button onClick={() => setQty((q) => q + 1)}><Plus className="w-4 h-4" /></button>
              </div>
              <button onClick={confirmCustomize} className="flex-1 py-3.5 rounded-xl bg-[#E53935] text-white font-bold text-sm">
                ADD TO CART
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
