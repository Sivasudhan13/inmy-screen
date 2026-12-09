import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Megaphone,
  Clock,
  Monitor,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Upload,
  Video,
  Building2,
  CreditCard,
  Banknote,
  Phone,
  Download,
  Printer,
  Share2,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import { api, downloadPdfBlob, resolveMediaUrl } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { CustomerHeader } from '../components/CustomerHeader';
import { CustomerFooter } from '../components/CustomerFooter';

type DurationSeconds = 10 | 15 | 20 | 30 | 60;
type BookingPeriod = 'day' | 'week' | 'month';
type ShowMode = 'all_shows' | 'single_show';

interface PartnerRateCard {
  _id: string;
  title: string;
  description?: string;
  contactPhone?: string;
  pricePerShow10s: number;
  showsPerDay: number;
  durationPrices?: Record<string, number>;
}

interface ConfirmedBooking {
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
  numberOfScreens: number;
  baseAdPrice: number;
  convenienceFee: number;
  gstAmount: number;
  totalPayable: number;
  videoFileName: string;
  paymentMethod: 'online' | 'cod';
  paymentStatus: string;
  status: string;
  createdAt: string;
}

const DURATIONS: { sec: DurationSeconds; label: string; maxMb: number }[] = [
  { sec: 10, label: '10 sec', maxMb: 15 },
  { sec: 15, label: '15 sec', maxMb: 25 },
  { sec: 20, label: '20 sec', maxMb: 35 },
  { sec: 30, label: '30 sec', maxMb: 50 },
  { sec: 60, label: '60 sec', maxMb: 100 },
];

const r2 = (n: number) => Number(n.toFixed(2));

export function ScreenAdvertisingPage() {
  const { verifiedSeat, user } = useSession();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [theatreInfo, setTheatreInfo] = useState<{ id: string; name: string } | null>(
    verifiedSeat ? { id: verifiedSeat.theatre.id, name: verifiedSeat.theatre.name } : null
  );
  const [cards, setCards] = useState<PartnerRateCard[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
  const [selectedCardId, setSelectedCardId] = useState('');

  // Step 1: Schedule
  const [duration, setDuration] = useState<DurationSeconds>(10);
  const [period, setPeriod] = useState<BookingPeriod>('week');
  const [showMode, setShowMode] = useState<ShowMode>('all_shows');
  const [screens, setScreens] = useState(1);

  // Step 3: Video Upload
  const [uploading, setUploading] = useState(false);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [uploadedVideo, setUploadedVideo] = useState<{
    videoUrl: string;
    videoFileName: string;
    videoSizeBytes: number;
  } | null>(null);

  // Step 3: Business Details
  const [businessName, setBusinessName] = useState('');
  const [contactName, setContactName] = useState(user?.fullName || '');
  const [mobileNumber, setMobileNumber] = useState(user?.mobileNumber || '');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');

  // Step 4: Payment & Summary
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'cod'>('online');
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState<ConfirmedBooking | null>(null);

  useEffect(() => {
    let active = true;
    const loadTheatreAndCards = async () => {
      setLoadingCards(true);
      try {
        let tId = verifiedSeat?.theatre.id;
        let tName = verifiedSeat?.theatre.name;
        if (!tId) {
          const demo = await api.get('/qr/demo-seat');
          tId = demo.data.data.theatre.id;
          tName = demo.data.data.theatre.name;
        }
        if (active && tId && tName) {
          setTheatreInfo({ id: tId, name: tName });
          const res = await api.get(`/ads/theatre/${tId}/cards`);
          const list = (res.data.data.cards || []) as PartnerRateCard[];
          setCards(list);
          if (list.length > 0) setSelectedCardId(list[0]._id);
        }
      } catch {
        // handled via empty cards UI
      } finally {
        if (active) setLoadingCards(false);
      }
    };
    loadTheatreAndCards();
    return () => {
      active = false;
    };
  }, [verifiedSeat]);

  const selectedCard = useMemo(
    () => cards.find((c) => c._id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId]
  );

  const maxVideoMb = useMemo(
    () => DURATIONS.find((d) => d.sec === duration)?.maxMb || 15,
    [duration]
  );

  const quote = useMemo(() => {
    if (!selectedCard) return null;
    const days = period === 'day' ? 1 : period === 'month' ? 28 : 7;
    const showsPerDay = showMode === 'single_show' ? 1 : selectedCard.showsPerDay || 4;
    const totalShows = days * showsPerDay * screens;

    const customPerShow = selectedCard.durationPrices?.[String(duration)];
    const perShowRate =
      typeof customPerShow === 'number' && customPerShow > 0
        ? r2(customPerShow)
        : r2(selectedCard.pricePerShow10s * (duration / 10));

    const baseAdPrice = r2(perShowRate * totalShows);
    const transactionFee = r2(baseAdPrice * 0.07);
    const platformFee = r2(baseAdPrice * 0.01);
    const infrastructureFee = 6;
    const applicationFee = r2(baseAdPrice * 0.01);
    const applicationFeeGst = r2(applicationFee * 0.18);
    const convenienceFee = r2(transactionFee + platformFee + infrastructureFee + applicationFee);
    const convenienceFeeGst = r2(convenienceFee * 0.18);
    const gstAmount = r2(convenienceFeeGst + applicationFeeGst);
    const totalPayable = r2(baseAdPrice + convenienceFee + gstAmount);

    return {
      totalShows,
      perShowRate,
      baseAdPrice,
      transactionFee,
      platformFee,
      infrastructureFee,
      applicationFeeWithGst: r2(applicationFee + applicationFeeGst),
      convenienceFee,
      convenienceFeeGst,
      gstAmount,
      totalPayable,
    };
  }, [selectedCard, duration, period, showMode, screens]);

  const handleVideoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');

    const maxBytes = maxVideoMb * 1024 * 1024;
    if (file.size > maxBytes) {
      setErrorMsg(`Video size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds ${maxVideoMb} MB limit for ${duration}s ad.`);
      return;
    }

    const formData = new FormData();
    formData.append('durationSeconds', String(duration));
    formData.append('businessName', businessName.trim());
    formData.append('theatreName', theatreInfo?.name || '');
    formData.append('video', file);

    setUploading(true);
    const localObjUrl = URL.createObjectURL(file);
    try {
      const res = await api.post('/ads/upload-video', formData, {
        timeout: 120000,
      });
      setUploadedVideo(res.data.data);
      setVideoPreviewUrl(localObjUrl || resolveMediaUrl(res.data.data.videoUrl) || null);
    } catch (err: unknown) {
      URL.revokeObjectURL(localObjUrl);
      const msg = (err as { response?: { data?: { error?: { message?: string } } }; message?: string })?.response?.data?.error?.message
        || (err as { message?: string })?.message;
      setErrorMsg(msg || 'Video upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleNext = () => {
    setErrorMsg('');
    if (step === 1) {
      if (!selectedCard) {
        setErrorMsg('No active ad package available for this theatre yet.');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (businessName.trim().length < 2 || contactName.trim().length < 2 || mobileNumber.replace(/\D/g, '').length < 10) {
        setErrorMsg('Please enter valid business name, contact person, and 10-digit mobile number.');
        return;
      }
      if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setErrorMsg('Please enter a valid email address or leave it blank.');
        return;
      }
      setStep(3);
    } else if (step === 3) {
      if (!uploadedVideo) {
        setErrorMsg('Please upload your advertisement video to continue.');
        return;
      }
      setStep(4);
    }
  };

  const handlePayNow = async () => {
    if (!theatreInfo || !selectedCard || !uploadedVideo || !quote) return;
    setErrorMsg('');
    setProcessing(true);
    try {
      const res = await api.post('/ads/bookings', {
        theatreId: theatreInfo.id,
        rateCardId: selectedCard._id,
        durationSeconds: duration,
        bookingPeriod: period,
        showMode,
        numberOfScreens: screens,
        businessName: businessName.trim(),
        contactName: contactName.trim(),
        mobileNumber: mobileNumber.trim(),
        email: email.trim() || undefined,
        notes: notes.trim() || undefined,
        videoUrl: uploadedVideo.videoUrl,
        videoFileName: uploadedVideo.videoFileName,
        videoSizeBytes: uploadedVideo.videoSizeBytes,
        paymentMethod,
      });

      const { booking, payment } = res.data.data;

      if (paymentMethod === 'cod' || !payment) {
        setConfirmedBooking(booking);
      } else if (window.Razorpay && payment.keyId && payment.keyId !== 'rzp_test_dev') {
        const rzp = new window.Razorpay({
          key: payment.keyId,
          amount: payment.amount,
          currency: payment.currency,
          name: 'IN MY SCREEN',
          description: `Screen Ad - ${theatreInfo.name}`,
          order_id: payment.razorpayOrderId,
          handler: async (response: { razorpay_payment_id: string; razorpay_signature: string }) => {
            const vRes = await api.post(`/ads/bookings/${booking._id}/verify-payment`, {
              razorpayOrderId: payment.razorpayOrderId,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            setConfirmedBooking(vRes.data.data);
          },
          theme: { color: '#E53935' },
        });
        rzp.open();
      } else {
        const vRes = await api.post(`/ads/bookings/${booking._id}/verify-payment`, {
          razorpayOrderId: payment.razorpayOrderId,
          razorpayPaymentId: `pay_dev_${Date.now()}`,
          razorpaySignature: 'dev_sig',
        });
        setConfirmedBooking(vRes.data.data);
      }
    } catch (err: unknown) {
      const apiErr = (err as {
        response?: { data?: { error?: { message?: string; details?: { path: string; message: string }[] } } };
      })?.response?.data?.error;
      const detailsText = apiErr?.details?.map((d) => `${d.path}: ${d.message}`).join(', ');
      setErrorMsg(detailsText ? `${apiErr?.message || 'Error'} (${detailsText})` : apiErr?.message || 'Payment failed. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] pb-24">
      <CustomerHeader />

      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#E53935] bg-[#E53935]/10 border border-[#E53935]/30 px-2.5 py-1 rounded-full mb-2">
              <Megaphone className="w-3.5 h-3.5" /> {theatreInfo ? theatreInfo.name : 'Theatre Screen Ads'}
            </div>
            <h1 className="text-2xl font-black">Book Theatre Screen Ad</h1>
          </div>
          <Link to="/menu" className="text-xs text-[#E53935] font-semibold flex items-center gap-1 shrink-0">
            <ArrowLeft className="w-3.5 h-3.5" /> Menu
          </Link>
        </div>

        {/* Stepper */}
        {!confirmedBooking && (
          <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-bold">
            {['1. Package', '2. Business', '3. Upload Video', '4. Payment'].map((label, idx) => {
              const s = (idx + 1) as 1 | 2 | 3 | 4;
              return (
                <div
                  key={label}
                  className={`py-2 px-1 rounded-xl border ${
                    step === s
                      ? 'bg-[#E53935] text-white border-[#E53935]'
                      : step > s
                      ? 'bg-[#16834A]/20 text-[#16834A] border-[#16834A]/40'
                      : 'bg-[#151515] text-[#777777] border-white/10'
                  }`}
                >
                  {label}
                </div>
              );
            })}
          </div>
        )}

        {confirmedBooking ? (
          <div className="space-y-4">
            <div className="bg-white text-[#202020] rounded-2xl p-6 space-y-4 shadow-xl">
              <div className="flex items-start justify-between border-b border-black/10 pb-3">
                <div>
                  <div className="text-lg font-black text-[#E53935]">IN MY SCREEN</div>
                  <div className="text-xs text-[#777777]">Theatre Screen Advertising Bill</div>
                </div>
                <div className="text-right text-xs">
                  <div className="font-bold">{confirmedBooking.bookingRef}</div>
                  <div className="text-[#777777]">{new Date(confirmedBooking.createdAt).toLocaleString()}</div>
                </div>
              </div>

              <div className="text-xs space-y-1">
                <div className="font-bold text-sm">{confirmedBooking.theatreNameSnapshot}</div>
                <div>{confirmedBooking.rateCardTitleSnapshot} • {confirmedBooking.durationSeconds}s Ad</div>
                <div className="text-[#777777]">
                  {confirmedBooking.bookingPeriod.toUpperCase()} • {confirmedBooking.totalShows} shows ({confirmedBooking.numberOfScreens} screen{confirmedBooking.numberOfScreens > 1 ? 's' : ''})
                </div>
                <div className="text-[#777777]">
                  Business: {confirmedBooking.businessName} ({confirmedBooking.contactName} • {confirmedBooking.mobileNumber})
                </div>
                <div className="text-[#777777]">Video: {confirmedBooking.videoFileName}</div>
              </div>

              <div className="border-t border-b border-black/10 py-3 space-y-1.5 text-xs">
                <div className="flex justify-between"><span>Ad Package Price</span><span>₹{confirmedBooking.baseAdPrice.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>Convenience Fee</span><span>₹{confirmedBooking.convenienceFee.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>GST</span><span>₹{confirmedBooking.gstAmount.toFixed(2)}</span></div>
                <div className="flex justify-between text-base font-black pt-2 border-t border-black/10">
                  <span>Total Payable</span>
                  <span>₹{confirmedBooking.totalPayable.toFixed(2)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#777777]">
                <span>Payment: {confirmedBooking.paymentMethod.toUpperCase()} ({confirmedBooking.paymentStatus.toUpperCase()})</span>
                <span className="text-[#16834A] font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {confirmedBooking.status.toUpperCase()}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1 print:hidden">
                <button
                  type="button"
                  onClick={() => downloadPdfBlob(`/ads/bookings/${confirmedBooking._id}/invoice-pdf`, `${confirmedBooking.bookingRef}.pdf`)}
                  className="flex-1 py-2.5 rounded-xl bg-[#E53935] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2.5 rounded-xl bg-[#151515] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / Screenshot
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const text = `IN MY SCREEN Ad Booking ${confirmedBooking.bookingRef} - ${confirmedBooking.theatreNameSnapshot} - Total: ₹${confirmedBooking.totalPayable.toFixed(2)}`;
                    if (navigator.share) {
                      navigator.share({ title: `Ad Bill ${confirmedBooking.bookingRef}`, text, url: window.location.href });
                    } else {
                      navigator.clipboard?.writeText(text);
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl bg-black/10 text-[#202020] text-xs font-bold flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>
              </div>
            </div>

            <Link to="/menu" className="block text-center py-3 rounded-xl bg-[#151515] border border-white/10 text-xs font-bold">
              Back to Menu
            </Link>
          </div>
        ) : loadingCards ? (
          <div className="bg-[#151515] border border-white/10 rounded-2xl p-8 text-center text-sm text-[#777777]">
            Loading theatre ad packages...
          </div>
        ) : cards.length === 0 ? (
          <div className="bg-[#151515] border border-white/10 rounded-2xl p-8 text-center space-y-2">
            <div className="text-sm font-bold">No Ad Packages Published Yet</div>
            <p className="text-xs text-[#777777]">
              {theatreInfo?.name} has not created a screen advertising rate card yet.
            </p>
          </div>
        ) : (
          <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 space-y-5">
            {/* STEP 1: Partner Card & Schedule */}
            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-bold uppercase text-[#777777] mb-2">Available Theatre Ad Packages</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {cards.map((c) => (
                      <button
                        key={c._id}
                        type="button"
                        onClick={() => setSelectedCardId(c._id)}
                        className={`text-left p-4 rounded-xl border transition ${
                          selectedCard?._id === c._id
                            ? 'bg-[#E53935]/15 border-[#E53935]'
                            : 'bg-[#0B0B0B] border-white/10'
                        }`}
                      >
                        <div className="font-bold text-sm">{c.title}</div>
                        <div className="text-xs font-semibold text-[#E53935] mt-1">
                          ₹{c.pricePerShow10s}/show (10s) • {c.showsPerDay} shows/day
                        </div>
                        {c.description && <div className="text-[11px] text-[#777777] mt-1">{c.description}</div>}
                        {c.contactPhone && (
                          <a
                            href={`tel:${c.contactPhone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[11px] text-[#FFF8EE] font-semibold mt-1.5 hover:text-[#E53935]"
                          >
                            <Phone className="w-3 h-3 text-[#E53935]" /> Enquiry: {c.contactPhone}
                          </a>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold uppercase text-[#777777] flex items-center gap-1.5 mb-2">
                    <Clock className="w-3.5 h-3.5 text-[#E53935]" /> Select Ad Duration &amp; Max Video Size
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {DURATIONS.map((d) => (
                      <button
                        key={d.sec}
                        type="button"
                        onClick={() => {
                          setDuration(d.sec);
                          setUploadedVideo(null);
                          setVideoPreviewUrl(null);
                        }}
                        className={`p-2.5 rounded-xl border text-center ${
                          duration === d.sec ? 'bg-[#E53935] text-white border-[#E53935]' : 'bg-[#0B0B0B] border-white/10'
                        }`}
                      >
                        <div className="text-xs font-bold">{d.label}</div>
                        <div className={`text-[10px] ${duration === d.sec ? 'text-white/80' : 'text-[#777777]'}`}>
                          Max {d.maxMb} MB
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#777777] mb-1">Booking Period</label>
                    <select
                      value={period}
                      onChange={(e) => setPeriod(e.target.value as BookingPeriod)}
                      className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2.5 text-xs"
                    >
                      <option value="day">1 Day</option>
                      <option value="week">1 Week</option>
                      <option value="month">1 Month (4 Weeks)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#777777] mb-1">Show Schedule</label>
                    <select
                      value={showMode}
                      onChange={(e) => setShowMode(e.target.value as ShowMode)}
                      className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2.5 text-xs"
                    >
                      <option value="all_shows">All Shows ({selectedCard?.showsPerDay || 4}/day)</option>
                      <option value="single_show">1 Show / Day</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-[#777777] mb-1">
                      <Monitor className="w-3 h-3 inline mr-1" /> Screens
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={screens}
                      onChange={(e) => setScreens(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                      className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2.5 text-xs"
                    />
                  </div>
                </div>

                {quote && (
                  <div className="bg-[#0B0B0B] border border-white/10 rounded-xl p-3 flex justify-between items-center text-xs">
                    <span className="text-[#777777]">
                      {quote.totalShows} shows × ₹{quote.perShowRate.toFixed(2)}/show
                    </span>
                    <span className="font-extrabold text-sm text-[#FFF8EE]">Base: ₹{quote.baseAdPrice.toFixed(2)}</span>
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: Business Details */}
            {step === 2 && (
              <div className="space-y-3">
                <div className="text-xs font-bold uppercase text-[#777777] flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#E53935]" /> Business &amp; Contact Details
                </div>
                <input
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Business / Brand Name *"
                  className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-4 py-3 text-sm"
                />
                <input
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Contact Person Name *"
                  className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-4 py-3 text-sm"
                />
                <input
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="10-digit Mobile Number *"
                  className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-4 py-3 text-sm"
                />
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Business Email (optional)"
                  className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-4 py-3 text-sm"
                />
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Instructions for theatre projection team (optional)"
                  rows={2}
                  className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-4 py-2.5 text-sm"
                />
              </div>
            )}

            {/* STEP 3: Video Upload */}
            {step === 3 && (
              <div className="space-y-4">
                <div className="text-xs font-bold uppercase text-[#777777] flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-[#E53935]" /> Upload Your {duration}s Ad Video (Max {maxVideoMb} MB)
                </div>

                <label
                  className={`block border-2 border-dashed rounded-2xl p-8 text-center bg-[#0B0B0B] transition ${
                    uploading
                      ? 'border-[#E53935]/60 opacity-75 cursor-not-allowed pointer-events-none'
                      : 'border-white/15 hover:border-[#E53935] cursor-pointer'
                  }`}
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-8 h-8 text-[#E53935] mx-auto mb-2 animate-spin" />
                      <div className="text-sm font-bold text-[#FFF8EE]">Uploading your ad video...</div>
                      <div className="text-xs text-[#777777] mt-1">
                        Please wait while we save your video to cloud storage.
                      </div>
                    </>
                  ) : (
                    <>
                      <Upload className="w-8 h-8 text-[#E53935] mx-auto mb-2" />
                      <div className="text-sm font-bold">
                        {uploadedVideo ? 'Click to replace uploaded video' : 'Click to choose MP4, MOV, or WebM video'}
                      </div>
                      <div className="text-xs text-[#777777] mt-1">
                        Maximum allowed size for {duration}s ad: <strong>{maxVideoMb} MB</strong>
                      </div>
                    </>
                  )}
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                    disabled={uploading}
                    onChange={handleVideoSelect}
                    className="hidden"
                  />
                </label>

                {uploadedVideo && !uploading && (
                  <div className="space-y-3">
                    <div className="bg-[#16834A]/15 border border-[#16834A]/40 rounded-xl p-3.5 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-[#16834A] shrink-0" />
                        <span className="font-bold truncate">{uploadedVideo.videoFileName}</span>
                      </div>
                      <span className="text-[#777777] shrink-0">
                        {(uploadedVideo.videoSizeBytes / (1024 * 1024)).toFixed(2)} MB
                      </span>
                    </div>
                    {videoPreviewUrl && (
                      <div className="bg-[#0B0B0B] border border-white/10 rounded-xl p-3 space-y-2">
                        <div className="text-[11px] font-bold uppercase text-[#777777]">Video Preview</div>
                        <video
                          src={videoPreviewUrl}
                          controls
                          className="w-full rounded-lg max-h-64 bg-black"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 4: Order Summary & Payment */}
            {step === 4 && quote && (
              <div className="space-y-4">
                <div className="text-xs font-bold uppercase text-[#777777] flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-[#E53935]" /> Order Summary &amp; Payment
                </div>

                <div className="bg-[#0B0B0B] border border-white/10 rounded-xl p-3.5 text-xs space-y-1 text-[#777777]">
                  <div><strong className="text-[#FFF8EE]">Theatre:</strong> {theatreInfo?.name}</div>
                  <div><strong className="text-[#FFF8EE]">Package:</strong> {selectedCard?.title} ({duration}s • {period} • {quote.totalShows} shows)</div>
                  <div><strong className="text-[#FFF8EE]">Video:</strong> {uploadedVideo?.videoFileName}</div>
                  <div><strong className="text-[#FFF8EE]">Business:</strong> {businessName} ({mobileNumber})</div>
                </div>

                <div className="bg-[#0B0B0B] border border-white/10 rounded-xl p-4 space-y-2 text-sm">
                  <div className="text-xs font-bold uppercase text-[#777777]">Order Summary</div>
                  <div className="flex justify-between text-[#777777]">
                    <span>Ad Package Price</span>
                    <span>₹{quote.baseAdPrice.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-[#777777]">
                    <span>Convenience Fee</span>
                    <span>₹{quote.convenienceFee.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-[#777777]">
                    <span>GST</span>
                    <span>₹{quote.gstAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-extrabold text-base pt-2 border-t border-white/10">
                    <span>Total Payable</span>
                    <span className="text-[#E53935]">₹{quote.totalPayable.toFixed(2)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowBreakdown(!showBreakdown)}
                    className="w-full flex items-center justify-between text-[11px] text-[#777777] pt-1"
                  >
                    <span>Fee Structure Breakdown</span>
                    {showBreakdown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  {showBreakdown && (
                    <div className="pt-2 border-t border-white/10 space-y-1 text-[11px] text-[#777777]">
                      <div className="flex justify-between"><span>Transaction Fee (7%)</span><span>₹{quote.transactionFee.toFixed(2)}</span></div>
                      <div className="flex justify-between"><span>Platform Fee (1%)</span><span>₹{quote.platformFee.toFixed(2)}</span></div>
                      <div className="flex justify-between"><span>Infrastructure Fee</span><span>₹{quote.infrastructureFee.toFixed(2)}</span></div>
                      <div className="flex justify-between"><span>Total GST (18%)</span><span>₹{quote.convenienceFeeGst.toFixed(2)}</span></div>
                      <div className="flex justify-between"><span>Application Fee + GST (1% + 18%)</span><span>₹{quote.applicationFeeWithGst.toFixed(2)}</span></div>
                    </div>
                  )}
                </div>

                {/* Payment Method: Online vs COD */}
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase text-[#777777]">Select Payment Method</div>
                  <label className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer ${paymentMethod === 'online' ? 'bg-[#E53935]/10 border-[#E53935]' : 'bg-[#0B0B0B] border-white/10'}`}>
                    <input type="radio" name="adPay" checked={paymentMethod === 'online'} onChange={() => setPaymentMethod('online')} />
                    <CreditCard className="w-4 h-4 text-[#E53935]" />
                    <div>
                      <div className="text-xs font-bold">Razorpay Online Payment</div>
                      <div className="text-[11px] text-[#777777]">UPI, Cards, NetBanking</div>
                    </div>
                  </label>
                  <label className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer ${paymentMethod === 'cod' ? 'bg-[#E53935]/10 border-[#E53935]' : 'bg-[#0B0B0B] border-white/10'}`}>
                    <input type="radio" name="adPay" checked={paymentMethod === 'cod'} onChange={() => setPaymentMethod('cod')} />
                    <Banknote className="w-4 h-4 text-[#16834A]" />
                    <div>
                      <div className="text-xs font-bold">Cash on Delivery (Pay at Theatre)</div>
                      <div className="text-[11px] text-[#777777]">Pay directly at the theatre office upon slot confirmation</div>
                    </div>
                  </label>
                </div>

                <div className="flex items-start gap-2 text-[11px] text-[#777777] bg-[#0B0B0B] border border-white/10 rounded-xl p-3">
                  <ShieldCheck className="w-4 h-4 text-[#16834A] shrink-0 mt-0.5" />
                  <span>
                    By booking, you agree to our{' '}
                    <Link to="/privacy-policy" className="text-[#E53935] underline">Privacy Policy</Link> &amp;{' '}
                    <Link to="/terms" className="text-[#E53935] underline">Terms</Link>. Uploaded ad videos and business contact details are shared only with {theatreInfo?.name} for screening and billing.
                  </span>
                </div>
              </div>
            )}

            {errorMsg && <div className="p-3 rounded-xl bg-[#E53935]/15 border border-[#E53935] text-xs">{errorMsg}</div>}

            <div className="flex items-center justify-between gap-3 pt-2">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setStep((s) => (s - 1) as 1 | 2 | 3 | 4);
                  }}
                  className="px-5 py-3 rounded-xl bg-[#0B0B0B] border border-white/10 text-xs font-bold flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </button>
              ) : (
                <div />
              )}

              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={uploading || (step === 3 && !uploadedVideo)}
                  className="px-6 py-3 rounded-xl bg-[#E53935] hover:bg-[#d32f2f] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-extrabold flex items-center gap-1.5"
                >
                  {uploading ? 'Uploading...' : 'Next'} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePayNow}
                  disabled={processing}
                  className="flex-1 py-3.5 rounded-xl bg-[#E53935] hover:bg-[#d32f2f] disabled:opacity-40 text-white text-sm font-extrabold"
                >
                  {processing
                    ? 'Processing...'
                    : paymentMethod === 'online'
                    ? `PAY NOW • ₹${quote?.totalPayable.toFixed(2)}`
                    : `CONFIRM COD BOOKING • ₹${quote?.totalPayable.toFixed(2)}`}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <CustomerFooter />
    </div>
  );
}
