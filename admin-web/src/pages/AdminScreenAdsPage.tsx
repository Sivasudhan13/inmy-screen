import React, { useEffect, useState } from 'react';
import { Megaphone, IndianRupee, Download, Building2, Film } from 'lucide-react';
import { api } from '../lib/api';

interface Totals {
  totalAdBookings: number;
  totalAdGross: number;
  totalAdAdminFees: number;
  totalAdPayableToTheatres: number;
  totalFoodPayableToTheatres: number;
  totalOverallPayable: number;
}

interface TheatreRow {
  theatreId: string;
  theatreName: string;
  theatreCode: string;
  city: string;
  foodGrossSales: number;
  foodPayableToTheatre: number;
  adBookingsCount: number;
  adGrossCollected: number;
  adAdminFeesAndGst: number;
  adPayableToTheatre: number;
  adCodCollectedAtTheatre: number;
  overallPayableToTheatre: number;
}

interface AdminAdBooking {
  _id: string;
  bookingRef: string;
  theatreNameSnapshot: string;
  rateCardTitleSnapshot: string;
  businessName: string;
  contactName: string;
  mobileNumber: string;
  durationSeconds: number;
  bookingPeriod: string;
  totalShows: number;
  baseAdPrice: number;
  convenienceFee: number;
  gstAmount: number;
  totalPayable: number;
  videoFileName: string;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
}

export function AdminScreenAdsPage() {
  const [totals, setTotals] = useState<Totals | null>(null);
  const [rows, setRows] = useState<TheatreRow[]>([]);
  const [bookings, setBookings] = useState<AdminAdBooking[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/ads/admin/dashboard')
      .then((res) => {
        setTotals(res.data.data.totals);
        setRows(res.data.data.theatreBreakdown || []);
        setBookings(res.data.data.bookings || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const downloadVideo = async (b: AdminAdBooking) => {
    const res = await api.get(`/ads/admin/bookings/${b._id}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = b.videoFileName || `${b.bookingRef}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  if (loading) return <div className="text-sm text-[#8B909A]">Loading Screen Ads &amp; Theatre Payouts...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Megaphone className="w-6 h-6 text-[#C81E2B]" /> Screen Ads &amp; Theatre Payouts
        </h1>
        <p className="text-sm text-[#8B909A]">
          Track theatre-wise ad revenue, platform fees + GST, ad-only payouts, and overall payouts (Food + Ads).
        </p>
      </div>

      {totals && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
            <div className="text-xs text-[#8B909A]">Ad Gross Collected ({totals.totalAdBookings} ads)</div>
            <div className="text-2xl font-black mt-1">₹{totals.totalAdGross.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
          </div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
            <div className="text-xs text-[#8B909A]">Admin Ad Fees + GST Earned</div>
            <div className="text-2xl font-black text-emerald-400 mt-1">₹{totals.totalAdAdminFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
          </div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
            <div className="text-xs text-[#8B909A]">Payable to Theatres (Ads Only)</div>
            <div className="text-2xl font-black text-amber-400 mt-1">₹{totals.totalAdPayableToTheatres.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
          </div>
          <div className="bg-[#14161A] border border-[#C81E2B]/40 rounded-xl p-5">
            <div className="text-xs text-[#8B909A] flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5 text-[#C81E2B]" /> Overall Payable (Food + Ads)
            </div>
            <div className="text-2xl font-black text-[#F7F3EB] mt-1">₹{totals.totalOverallPayable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
          </div>
        </div>
      )}

      {/* Theatre-wise Breakdown */}
      <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="text-sm font-bold flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#C81E2B]" /> Theatre-wise Ad &amp; Overall Payout Breakdown
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[#8B909A] border-b border-white/10">
              <tr>
                <th className="py-2.5 text-left">Theatre</th>
                <th className="py-2.5 text-right">Food Payable</th>
                <th className="py-2.5 text-right">Ads</th>
                <th className="py-2.5 text-right">Ad Gross</th>
                <th className="py-2.5 text-right">Admin Fee+GST</th>
                <th className="py-2.5 text-right text-amber-400">Ads-Only Payable</th>
                <th className="py-2.5 text-right text-emerald-400">Overall Payable (Food+Ads)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rows.map((r) => (
                <tr key={r.theatreId}>
                  <td className="py-3">
                    <div className="font-bold text-[#F7F3EB]">{r.theatreName}</div>
                    <div className="text-[11px] text-[#8B909A]">{r.theatreCode} • {r.city}</div>
                  </td>
                  <td className="py-3 text-right">₹{r.foodPayableToTheatre.toFixed(2)}</td>
                  <td className="py-3 text-right">{r.adBookingsCount}</td>
                  <td className="py-3 text-right">₹{r.adGrossCollected.toFixed(2)}</td>
                  <td className="py-3 text-right">₹{r.adAdminFeesAndGst.toFixed(2)}</td>
                  <td className="py-3 text-right font-bold text-amber-400">₹{r.adPayableToTheatre.toFixed(2)}</td>
                  <td className="py-3 text-right font-black text-emerald-400">₹{r.overallPayableToTheatre.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Ad Bookings */}
      <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-3">
        <div className="text-sm font-bold flex items-center gap-2">
          <Film className="w-4 h-4 text-[#C81E2B]" /> All Screen Ad Bookings ({bookings.length})
        </div>
        {bookings.length === 0 ? (
          <div className="text-xs text-[#8B909A]">No ad bookings recorded yet.</div>
        ) : (
          <div className="space-y-2.5">
            {bookings.map((b) => (
              <div key={b._id} className="bg-[#0B0C0E] border border-white/10 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold">{b.bookingRef} • {b.businessName} ({b.theatreNameSnapshot})</div>
                  <div className="text-[#8B909A] mt-0.5">
                    {b.durationSeconds}s • {b.bookingPeriod.toUpperCase()} ({b.totalShows} shows) • {b.paymentMethod.toUpperCase()} ({b.paymentStatus.toUpperCase()})
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="font-bold">Gross: ₹{b.totalPayable.toFixed(2)}</div>
                    <div className="text-[11px] text-amber-400">Theatre Share: ₹{b.baseAdPrice.toFixed(2)}</div>
                  </div>
                  <button
                    onClick={() => downloadVideo(b)}
                    className="px-3 py-1.5 rounded-lg bg-[#C81E2B] text-white font-bold flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Video
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
