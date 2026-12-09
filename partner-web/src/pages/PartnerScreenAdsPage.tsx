import React, { useEffect, useMemo, useState } from 'react';
import { Megaphone, Plus, Trash2, Download, Video, CheckCircle2, Clock, IndianRupee, Play, X } from 'lucide-react';
import { api } from '../lib/api';
import { calculateDynamicFees } from '../utils/feePricing';

interface TheatreItem {
  _id: string;
  name: string;
  city?: string;
}

interface RateCard {
  _id: string;
  theatreId: string;
  title: string;
  description?: string;
  contactPhone?: string;
  pricePerShow10s: number;
  showsPerDay: number;
  durationPrices?: Record<string, number>;
  isActive: boolean;
}

interface AdBookingItem {
  _id: string;
  bookingRef: string;
  theatreNameSnapshot: string;
  rateCardTitleSnapshot: string;
  businessName: string;
  contactName: string;
  mobileNumber: string;
  durationSeconds: number;
  bookingPeriod: string;
  showMode: string;
  numberOfScreens: number;
  totalShows: number;
  baseAdPrice: number;
  totalPayable: number;
  videoFileName: string;
  videoSizeBytes: number;
  paymentMethod?: string;
  paymentStatus: string;
  status: string;
  createdAt: string;
}

interface AdSummary {
  totalBookings: number;
  paidOnlineBookings: number;
  codBookings: number;
  grossCollected: number;
  partnerAdProfit: number;
  platformAndGstFees: number;
  onlineAdRevenue: number;
  onlinePayableToPartner: number;
  codCollectedAtTheatre: number;
}

export function PartnerScreenAdsPage() {
  const [tab, setTab] = useState<'cards' | 'bookings'>('cards');
  const [theatres, setTheatres] = useState<TheatreItem[]>([]);
  const [cards, setCards] = useState<RateCard[]>([]);
  const [bookings, setBookings] = useState<AdBookingItem[]>([]);
  const [summary, setSummary] = useState<AdSummary | null>(null);
  const [previewVideo, setPreviewVideo] = useState<{ title: string; url: string } | null>(null);
  const [theatreId, setTheatreId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [pricePerShow10s, setPricePerShow10s] = useState('90');
  const [showsPerDay, setShowsPerDay] = useState('4');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadAll = async () => {
    setErrorMsg('');
    const [tRes, cRes, bRes, sRes] = await Promise.allSettled([
      api.get('/partner/theatres'),
      api.get('/ads/partner/cards'),
      api.get('/ads/partner/bookings'),
      api.get('/ads/partner/summary'),
    ]);

    if (tRes.status === 'fulfilled') {
      const rawT = tRes.value.data?.data;
      const tList = (Array.isArray(rawT?.theatres) ? rawT.theatres : Array.isArray(rawT) ? rawT : []) as TheatreItem[];
      setTheatres(tList);
      if (!theatreId && tList.length > 0) setTheatreId(tList[0]._id);
    }

    if (cRes.status === 'fulfilled') {
      const rawC = cRes.value.data?.data;
      setCards(Array.isArray(rawC) ? rawC : []);
    } else {
      setErrorMsg('Unable to load ad rate cards. Please ensure the backend server is restarted.');
    }

    if (bRes.status === 'fulfilled') {
      const rawB = bRes.value.data?.data;
      setBookings(Array.isArray(rawB) ? rawB : []);
    }

    if (sRes.status === 'fulfilled') {
      setSummary(sRes.value.data?.data || null);
    }
  };

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!theatreId || !title.trim()) return;
    setSaving(true);
    try {
      await api.post('/ads/partner/cards', {
        theatreId,
        title: title.trim(),
        description: description.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        pricePerShow10s: Number(pricePerShow10s) || 90,
        showsPerDay: Number(showsPerDay) || 4,
        isActive: true,
      });
      setTitle('');
      setDescription('');
      setContactPhone('');
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (card: RateCard) => {
    await api.patch(`/ads/partner/cards/${card._id}`, { isActive: !card.isActive });
    await loadAll();
  };

  const deleteCard = async (cardId: string) => {
    await api.delete(`/ads/partner/cards/${cardId}`);
    await loadAll();
  };

  const downloadVideo = async (b: AdBookingItem) => {
    const res = await api.get(`/ads/partner/bookings/${b._id}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = b.videoFileName || `${b.bookingRef}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const watchVideo = async (b: AdBookingItem) => {
    const res = await api.get(`/ads/partner/bookings/${b._id}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'video/mp4' }));
    setPreviewVideo({ title: `${b.bookingRef} • ${b.businessName} (${b.durationSeconds}s)`, url });
  };

  const perShowNum = Number(pricePerShow10s) || 0;
  const showsNum = Number(showsPerDay) || 4;
  const weeklyEst = (perShowNum * showsNum * 7).toFixed(2);
  const weeklyFees = useMemo(
    () => calculateDynamicFees(perShowNum * showsNum * 7),
    [perShowNum, showsNum]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Megaphone className="w-6 h-6 text-[#C81E2B]" /> Theatre Screen Advertising
          </h1>
          <p className="text-sm text-[#8B909A]">
            Create your theatre&apos;s per-show ad rate cards and download customer-uploaded ad videos.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setTab('cards')}
            className={`px-4 py-2 rounded-lg text-xs font-bold ${
              tab === 'cards' ? 'bg-[#C81E2B] text-white' : 'bg-[#14161A] text-[#8B909A] border border-white/10'
            }`}
          >
            Ad Rate Cards ({cards.length})
          </button>
          <button
            onClick={() => setTab('bookings')}
            className={`px-4 py-2 rounded-lg text-xs font-bold ${
              tab === 'bookings' ? 'bg-[#C81E2B] text-white' : 'bg-[#14161A] text-[#8B909A] border border-white/10'
            }`}
          >
            Bookings &amp; Videos ({bookings.length})
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#C81E2B]/15 border border-[#C81E2B] text-xs text-[#F7F3EB]">
          {errorMsg}
        </div>
      )}

      {/* Partner Ad Profit Dashboard */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
            <div className="text-xs text-[#8B909A] flex items-center gap-1">
              <IndianRupee className="w-3.5 h-3.5 text-emerald-400" /> Total Ad Profit
            </div>
            <div className="text-xl font-black text-emerald-400 mt-1">
              ₹{summary.partnerAdProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-[#8B909A] mt-0.5">{summary.totalBookings} ad bookings</div>
          </div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
            <div className="text-xs text-[#8B909A]">Online Payout Receivable</div>
            <div className="text-xl font-black text-[#F7F3EB] mt-1">
              ₹{summary.onlinePayableToPartner.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-[#8B909A] mt-0.5">{summary.paidOnlineBookings} paid online</div>
          </div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
            <div className="text-xs text-[#8B909A]">COD Collected at Theatre</div>
            <div className="text-xl font-black text-amber-400 mt-1">
              ₹{summary.codCollectedAtTheatre.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-[#8B909A] mt-0.5">{summary.codBookings} COD bookings</div>
          </div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4">
            <div className="text-xs text-[#8B909A]">Platform Fees &amp; GST</div>
            <div className="text-xl font-black text-[#8B909A] mt-1">
              ₹{summary.platformAndGstFees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-[#8B909A] mt-0.5">Gross: ₹{summary.grossCollected.toLocaleString('en-IN')}</div>
          </div>
        </div>
      )}

      {tab === 'cards' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Create Rate Card Form */}
          <form onSubmit={handleCreateCard} className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="text-sm font-bold flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#C81E2B]" /> Create Ad Rate Card
            </div>
            <div>
              <label className="block text-xs text-[#8B909A] mb-1">Theatre</label>
              <select
                value={theatreId}
                onChange={(e) => setTheatreId(e.target.value)}
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
              >
                {theatres.map((t) => (
                  <option key={t._id} value={t._id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#8B909A] mb-1">Card Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Screen 1 Interval Ad Package"
                required
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[#8B909A] mb-1">Enquiry Phone Number (for advertisers)</label>
              <input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="e.g. +91 98765 43210"
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[#8B909A] mb-1">Description (optional)</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Displayed to advertisers on your theatre card"
                rows={2}
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#8B909A] mb-1">10s Price / Show (₹)</label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={pricePerShow10s}
                  onChange={(e) => setPricePerShow10s(e.target.value)}
                  className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[#8B909A] mb-1">Shows / Day</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={showsPerDay}
                  onChange={(e) => setShowsPerDay(e.target.value)}
                  className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="bg-[#0B0C0E] border border-white/10 rounded-lg p-3 text-xs text-[#8B909A]">
              Weekly 10s Base Estimate ({showsNum * 7} shows):{' '}
              <span className="text-[#F7F3EB] font-bold">₹{weeklyEst}</span>
              <div className="text-[11px] mt-1">15s, 20s, 30s, 60s scale proportionally from 10s rate.</div>
              {weeklyFees.basePrice > 0 && (
                <div className="mt-2 pt-2 border-t border-white/10 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#8B909A]">Customer Fee Breakdown (weekly 10s)</div>
                  <div className="flex justify-between">
                    <span>Transaction Fee (7%)</span>
                    <span>₹{weeklyFees.transactionFee.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform Fee (1%)</span>
                    <span>₹{weeklyFees.platformFee.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Infrastructure Fee</span>
                    <span>₹{weeklyFees.infrastructureFee.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Application Fee + GST (1% + 18%)</span>
                    <span>₹{weeklyFees.applicationFeeWithGst.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total GST (18%)</span>
                    <span>₹{weeklyFees.gstAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-white/10 pt-1 mt-1 text-[#F7F3EB]">
                    <span>Customer Pays</span>
                    <span className="text-emerald-400">₹{weeklyFees.totalAmount.toFixed(2)}</span>
                  </div>
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[#C81E2B] hover:bg-[#b01824] text-white text-sm font-bold"
            >
              {saving ? 'Saving...' : 'Save Rate Card'}
            </button>
          </form>

          {/* Existing Rate Cards */}
          <div className="lg:col-span-2 space-y-3">
            {cards.length === 0 ? (
              <div className="bg-[#14161A] border border-white/10 rounded-xl p-8 text-center text-sm text-[#8B909A]">
                No ad rate cards created yet. Create your first card on the left so customers can book screen ads at your theatre.
              </div>
            ) : (
              cards.map((c) => (
                <div key={c._id} className="bg-[#14161A] border border-white/10 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base">{c.title}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${c.isActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-white/10 text-[#8B909A]'}`}>
                        {c.isActive ? 'ACTIVE' : 'PAUSED'}
                      </span>
                    </div>
                    {c.description && <p className="text-xs text-[#8B909A] mt-1">{c.description}</p>}
                    {c.contactPhone && <p className="text-xs text-[#8B909A] mt-1">Enquiry Phone: <strong className="text-[#F7F3EB]">{c.contactPhone}</strong></p>}
                    <div className="text-xs text-[#8B909A] mt-2">
                      10s Rate: <strong className="text-[#F7F3EB]">₹{c.pricePerShow10s}/show</strong> • {c.showsPerDay} shows/day • Weekly 10s: <strong className="text-emerald-400">₹{(c.pricePerShow10s * c.showsPerDay * 7).toFixed(2)}</strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => toggleActive(c)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B0C0E] border border-white/10 text-xs font-semibold"
                    >
                      {c.isActive ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      onClick={() => deleteCard(c._id)}
                      className="p-2 rounded-lg bg-[#0B0C0E] border border-white/10 text-[#8B909A] hover:text-[#C81E2B]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.length === 0 ? (
            <div className="bg-[#14161A] border border-white/10 rounded-xl p-8 text-center text-sm text-[#8B909A]">
              No screen ad bookings yet.
            </div>
          ) : (
            bookings.map((b) => (
              <div key={b._id} className="bg-[#14161A] border border-white/10 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{b.bookingRef}</span>
                    <span className="text-xs text-[#8B909A]">• {b.businessName}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 ${
                      b.paymentStatus === 'paid' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                    }`}>
                      {b.paymentStatus === 'paid' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      {b.paymentStatus.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-xs text-[#8B909A]">
                    {b.rateCardTitleSnapshot} • {b.durationSeconds}s • {b.bookingPeriod.toUpperCase()} ({b.totalShows} shows, {b.numberOfScreens} screen{b.numberOfScreens > 1 ? 's' : ''})
                  </div>
                  <div className="text-xs text-[#8B909A]">
                    Contact: {b.contactName} ({b.mobileNumber}) • Ad Price: <strong className="text-[#F7F3EB]">₹{b.baseAdPrice.toFixed(2)}</strong> • Customer Paid: ₹{b.totalPayable.toFixed(2)}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right text-xs text-[#8B909A]">
                    <div className="flex items-center gap-1 text-[#F7F3EB] font-medium">
                      <Video className="w-3.5 h-3.5 text-[#C81E2B]" /> {b.videoFileName}
                    </div>
                    <div>{(b.videoSizeBytes / (1024 * 1024)).toFixed(2)} MB</div>
                  </div>
                  <button
                    onClick={() => watchVideo(b)}
                    className="px-3 py-2 rounded-lg bg-[#0B0C0E] border border-white/15 hover:border-white/30 text-[#F7F3EB] text-xs font-bold flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 text-emerald-400" /> Watch
                  </button>
                  <button
                    onClick={() => downloadVideo(b)}
                    className="px-3.5 py-2 rounded-lg bg-[#C81E2B] hover:bg-[#b01824] text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {previewVideo && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#14161A] border border-white/15 rounded-2xl max-w-2xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">{previewVideo.title}</div>
              <button
                onClick={() => {
                  window.URL.revokeObjectURL(previewVideo.url);
                  setPreviewVideo(null);
                }}
                className="p-1.5 rounded-lg bg-[#0B0C0E] text-[#8B909A] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video src={previewVideo.url} controls autoPlay className="w-full rounded-xl max-h-[65vh] bg-black" />
          </div>
        </div>
      )}
    </div>
  );
}
