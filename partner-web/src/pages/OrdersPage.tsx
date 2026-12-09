import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ClipboardList, Star } from 'lucide-react';

interface OrderItem {
  productName: string;
  variantName?: string;
  quantity: number;
  addons: { name: string }[];
}

interface Order {
  _id: string;
  orderNumber: string;
  theatreNameSnapshot: string;
  screenNameSnapshot: string;
  seatCodeSnapshot: string;
  movieTitleSnapshot: string;
  showTimeSnapshot: string;
  totalAmount: number;
  paymentMethod: 'online' | 'cod';
  paymentStatus: string;
  status: string;
  etaMinutes?: number;
  customerId?: { fullName: string; mobileNumber?: string };
  items: OrderItem[];
}

export function OrdersPage() {
  const { socket } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [etaMap, setEtaMap] = useState<Record<string, number>>({});
  const [feedbackData, setFeedbackData] = useState<{
    avgRating: number;
    count: number;
    feedbacks: {
      _id: string;
      orderNumber: string;
      seatCodeSnapshot: string;
      deliveryRating: number;
      deliveryFeedback?: string;
    }[];
  } | null>(null);

  const loadOrders = async () => {
    const [ordRes, fbRes] = await Promise.all([api.get('/partner/orders'), api.get('/partner/feedbacks')]);
    setOrders(ordRes.data.data);
    setFeedbackData(fbRes.data.data);
  };

  useEffect(() => {
    loadOrders();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadOrders();
    socket.on('order:created', refresh);
    socket.on('order:status_updated', refresh);
    return () => {
      socket.off('order:created', refresh);
      socket.off('order:status_updated', refresh);
    };
  }, [socket]);

  const updateStatus = async (orderId: string, status: string, extra?: Record<string, unknown>) => {
    await api.patch(`/partner/orders/${orderId}/status`, {
      status,
      etaMinutes: etaMap[orderId] || undefined,
      ...extra,
    });
    loadOrders();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-[#C81E2B]" /> Live Seat Orders
          </h2>
          <p className="text-sm text-[#8B909A]">Instant Socket.IO updates. Accept, set ETA, prepare, dispatch, and confirm seat delivery.</p>
        </div>
      </div>

      {feedbackData && feedbackData.count > 0 && (
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-2">
          <div className="text-sm font-bold flex items-center gap-2">
            <Star className="w-4 h-4 fill-amber-400 text-amber-400" /> Customer Delivery Ratings ({feedbackData.avgRating} / 5.0 · {feedbackData.count} reviews)
          </div>
          <div className="flex flex-wrap gap-2">
            {feedbackData.feedbacks.slice(0, 5).map((fb) => (
              <div key={fb._id} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-xs">
                <span className="font-bold">{fb.orderNumber} (Seat {fb.seatCodeSnapshot})</span> ·{' '}
                <span className="text-amber-400 font-bold">{fb.deliveryRating}★</span>
                {fb.deliveryFeedback ? <span className="text-[#8B909A]"> — &ldquo;{fb.deliveryFeedback}&rdquo;</span> : null}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        {orders.length === 0 ? (
          <div className="p-8 text-center bg-[#14161A] border border-white/10 rounded-xl text-[#8B909A]">
            No orders yet. New seat QR orders will appear here automatically.
          </div>
        ) : (
          orders.map((o) => (
            <div key={o._id} className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#C81E2B]">{o.orderNumber}</span>
                    <span className="px-2 py-0.5 rounded bg-white/10 text-xs uppercase">{o.status.replace(/_/g, ' ')}</span>
                    <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 text-xs uppercase">
                      {o.paymentMethod} • {o.paymentStatus}
                    </span>
                  </div>
                  <div className="text-base font-bold mt-1">
                    {o.theatreNameSnapshot} • {o.screenNameSnapshot} •{' '}
                    <span className="text-[#C81E2B]">SEAT {o.seatCodeSnapshot}</span>
                  </div>
                  <div className="text-xs text-[#8B909A]">
                    Movie: {o.movieTitleSnapshot} ({o.showTimeSnapshot}) • Customer: {o.customerId?.fullName}{' '}
                    {o.customerId?.mobileNumber ? `(${o.customerId.mobileNumber})` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold">₹{o.totalAmount}</div>
                  {o.etaMinutes && <div className="text-xs text-amber-400">ETA: {o.etaMinutes} mins</div>}
                </div>
              </div>

              <div className="bg-[#0B0C0E] rounded-lg p-3 text-sm space-y-1">
                {o.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>
                      {it.quantity}x {it.productName} {it.variantName ? `(${it.variantName})` : ''}
                      {it.addons?.length ? ` + ${it.addons.map((a) => a.name).join(', ')}` : ''}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="number"
                  placeholder="ETA (min)"
                  value={etaMap[o._id] || ''}
                  onChange={(e) => setEtaMap({ ...etaMap, [o._id]: Number(e.target.value) })}
                  className="w-24 bg-[#0B0C0E] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs"
                />
                {(o.status === 'placed' || o.status === 'received') && (
                  <>
                    <button onClick={() => updateStatus(o._id, 'accepted')} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold">Accept</button>
                    <button onClick={() => updateStatus(o._id, 'rejected', { note: 'Unavailable at canteen' })} className="px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-xs font-semibold">Reject</button>
                  </>
                )}
                {o.status === 'accepted' && (
                  <button onClick={() => updateStatus(o._id, 'preparing')} className="px-3 py-1.5 rounded-lg bg-sky-600 text-xs font-semibold">Start Preparing</button>
                )}
                {o.status === 'preparing' && (
                  <button onClick={() => updateStatus(o._id, 'ready')} className="px-3 py-1.5 rounded-lg bg-amber-600 text-xs font-semibold">Mark Ready</button>
                )}
                {o.status === 'ready' && (
                  <button onClick={() => updateStatus(o._id, 'out_for_delivery')} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-xs font-semibold">Out for Delivery</button>
                )}
                {o.status === 'out_for_delivery' && (
                  <button onClick={() => updateStatus(o._id, 'delivered', { codCollected: o.paymentMethod === 'cod' })} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold">
                    {o.paymentMethod === 'cod' ? 'Confirm COD & Delivery' : 'Confirm Delivery'}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
