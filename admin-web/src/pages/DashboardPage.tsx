import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Film, Monitor, Armchair, QrCode, ScanLine, Users, ShoppingBag, IndianRupee } from 'lucide-react';

interface DashboardMetrics {
  totalTheatres: number;
  totalScreens: number;
  totalSeats: number;
  totalGeneratedQr: number;
  activeQr: number;
  inactiveQr: number;
  revokedQr: number;
  qrPending: number;
  totalScans: number;
  totalCustomers: number;
  totalPartners: number;
  totalOrders: number;
  totalSales: number;
  totalPlatformFees: number;
  totalRefunds: number;
  partnerPayable: number;
  pendingSettlements: number;
  withdrawalRequests: number;
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/dashboard')
      .then((res) => setData(res.data.data))
      .catch((err) => setError(err?.response?.data?.error?.message || 'Failed to load dashboard metrics'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-[#8B909A]">Loading centralized platform metrics...</div>;
  if (error) return <div className="p-4 bg-[#C81E2B]/15 border border-[#C81E2B] rounded-xl">{error}</div>;
  if (!data) return null;

  const cards = [
    { label: 'Total Theatres', value: data.totalTheatres, icon: Film },
    { label: 'Total Screens', value: data.totalScreens, icon: Monitor },
    { label: 'Total Physical Seats', value: data.totalSeats, icon: Armchair },
    { label: 'Generated Seat QRs', value: data.totalGeneratedQr, icon: QrCode },
    { label: 'Active QRs', value: data.activeQr, icon: QrCode, accent: 'text-emerald-400' },
    { label: 'Inactive / Pending QRs', value: data.inactiveQr + data.qrPending, icon: QrCode, accent: 'text-amber-400' },
    { label: 'Total QR Scans', value: data.totalScans, icon: ScanLine },
    { label: 'Total Customers', value: data.totalCustomers, icon: Users },
    { label: 'Total Partners', value: data.totalPartners, icon: Users },
    { label: 'Total Orders', value: data.totalOrders, icon: ShoppingBag },
    { label: 'Gross Sales', value: `₹${data.totalSales.toLocaleString('en-IN')}`, icon: IndianRupee },
    { label: 'Platform Fees (₹1/order)', value: `₹${data.totalPlatformFees.toLocaleString('en-IN')}`, icon: IndianRupee, accent: 'text-emerald-400' },
    { label: 'Total Refunds', value: `₹${data.totalRefunds.toLocaleString('en-IN')}`, icon: IndianRupee, accent: 'text-rose-400' },
    { label: 'Partner Payable', value: `₹${data.partnerPayable.toLocaleString('en-IN')}`, icon: IndianRupee },
    { label: 'Pending Settlements', value: `₹${data.pendingSettlements.toLocaleString('en-IN')}`, icon: IndianRupee },
    { label: 'Withdrawal Requests', value: data.withdrawalRequests, icon: IndianRupee, accent: 'text-amber-400' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-[#F7F3EB]">Platform Overview</h2>
        <p className="text-sm text-[#8B909A]">Live metrics across all theatres, individual seat QR codes, orders, and financial ledgers.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-[#14161A] border border-white/10 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-[#8B909A]">{c.label}</span>
                <Icon className="w-4 h-4 text-[#C81E2B]" />
              </div>
              <div className={`text-2xl font-bold ${c.accent || 'text-[#F7F3EB]'}`}>{c.value}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
