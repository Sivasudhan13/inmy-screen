import React, { useCallback, useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { api } from '../lib/api';

type RangeKey = 'today' | '3d' | '7d' | '30d' | 'all' | 'custom';

interface PartnerDashboard {
  todayOrders: number;
  filteredOrdersCount: number;
  pendingOrders: number;
  preparingOrders: number;
  readyOrders: number;
  deliveredOrders: number;
  grossSales: number;
  onlineSales: number;
  codCollections: number;
  totalPlatformFees: number;
  partnerEarnings: number;
  availableBalance: number;
  pendingSettlement: number;
  range?: { label: string; start: string | null; end: string | null };
  recentWithdrawals: { _id: string; requestRef: string; amount: number; status: string }[];
}

const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: '3d', label: '3 Days' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '1 Month' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Custom' },
];

export function DashboardPage() {
  const [range, setRange] = useState<RangeKey>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<PartnerDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboard = useCallback(async (selectedRange: RangeKey, from?: string, to?: string) => {
    setLoading(true);
    try {
      const params: Record<string, string> = { range: selectedRange };
      if (selectedRange === 'custom') {
        if (from) params.from = from;
        if (to) params.to = to;
      }
      const res = await api.get('/partner/dashboard', { params });
      setData(res.data.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (range !== 'custom') {
      fetchDashboard(range);
    }
  }, [range, fetchDashboard]);

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    fetchDashboard('custom', customFrom, customTo);
  };

  if (loading && !data) return <div className="text-[#8B909A]">Loading partner dashboard...</div>;
  if (!data) return null;

  const activeRangeLabel =
    range === 'custom'
      ? customFrom || customTo
        ? `${customFrom || '...'} to ${customTo || 'Now'}`
        : 'Custom'
      : RANGE_OPTIONS.find((r) => r.key === range)?.label || 'All Time';

  const stats = [
    {
      label: range === 'today' ? "Today's Orders" : `Orders (${activeRangeLabel})`,
      value: range === 'today' ? data.todayOrders : data.filteredOrdersCount,
    },
    {
      label: `Total Sales (${activeRangeLabel})`,
      value: `₹${data.grossSales.toLocaleString('en-IN')}`,
      color: 'text-emerald-400',
    },
    { label: 'Pending Orders', value: data.pendingOrders, color: 'text-amber-400' },
    { label: 'Preparing Orders', value: data.preparingOrders, color: 'text-sky-400' },
    { label: 'Ready Orders', value: data.readyOrders, color: 'text-emerald-400' },
    { label: 'Delivered Orders', value: data.deliveredOrders },
    { label: 'Online Payments', value: `₹${data.onlineSales.toLocaleString('en-IN')}` },
    { label: 'COD Collections', value: `₹${data.codCollections.toLocaleString('en-IN')}` },
    { label: 'Platform Fees', value: `₹${data.totalPlatformFees.toLocaleString('en-IN')}` },
    {
      label: `Partner Earnings (${activeRangeLabel})`,
      value: `₹${data.partnerEarnings.toLocaleString('en-IN')}`,
      color: 'text-emerald-400',
    },
    { label: 'Available Balance', value: `₹${data.availableBalance.toLocaleString('en-IN')}`, color: 'text-emerald-400' },
    { label: 'Pending Settlement', value: `₹${data.pendingSettlement.toLocaleString('en-IN')}` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Partner Dashboard</h2>
          <p className="text-sm text-[#8B909A]">Real-time theatre canteen orders, collections, and earnings.</p>
        </div>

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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="bg-[#14161A] border border-white/10 rounded-xl p-4">
            <div className="text-xs text-[#8B909A] mb-1">{s.label}</div>
            <div className={`text-2xl font-bold ${s.color || 'text-[#F7F3EB]'}`}>{s.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
