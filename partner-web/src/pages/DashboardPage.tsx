import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface PartnerDashboard {
  todayOrders: number;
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
  recentWithdrawals: { _id: string; requestRef: string; amount: number; status: string }[];
}

export function DashboardPage() {
  const [data, setData] = useState<PartnerDashboard | null>(null);

  useEffect(() => {
    api.get('/partner/dashboard').then((res) => setData(res.data.data));
  }, []);

  if (!data) return <div className="text-[#8B909A]">Loading partner dashboard...</div>;

  const stats = [
    { label: "Today's Orders", value: data.todayOrders },
    { label: 'Total Sales', value: `₹${data.grossSales.toLocaleString('en-IN')}` },
    { label: 'Pending Orders', value: data.pendingOrders, color: 'text-amber-400' },
    { label: 'Preparing Orders', value: data.preparingOrders, color: 'text-sky-400' },
    { label: 'Ready Orders', value: data.readyOrders, color: 'text-emerald-400' },
    { label: 'Delivered Orders', value: data.deliveredOrders },
    { label: 'Online Payments', value: `₹${data.onlineSales.toLocaleString('en-IN')}` },
    { label: 'COD Collections', value: `₹${data.codCollections.toLocaleString('en-IN')}` },
    { label: 'Platform Fees', value: `₹${data.totalPlatformFees.toLocaleString('en-IN')}` },
    { label: 'Partner Earnings', value: `₹${data.partnerEarnings.toLocaleString('en-IN')}`, color: 'text-emerald-400' },
    { label: 'Available Balance', value: `₹${data.availableBalance.toLocaleString('en-IN')}`, color: 'text-emerald-400' },
    { label: 'Pending Settlement', value: `₹${data.pendingSettlement.toLocaleString('en-IN')}` },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Partner Dashboard</h2>
        <p className="text-sm text-[#8B909A]">Real-time theatre canteen orders, collections, and earnings.</p>
      </div>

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
