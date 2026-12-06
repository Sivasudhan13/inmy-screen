import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Activity } from 'lucide-react';

interface MonitoringData {
  totalPartners: number;
  activePartners: number;
  suspendedPartners: number;
  periodOrders: number;
  periodSales: number;
  periodPlatformFees: number;
  onlinePayments: number;
  codCollections: number;
  dailyChart: { _id: string; orders: number; sales: number }[];
}

interface PartnerPerf {
  partnerId: string;
  partnerCode?: string;
  name: string;
  status: string;
  theatresCount: number;
  activeQrCount: number;
  ordersCount: number;
  totalSales: number;
  platformFees: number;
}

interface TheatrePerf {
  _id: string;
  theatreName: string;
  ordersCount: number;
  totalSales: number;
  platformFees: number;
}

export function BusinessMonitoringPage() {
  const [range, setRange] = useState<'today' | 'yesterday' | '7d' | '30d'>('30d');
  const [partnerId, setPartnerId] = useState('');
  const [partners, setPartners] = useState<{ _id: string; name: string }[]>([]);
  const [data, setData] = useState<MonitoringData | null>(null);
  const [partnerPerf, setPartnerPerf] = useState<PartnerPerf[]>([]);
  const [theatrePerf, setTheatrePerf] = useState<TheatrePerf[]>([]);

  useEffect(() => {
    api.get('/admin/partners').then((res) => setPartners(res.data.data));
    api.get('/admin/partner-performance').then((res) => setPartnerPerf(res.data.data));
    api.get('/admin/theatre-performance').then((res) => setTheatrePerf(res.data.data));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ range });
    if (partnerId) params.set('partnerId', partnerId);
    api.get(`/admin/business-monitoring?${params.toString()}`).then((res) => setData(res.data.data));
  }, [range, partnerId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Activity className="w-6 h-6 text-[#C81E2B]" /> Daily Business Monitoring
          </h2>
          <p className="text-sm text-[#8B909A]">Monitor partner performance, theatre sales, payments, and platform fees.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['today', 'yesterday', '7d', '30d'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase ${
                range === r ? 'bg-[#C81E2B] text-white' : 'bg-[#14161A] border border-white/10 text-[#8B909A]'
              }`}
            >
              {r}
            </button>
          ))}
          <select
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            className="bg-[#14161A] border border-white/10 rounded-lg px-3 py-1.5 text-xs"
          >
            <option value="">All Partners</option>
            {partners.map((p) => (
              <option key={p._id} value={p._id}>{p.name}</option>
            ))}
          </select>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Active / Suspended Partners</div><div className="text-2xl font-bold text-emerald-400">{data.activePartners} <span className="text-rose-400 text-base">/ {data.suspendedPartners}</span></div></div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Period Orders</div><div className="text-2xl font-bold">{data.periodOrders}</div></div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Period Sales</div><div className="text-2xl font-bold">₹{data.periodSales.toLocaleString('en-IN')}</div></div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Online / COD</div><div className="text-lg font-bold">₹{data.onlinePayments} / ₹{data.codCollections}</div></div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
          <h3 className="font-bold mb-3">Partner Performance</h3>
          <div className="space-y-2">
            {partnerPerf.map((p) => (
              <div key={p.partnerId} className="p-3 rounded-lg bg-[#0B0C0E] flex justify-between items-center text-sm">
                <div>
                  <div className="font-semibold">{p.name} <span className="text-xs font-mono text-[#8B909A]">{p.partnerCode}</span></div>
                  <div className="text-xs text-[#8B909A]">{p.theatresCount} Theatres • {p.activeQrCount} Active QRs • {p.ordersCount} Orders</div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-emerald-400">₹{p.totalSales}</div>
                  <div className="text-[11px] text-[#8B909A]">Fees: ₹{p.platformFees}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
          <h3 className="font-bold mb-3">Theatre Performance</h3>
          <div className="space-y-2">
            {theatrePerf.map((t) => (
              <div key={t._id} className="p-3 rounded-lg bg-[#0B0C0E] flex justify-between items-center text-sm">
                <div>
                  <div className="font-semibold">{t.theatreName}</div>
                  <div className="text-xs text-[#8B909A]">{t.ordersCount} Orders</div>
                </div>
                <div className="text-right">
                  <div className="font-bold">₹{t.totalSales}</div>
                  <div className="text-[11px] text-[#8B909A]">Fees: ₹{t.platformFees}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
