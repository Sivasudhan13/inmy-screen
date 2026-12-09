import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { Film, Monitor, Armchair, QrCode, ScanLine, Users, ShoppingBag, IndianRupee, MapPin, ArrowRight } from 'lucide-react';

interface RegisteredTheatre {
  _id: string;
  name: string;
  theatreCode: string;
  city: string;
  state?: string;
  ownerName?: string;
  contactNumber?: string;
  status: string;
}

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
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardMetrics | null>(null);
  const [theatres, setTheatres] = useState<RegisteredTheatre[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/admin/dashboard'), api.get('/admin/theatres')])
      .then(([dashRes, thRes]) => {
        setData(dashRes.data.data);
        setTheatres(thRes.data.data || []);
      })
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
    { label: 'Platform & Convenience Fees', value: `₹${data.totalPlatformFees.toLocaleString('en-IN')}`, icon: IndianRupee, accent: 'text-emerald-400' },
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

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-[#F7F3EB]">Registered Theatres ({theatres.length})</h3>
            <p className="text-xs text-[#8B909A]">Click any theatre to open its sales analytics, COD vs Online profit breakdown, and settlement profile.</p>
          </div>
        </div>

        {theatres.length === 0 ? (
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-6 text-sm text-[#8B909A]">
            No theatres registered yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {theatres.map((t) => (
              <button
                key={t._id}
                type="button"
                onClick={() => navigate(`/theatres/${t._id}/profile`)}
                className="text-left bg-[#14161A] hover:bg-[#1A1D23] border border-white/10 hover:border-[#C81E2B]/60 rounded-xl p-4 transition group"
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <h4 className="font-semibold text-[#F7F3EB] group-hover:text-white">{t.name}</h4>
                    <span className="text-xs font-mono text-[#8B909A]">{t.theatreCode}</span>
                  </div>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                      t.status === 'active'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-amber-500/15 text-amber-400'
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#8B909A] mb-3">
                  <MapPin className="w-3.5 h-3.5 text-[#C81E2B]" />
                  <span>{t.city}{t.state ? `, ${t.state}` : ''}</span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                  <span className="text-[#8B909A] truncate">{t.ownerName || 'Theatre Partner'}</span>
                  <span className="inline-flex items-center gap-1 text-[#C81E2B] font-medium group-hover:translate-x-0.5 transition-transform">
                    View Profile <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
