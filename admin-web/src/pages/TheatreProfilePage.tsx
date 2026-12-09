import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  CreditCard,
  IndianRupee,
  Package,
  ShoppingBag,
  Wallet,
} from 'lucide-react';

type RangeKey = 'today' | '3d' | '7d' | '30d' | 'all' | 'custom';

interface ProfileData {
  theatre: {
    _id: string;
    name: string;
    theatreCode: string;
    city: string;
    state?: string;
    address?: string;
    ownerName?: string;
    contactNumber?: string;
    email?: string;
    status: string;
  };
  partners: { _id: string; name: string; email: string; phone: string; status: string }[];
  stats: { screensCount: number; seatsCount: number; activeQrCount: number };
  range: { label: string; start: string | null; end: string | null };
  analytics: {
    totalOrders: number;
    totalSales: number;
    codOrdersCount: number;
    codSalesAmount: number;
    codPlatformProfit: number;
    onlineOrdersCount: number;
    onlineSalesAmount: number;
    onlinePlatformProfit: number;
    totalPlatformProfit: number;
    periodNetPayable: number;
  };
  productsSold: { productName: string; quantity: number; revenue: number; ordersCount: number }[];
  wallet: {
    grossSales: number;
    onlineSales: number;
    codCollections: number;
    totalPlatformFees: number;
    totalRefunds: number;
    availableBalance: number;
    pendingSettlement: number;
    totalSettled: number;
    totalWithdrawn: number;
  };
  settlements: {
    _id: string;
    settlementRef: string;
    amount: number;
    status: string;
    utrNumber?: string;
    processedAt?: string;
    createdAt: string;
  }[];
  recentOrders: {
    _id: string;
    orderNumber: string;
    seatCodeSnapshot: string;
    totalAmount: number;
    platformFee: number;
    convenienceFee?: number;
    gstAmount?: number;
    paymentMethod: 'online' | 'cod';
    paymentStatus: string;
    status: string;
    createdAt: string;
  }[];
}

const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: '3d', label: '3 Days' },
  { key: '7d', label: 'Weekly (7D)' },
  { key: '30d', label: 'Monthly (30D)' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Custom' },
];

export function TheatreProfilePage() {
  const { theatreId } = useParams<{ theatreId: string }>();
  const navigate = useNavigate();

  const [range, setRange] = useState<RangeKey>('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [payoutAmount, setPayoutAmount] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [paying, setPaying] = useState(false);
  const [payoutMsg, setPayoutMsg] = useState('');
  const [payoutErr, setPayoutErr] = useState('');

  const fetchProfile = useCallback(
    async (selectedRange: RangeKey, from?: string, to?: string) => {
      if (!theatreId) return;
      setLoading(true);
      setError('');
      try {
        const params: Record<string, string> = { range: selectedRange };
        if (selectedRange === 'custom') {
          if (from) params.from = from;
          if (to) params.to = to;
        }
        const res = await api.get(`/admin/theatres/${theatreId}/profile`, { params });
        setData(res.data.data);
      } catch (err: any) {
        setError(err?.response?.data?.error?.message || 'Failed to load theatre profile');
      } finally {
        setLoading(false);
      }
    },
    [theatreId]
  );

  useEffect(() => {
    if (range !== 'custom') {
      fetchProfile(range);
    }
  }, [range, fetchProfile]);

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    fetchProfile('custom', customFrom, customTo);
  };

  const handleApprovePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!theatreId || !data) return;
    setPayoutErr('');
    setPayoutMsg('');

    const amt = Number(payoutAmount);
    if (!amt || amt <= 0) {
      setPayoutErr('Enter a valid payout amount greater than 0.');
      return;
    }

    setPaying(true);
    try {
      await api.post(`/admin/theatres/${theatreId}/settlements`, {
        amount: amt,
        utrNumber: utrNumber.trim() || undefined,
        note: payoutNote.trim() || undefined,
        periodStart: data.range.start || undefined,
        periodEnd: data.range.end || undefined,
      });
      setPayoutMsg(`₹${amt.toLocaleString('en-IN')} settlement approved and deducted from payable balance.`);
      setPayoutAmount('');
      setUtrNumber('');
      setPayoutNote('');
      await fetchProfile(range, customFrom, customTo);
    } catch (err: any) {
      setPayoutErr(err?.response?.data?.error?.message || 'Failed to record settlement payout');
    } finally {
      setPaying(false);
    }
  };

  if (loading && !data) return <div className="text-[#8B909A]">Loading theatre profile & analytics...</div>;
  if (error) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-sm text-[#8B909A] hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </button>
        <div className="p-4 bg-[#C81E2B]/15 border border-[#C81E2B] rounded-xl">{error}</div>
      </div>
    );
  }
  if (!data) return null;

  const { theatre, partners, stats, analytics, productsSold, wallet, settlements, recentOrders } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-xs text-[#8B909A] hover:text-white mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-2xl font-bold text-[#F7F3EB]">{theatre.name}</h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/10 text-[#F7F3EB]">
              {theatre.theatreCode}
            </span>
            <span
              className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                theatre.status === 'active'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-amber-500/15 text-amber-400'
              }`}
            >
              {theatre.status}
            </span>
          </div>
          <p className="text-xs text-[#8B909A] mt-1">
            {theatre.city}
            {theatre.state ? `, ${theatre.state}` : ''} · {stats.screensCount} Screens · {stats.seatsCount} Seats ·{' '}
            {stats.activeQrCount} Active QRs
            {partners.length > 0 ? ` · Partner: ${partners.map((p) => p.name).join(', ')}` : ''}
          </p>
        </div>

        {/* Time Range Selector */}
        <div className="flex flex-wrap items-center gap-1.5 bg-[#14161A] border border-white/10 rounded-xl p-1.5">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setRange(opt.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                range === opt.key
                  ? 'bg-[#C81E2B] text-white'
                  : 'text-[#8B909A] hover:text-white hover:bg-white/5'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {range === 'custom' && (
        <form
          onSubmit={handleApplyCustom}
          className="flex flex-wrap items-end gap-3 bg-[#14161A] border border-white/10 rounded-xl p-4"
        >
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">From Date</label>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#F7F3EB]"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">To Date</label>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#F7F3EB]"
              required
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 bg-[#C81E2B] hover:bg-[#a81823] text-white text-xs font-medium px-4 py-2 rounded-lg"
          >
            <Calendar className="w-3.5 h-3.5" /> Apply Range
          </button>
        </form>
      )}

      {/* Period Sales & Profit KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#8B909A] mb-1">
            <span>Total Orders ({analytics.totalOrders})</span>
            <ShoppingBag className="w-4 h-4 text-[#C81E2B]" />
          </div>
          <div className="text-2xl font-bold text-[#F7F3EB]">₹{analytics.totalSales.toLocaleString('en-IN')}</div>
          <p className="text-[11px] text-[#8B909A] mt-1">Gross sales in selected period</p>
        </div>

        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#8B909A] mb-1">
            <span>COD Orders ({analytics.codOrdersCount})</span>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-400">₹{analytics.codSalesAmount.toLocaleString('en-IN')}</div>
          <p className="text-[11px] text-[#8B909A] mt-1">
            Our COD Profit: <span className="text-emerald-400 font-semibold">₹{analytics.codPlatformProfit.toLocaleString('en-IN')}</span>
          </p>
        </div>

        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#8B909A] mb-1">
            <span>Online Orders ({analytics.onlineOrdersCount})</span>
            <CreditCard className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-sky-400">₹{analytics.onlineSalesAmount.toLocaleString('en-IN')}</div>
          <p className="text-[11px] text-[#8B909A] mt-1">
            Our Online Profit: <span className="text-emerald-400 font-semibold">₹{analytics.onlinePlatformProfit.toLocaleString('en-IN')}</span>
          </p>
        </div>

        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#8B909A] mb-1">
            <span>Total Platform Profit</span>
            <IndianRupee className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400">
            ₹{analytics.totalPlatformProfit.toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-[#8B909A] mt-1">
            Period Net Payable: ₹{analytics.periodNetPayable.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Wallet & Payout Approval */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#F7F3EB]">Theatre Payable Ledger (Live)</h3>
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#8B909A]">All-Time Gross Sales</span>
              <span className="font-medium text-[#F7F3EB]">₹{wallet.grossSales.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8B909A]">Online Collections</span>
              <span className="font-medium text-sky-400">₹{wallet.onlineSales.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8B909A]">COD Collected by Theatre</span>
              <span className="font-medium text-amber-400">₹{wallet.codCollections.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8B909A]">Platform Fees Deducted</span>
              <span className="font-medium text-emerald-400">₹{wallet.totalPlatformFees.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8B909A]">Already Paid / Settled</span>
              <span className="font-medium text-[#F7F3EB]">₹{(wallet.totalSettled || 0).toLocaleString('en-IN')}</span>
            </div>
            <div className="pt-3 border-t border-white/10 flex justify-between items-center">
              <span className="font-semibold text-[#F7F3EB]">Balance to Pay Theatre</span>
              <span className="text-xl font-bold text-emerald-400">
                ₹{wallet.availableBalance.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleApprovePayout}
          className="lg:col-span-2 bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-sm font-semibold text-[#F7F3EB]">Approve & Record Settlement Payout</h3>
              <p className="text-xs text-[#8B909A]">
                Mark a payout as paid to this theatre. The paid amount is immediately deducted from their payable balance.
              </p>
            </div>
            {wallet.availableBalance > 0 && (
              <button
                type="button"
                onClick={() => setPayoutAmount(String(wallet.availableBalance))}
                className="text-xs px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 font-medium"
              >
                Fill Full Balance (₹{wallet.availableBalance.toLocaleString('en-IN')})
              </button>
            )}
          </div>

          {payoutMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {payoutMsg}
            </div>
          )}
          {payoutErr && (
            <div className="p-3 rounded-lg bg-[#C81E2B]/15 border border-[#C81E2B] text-xs text-rose-300">
              {payoutErr}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-[#8B909A] mb-1">Amount Paid (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                placeholder="e.g. 1500"
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-[#8B909A] mb-1">UTR / Bank Ref</label>
              <input
                type="text"
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value)}
                placeholder="Optional UTR number"
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#8B909A] mb-1">Admin Note</label>
              <input
                type="text"
                value={payoutNote}
                onChange={(e) => setPayoutNote(e.target.value)}
                placeholder="e.g. Weekly NEFT payout"
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={paying || wallet.availableBalance <= 0}
              className="px-4 py-2 rounded-lg bg-[#C81E2B] hover:bg-[#a81823] disabled:opacity-50 text-white text-sm font-medium transition"
            >
              {paying ? 'Recording Payout...' : 'Approve & Deduct Balance'}
            </button>
          </div>
        </form>
      </div>

      {/* Products Sold & Settlement History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#C81E2B]" />
            <h3 className="text-sm font-semibold text-[#F7F3EB]">Products Sold ({productsSold.length})</h3>
          </div>
          {productsSold.length === 0 ? (
            <p className="text-xs text-[#8B909A]">No products sold in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[#8B909A] border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Product</th>
                    <th className="py-2 px-3 text-right">Qty Sold</th>
                    <th className="py-2 px-3 text-right">Orders</th>
                    <th className="py-2 pl-3 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {productsSold.map((p) => (
                    <tr key={p.productName}>
                      <td className="py-2 pr-3 font-medium text-[#F7F3EB]">{p.productName}</td>
                      <td className="py-2 px-3 text-right text-[#F7F3EB]">{p.quantity}</td>
                      <td className="py-2 px-3 text-right text-[#8B909A]">{p.ordersCount}</td>
                      <td className="py-2 pl-3 text-right font-medium text-emerald-400">
                        ₹{p.revenue.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <IndianRupee className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-[#F7F3EB]">Settlement Payout History ({settlements.length})</h3>
          </div>
          {settlements.length === 0 ? (
            <p className="text-xs text-[#8B909A]">No settlement payouts recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[#8B909A] border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Ref</th>
                    <th className="py-2 px-3">UTR</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 pl-3 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {settlements.map((s) => (
                    <tr key={s._id}>
                      <td className="py-2 pr-3 font-mono text-[#F7F3EB]">{s.settlementRef}</td>
                      <td className="py-2 px-3 text-[#8B909A]">{s.utrNumber || '—'}</td>
                      <td className="py-2 px-3 text-right font-medium text-emerald-400">
                        ₹{s.amount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 pl-3 text-right text-[#8B909A]">
                        {new Date(s.processedAt || s.createdAt).toLocaleDateString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders in Period */}
      <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[#F7F3EB]">Recent Orders in Selected Period ({recentOrders.length})</h3>
        {recentOrders.length === 0 ? (
          <p className="text-xs text-[#8B909A]">No orders found in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[#8B909A] border-b border-white/10">
                <tr>
                  <th className="py-2 pr-3">Order #</th>
                  <th className="py-2 px-3">Seat</th>
                  <th className="py-2 px-3">Method</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 pl-3 text-right">Platform Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {recentOrders.map((o) => (
                  <tr key={o._id}>
                    <td className="py-2 pr-3 font-mono text-[#F7F3EB]">{o.orderNumber}</td>
                    <td className="py-2 px-3 text-[#8B909A]">{o.seatCodeSnapshot}</td>
                    <td className="py-2 px-3 uppercase">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          o.paymentMethod === 'cod' ? 'bg-amber-500/15 text-amber-400' : 'bg-sky-500/15 text-sky-400'
                        }`}
                      >
                        {o.paymentMethod}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-[#8B909A]">{o.status}</td>
                    <td className="py-2 px-3 text-right font-medium text-[#F7F3EB]">
                      ₹{o.totalAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2 pl-3 text-right text-emerald-400">
                      ₹{((o.convenienceFee ?? 0) > 0 ? (o.convenienceFee ?? 0) + (o.gstAmount ?? 0) : (o.platformFee ?? 1)).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
