import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Clock, ChefHat, PackageCheck, Truck, FileText, Download, Printer, Share2, Star, KeyRound } from 'lucide-react';
import { api, downloadPdfBlob } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { CustomerHeader } from '../components/CustomerHeader';

interface OrderDetail {
  _id: string;
  orderNumber: string;
  theatreNameSnapshot: string;
  screenNameSnapshot: string;
  seatCodeSnapshot: string;
  movieTitleSnapshot: string;
  showTimeSnapshot: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  platformFee: number;
  convenienceFee?: number;
  gstAmount?: number;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  etaMinutes?: number;
  deliveryOtp?: string;
  deliveryRating?: number;
  deliveryFeedback?: string;
  createdAt: string;
  statusHistory?: { status: string; timestamp: string; note?: string }[];
}

export function OrderSuccessPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [ratingSaved, setRatingSaved] = useState(false);

  useEffect(() => {
    if (orderId) {
      api.get(`/orders/${orderId}`).then((res) => setOrder(res.data.data.order));
    }
  }, [orderId]);

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE]">
      <CustomerHeader />
      <div className="max-w-md mx-auto px-4 pt-10 text-center space-y-5">
        <div className="w-16 h-16 rounded-full bg-[#16834A]/20 text-[#16834A] mx-auto flex items-center justify-center">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <h1 className="text-2xl font-black">Your order has been placed successfully!</h1>
        <p className="text-sm text-[#777777]">
          Sit back and enjoy your movie. We'll deliver your food to your seat.
        </p>

        {order && (
          <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 text-left space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-[#777777]">Order ID</span><span className="font-mono font-bold">{order.orderNumber}</span></div>
            <div className="flex justify-between"><span className="text-[#777777]">Theatre</span><span>{order.theatreNameSnapshot}</span></div>
            <div className="flex justify-between"><span className="text-[#777777]">Screen & Seat</span><span className="font-bold text-[#E53935]">{order.screenNameSnapshot} • Seat {order.seatCodeSnapshot}</span></div>
            <div className="flex justify-between"><span className="text-[#777777]">Payment</span><span className="uppercase">{order.paymentMethod} • {order.paymentStatus}</span></div>
            <div className="flex justify-between font-bold pt-2 border-t border-white/10"><span>Total</span><span>₹{order.totalAmount}</span></div>
          </div>
        )}

        <div className="space-y-2.5 pt-2">
          <Link to={`/orders/${orderId}/track`} className="block w-full py-3.5 rounded-xl bg-[#E53935] text-white font-bold text-sm">
            TRACK YOUR ORDER
          </Link>
          <Link to={`/invoices/${orderId}`} className="block w-full py-3.5 rounded-xl bg-[#151515] border border-white/10 text-sm font-semibold">
            VIEW DIGITAL INVOICE
          </Link>
          <Link to="/menu" className="block w-full py-3 rounded-xl text-xs text-[#777777]">
            BACK TO MENU
          </Link>
        </div>
      </div>
    </div>
  );
}

const TIMELINE_STEPS = [
  { key: 'placed', label: 'Order Placed', msg: 'Your order has been placed.', icon: Clock },
  { key: 'received', label: 'Order Received', msg: 'Your order has been received.', icon: CheckCircle2 },
  { key: 'accepted', label: 'Order Accepted', msg: 'Canteen accepted your order.', icon: CheckCircle2 },
  { key: 'preparing', label: 'Preparing', msg: 'The kitchen has started preparing your food.', icon: ChefHat },
  { key: 'ready', label: 'Ready', msg: 'Your food is ready.', icon: PackageCheck },
  { key: 'out_for_delivery', label: 'Out for Delivery', msg: 'Your order is on its way to your seat.', icon: Truck },
  { key: 'delivered', label: 'Delivered', msg: 'Your food has been delivered.', icon: CheckCircle2 },
];

export function OrderTrackingPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { socket } = useSession();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [ratingSaved, setRatingSaved] = useState(false);

  const fetchOrder = () => {
    if (orderId) api.get(`/orders/${orderId}`).then((res) => setOrder(res.data.data.order));
  };

  useEffect(() => {
    fetchOrder();
    const interval = setInterval(() => {
      if (!socket?.connected) fetchOrder();
    }, 20000); // Polling fallback only when socket disconnected
    if (socket && orderId) {
      socket.emit('join:order', orderId);
      socket.on('order:status_updated', (updated: OrderDetail) => {
        if (updated._id === orderId) setOrder(updated);
      });
    }
    return () => {
      clearInterval(interval);
      socket?.off('order:status_updated');
    };
  }, [orderId, socket]);

  if (!order) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE]">
        <CustomerHeader />
        <div className="p-8 text-center text-sm text-[#777777]">Loading live order tracking...</div>
      </div>
    );
  }

  const activeIdx = TIMELINE_STEPS.findIndex((s) => s.key === order.status);

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] pb-16">
      <CustomerHeader />
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-5">
        <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 flex justify-between items-center">
          <div>
            <div className="font-mono text-sm font-bold text-[#E53935]">{order.orderNumber}</div>
            <div className="text-sm font-bold mt-0.5">
              {order.theatreNameSnapshot} • {order.screenNameSnapshot} • Seat {order.seatCodeSnapshot}
            </div>
            {order.etaMinutes && <div className="text-xs text-[#16834A] mt-1">ETA: {order.etaMinutes} mins</div>}
          </div>
          <Link to={`/invoices/${order._id}`} className="px-3 py-2 rounded-xl bg-[#0B0B0B] border border-white/10 text-xs flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" /> Invoice
          </Link>
        </div>

        {/* 4-Digit Delivery OTP */}
        {order.deliveryOtp && order.status !== 'delivered' && order.status !== 'completed' && (
          <div className="bg-[#E53935]/15 border border-[#E53935] rounded-2xl p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase text-[#E53935] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" /> 4-Digit Delivery OTP
              </div>
              <div className="text-[11px] text-[#777777] mt-0.5">
                Share this OTP with our staff at your seat to confirm delivery.
              </div>
            </div>
            <div className="text-2xl font-black tracking-[0.25em] bg-[#0B0B0B] border border-white/15 px-4 py-2 rounded-xl text-[#FFF8EE]">
              {order.deliveryOtp}
            </div>
          </div>
        )}

        <div className="bg-[#151515] border border-white/10 rounded-2xl p-6 space-y-5">
          {TIMELINE_STEPS.map((step, idx) => {
            const Icon = step.icon;
            const done = idx <= activeIdx;
            const hist = order.statusHistory?.find((h) => h.status === step.key);
            return (
              <div key={step.key} className="flex items-start gap-4">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${done ? 'bg-[#16834A] text-white' : 'bg-[#0B0B0B] text-[#777777] border border-white/10'}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className={`text-sm font-bold ${done ? 'text-[#FFF8EE]' : 'text-[#777777]'}`}>{step.label}</div>
                  {done && <div className="text-xs text-[#777777]">{hist?.note || step.msg}</div>}
                  {hist?.timestamp && (
                    <div className="text-[10px] text-[#777777] mt-0.5">
                      {new Date(hist.timestamp).toLocaleTimeString()}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Delivery Feedback (Star Rating) */}
        {(order.status === 'delivered' || order.status === 'completed') && (
          <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 space-y-3">
            <div className="font-bold text-sm">Rate Your Seat Delivery</div>
            {order.deliveryRating || ratingSaved ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-amber-400">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-5 h-5 ${s <= (order.deliveryRating || rating) ? 'fill-amber-400 text-amber-400' : 'text-white/20'}`}
                    />
                  ))}
                </div>
                <div className="text-xs text-emerald-400">Thank you for your feedback!</div>
                {(order.deliveryFeedback || feedback) && (
                  <div className="text-xs text-[#777777]">&ldquo;{order.deliveryFeedback || feedback}&rdquo;</div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button key={s} type="button" onClick={() => setRating(s)} className="p-1">
                      <Star
                        className={`w-6 h-6 transition ${s <= rating ? 'fill-amber-400 text-amber-400' : 'text-white/20'}`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Share delivery feedback (optional)"
                  className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await api.post(`/orders/${order._id}/feedback`, { rating, feedback: feedback.trim() || undefined });
                    setRatingSaved(true);
                    fetchOrder();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#E53935] text-white text-xs font-bold"
                >
                  Submit Rating
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function OrderHistoryPage() {
  const [orders, setOrders] = useState<OrderDetail[]>([]);
  const [filter, setFilter] = useState<'all' | 'completed' | 'cancelled' | 'refunded'>('all');

  useEffect(() => {
    api.get('/orders/my').then((res) => setOrders(res.data.data || []));
  }, []);

  const filtered = orders.filter((o) => {
    if (filter === 'all') return true;
    if (filter === 'completed') return o.status === 'delivered' || o.status === 'completed';
    if (filter === 'cancelled') return o.status === 'cancelled' || o.status === 'rejected';
    return o.status === 'refunded' || o.status === 'refund_pending';
  });

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] pb-16">
      <CustomerHeader />
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-4">
        <h1 className="text-xl font-bold">Order History</h1>
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {(['all', 'completed', 'cancelled', 'refunded'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold capitalize ${filter === f ? 'bg-[#E53935] text-white' : 'bg-[#151515] text-[#777777]'}`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {filtered.map((o) => (
            <Link key={o._id} to={`/orders/${o._id}/track`} className="block bg-[#151515] border border-white/10 rounded-2xl p-4">
              <div className="flex justify-between">
                <span className="font-mono text-xs font-bold text-[#E53935]">{o.orderNumber}</span>
                <span className="text-xs uppercase font-bold">{o.status.replace(/_/g, ' ')}</span>
              </div>
              <div className="text-sm font-bold mt-1">{o.theatreNameSnapshot} • Seat {o.seatCodeSnapshot}</div>
              <div className="flex justify-between text-xs text-[#777777] mt-1">
                <span>{new Date(o.createdAt).toLocaleString()}</span>
                <span className="text-[#FFF8EE] font-bold">₹{o.totalAmount}</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DigitalInvoicePage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [data, setData] = useState<{ invoice: { invoiceNumber: string; issuedAt: string }; order: OrderDetail; items: { productName: string; quantity: number; unitPrice: number; lineTotal: number }[] } | null>(null);

  useEffect(() => {
    if (orderId) api.get(`/orders/${orderId}/invoice`).then((res) => setData(res.data.data));
  }, [orderId]);

  if (!data) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE]">
        <CustomerHeader />
        <div className="p-8 text-center text-sm text-[#777777]">Loading digital invoice...</div>
      </div>
    );
  }

  const { invoice, order, items } = data;

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] pb-16">
      <CustomerHeader />
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-4">
        <div className="bg-[#FFF8EE] text-[#202020] rounded-3xl p-6 sm:p-8 space-y-5 shadow-2xl">
          <div className="flex justify-between items-start border-b border-black/10 pb-4">
            <div>
              <div className="font-black text-lg tracking-wider text-[#E53935]">IN MY SCREEN</div>
              <div className="text-xs text-[#777777]">Official Digital Tax Invoice</div>
            </div>
            <div className="text-right text-xs">
              <div className="font-mono font-bold">{invoice.invoiceNumber}</div>
              <div className="text-[#777777]">{new Date(invoice.issuedAt).toLocaleString()}</div>
            </div>
          </div>

          <div className="text-xs space-y-1">
            <div className="font-bold text-sm">{order.theatreNameSnapshot}</div>
            <div>{order.screenNameSnapshot} • Seat {order.seatCodeSnapshot}</div>
            <div className="text-[#777777]">{order.movieTitleSnapshot} ({order.showTimeSnapshot})</div>
          </div>

          <div className="border-t border-b border-black/10 py-3 space-y-2 text-sm">
            {items.map((it, i) => (
              <div key={i} className="flex justify-between">
                <span>{it.quantity} × {it.productName}</span>
                <span className="font-semibold">₹{(it.unitPrice * it.quantity).toFixed(2)}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex justify-between"><span>Food Price</span><span>₹{order.subtotal.toFixed(2)}</span></div>
            {order.discountAmount > 0 && (
              <div className="flex justify-between text-[#16834A]"><span>Discount</span><span>-₹{order.discountAmount.toFixed(2)}</span></div>
            )}
            <div className="flex justify-between">
              <span>Convenience Fee</span>
              <span>₹{(order.convenienceFee ?? order.platformFee).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>GST</span>
              <span>₹{order.taxAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-base font-black pt-2 border-t border-black/10">
              <span>Total Payable</span>
              <span>₹{order.totalAmount.toFixed(2)}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              onClick={() => downloadPdfBlob(`/orders/${order._id}/invoice-pdf`, `${invoice.invoiceNumber}.pdf`)}
              className="flex-1 py-2.5 rounded-xl bg-[#E53935] text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
            <button onClick={() => window.print()} className="px-4 py-2.5 rounded-xl bg-[#151515] text-white text-xs font-bold flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button
              onClick={() => navigator.share?.({ title: `Invoice ${invoice.invoiceNumber}`, url: window.location.href })}
              className="px-4 py-2.5 rounded-xl bg-black/10 text-[#202020] text-xs font-bold flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" /> Share
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
