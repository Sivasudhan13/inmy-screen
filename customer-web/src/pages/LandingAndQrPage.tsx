import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, QrCode, Film, Monitor, Armchair, ArrowRight, RotateCcw, Sun, Moon } from 'lucide-react';
import { api } from '../lib/api';
import { useSession, VerifiedSeatInfo } from '../context/SessionContext';
import { CustomerFooter } from '../components/CustomerFooter';

export function LandingPage() {
  const { verifiedSeat } = useSession();
  const navigate = useNavigate();
  const [tokenInput, setTokenInput] = useState('');

  const handleManualGo = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim().split('/seat/').pop()?.split('?')[0] || '';
    if (cleaned) navigate(`/seat/${cleaned}`);
  };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] flex flex-col items-center justify-center p-5">
      <div className="max-w-md w-full bg-[#151515] border border-white/10 rounded-3xl p-7 text-center space-y-5 shadow-2xl">
        <div className="w-16 h-16 rounded-2xl bg-[#E53935] mx-auto flex items-center justify-center font-black text-2xl text-white">
          IM
        </div>
        <div>
          <h1 className="text-2xl font-black tracking-wide">IN MY SCREEN</h1>
          <p className="text-sm text-[#777777] mt-1">
            Order fresh theatre snacks directly to your seat — no app download required.
          </p>
        </div>

        <div className="bg-[#0B0B0B] border border-white/10 rounded-2xl p-4 text-left space-y-2 text-xs text-[#FFF8EE]/85">
          <div className="font-bold text-[#FFF8EE] flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#E53935]" /> How to Order
          </div>
          <p>1. Open Google Lens or your phone camera.</p>
          <p>2. Scan the QR code sticker attached to your theatre seat.</p>
          <p>3. Tap the link to verify your seat and order food.</p>
        </div>

        {verifiedSeat && (
          <Link
            to="/menu"
            className="w-full py-3.5 rounded-xl bg-[#16834A] text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            Continue Ordering for Seat {verifiedSeat.seat.seatCode} <ArrowRight className="w-4 h-4" />
          </Link>
        )}

        <form onSubmit={handleManualGo} className="pt-3 border-t border-white/10 space-y-2">
          <p className="text-[11px] text-[#777777]">Have a seat QR URL or token?</p>
          <div className="flex gap-2">
            <input
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste QR URL or token..."
              className="flex-1 bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2 text-xs text-[#FFF8EE]"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#E53935] text-white text-xs font-bold">
              Verify
            </button>
          </div>
        </form>
      </div>
      <CustomerFooter />
    </div>
  );
}

const ERROR_TITLE_MAP: Record<string, string> = {
  INVALID_QR_FORMAT: 'Invalid QR Code',
  QR_NOT_FOUND: 'Invalid QR Code',
  QR_REVOKED: 'QR Code Expired or Revoked',
  QR_INACTIVE: 'QR Code Temporarily Inactive',
  THEATRE_INACTIVE: 'Theatre Currently Unavailable',
  SCREEN_INACTIVE: 'Screen Temporarily Unavailable',
  SEAT_INACTIVE: 'Seat Unavailable for Ordering',
  NO_ACTIVE_SHOW: 'No Active Show',
  ORDERING_CUTOFF_PASSED: 'Food Ordering Closed',
};

export function SeatVerificationPage() {
  const { secureToken } = useParams<{ secureToken: string }>();
  const navigate = useNavigate();
  const { setVerifiedSeat, theme, toggleTheme } = useSession();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [seatData, setSeatData] = useState<VerifiedSeatInfo | null>(null);

  const verify = async () => {
    if (!secureToken) {
      setError({ title: 'Invalid QR Code', message: 'No seat QR token was found in this URL.' });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.post('/qr/validate', { secureToken });
      const data = res.data.data as VerifiedSeatInfo;
      setSeatData(data);
      setVerifiedSeat(data);
    } catch (err: unknown) {
      const errObj = (err as { response?: { data?: { error?: { code?: string; message?: string } } } })
        ?.response?.data?.error;
      const code = errObj?.code || '';
      setError({
        title: ERROR_TITLE_MAP[code] || 'Unable to Verify Seat',
        message: errObj?.message || 'We could not verify this seat QR code. Please scan again or contact theatre staff.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    verify();
  }, [secureToken]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] flex flex-col items-center justify-center p-5">
        <div className="max-w-md w-full bg-[#151515] border border-white/10 rounded-3xl p-8 space-y-4 animate-pulse">
          <div className="h-10 w-10 rounded-xl bg-white/10 mx-auto" />
          <div className="h-5 w-44 bg-white/10 rounded mx-auto" />
          <div className="h-28 bg-white/5 rounded-2xl" />
          <div className="h-12 bg-[#E53935]/40 rounded-xl" />
        </div>
        <p className="text-xs text-[#777777] mt-4">Verifying your theatre seat...</p>
      </div>
    );
  }

  if (error || !seatData) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-[#151515] border border-[#E53935]/40 rounded-3xl p-7 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-[#E53935]/15 text-[#E53935] mx-auto flex items-center justify-center">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-[#FFF8EE]">{error?.title || 'Unable to Verify Seat'}</h2>
          <p className="text-sm text-[#777777]">{error?.message}</p>
          <div className="flex gap-3 pt-2">
            <button
              onClick={verify}
              className="flex-1 py-3 rounded-xl bg-[#E53935] text-white font-bold text-sm flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" /> Retry
            </button>
            <Link
              to="/support"
              className="flex-1 py-3 rounded-xl bg-[#0B0B0B] border border-white/10 text-[#FFF8EE] font-semibold text-sm flex items-center justify-center"
            >
              Support
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0B0B] flex flex-col items-center justify-center p-5 relative">
      <button
        onClick={toggleTheme}
        aria-label="Toggle Theme"
        className="absolute top-4 right-4 p-2.5 rounded-full bg-[#151515] border border-white/10 text-[#FFF8EE]"
      >
        {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="max-w-md w-full bg-[#151515] border border-white/10 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-[#E53935] flex items-center justify-center font-black text-sm text-white">
            IM
          </div>
          <span className="font-black tracking-widest text-base text-[#FFF8EE]">IN MY SCREEN</span>
        </div>

        <div className="bg-[#16834A]/15 border border-[#16834A]/40 rounded-2xl p-3.5 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#16834A] shrink-0" />
          <span className="text-sm font-semibold text-[#FFF8EE]">
            Your seat has been successfully verified.
          </span>
        </div>

        <div className="bg-[#0B0B0B] border border-white/10 rounded-2xl p-5 space-y-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-[#777777] flex items-center gap-2"><Film className="w-4 h-4" /> THEATRE</span>
            <span className="font-bold text-base text-[#FFF8EE]">{seatData.theatre.name}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#777777] flex items-center gap-2"><Monitor className="w-4 h-4" /> SCREEN</span>
            <span className="font-bold text-base text-[#FFF8EE]">{seatData.screen.name}</span>
          </div>
          <div className="flex items-center justify-between pt-3 border-t border-white/10">
            <span className="text-[#777777] flex items-center gap-2"><Armchair className="w-5 h-5 text-[#E53935]" /> YOUR SEAT</span>
            <span className="text-2xl font-black text-[#E53935]">{seatData.seat.seatCode}</span>
          </div>
        </div>

        <button
          onClick={() => navigate('/menu')}
          className="w-full py-4 rounded-2xl bg-[#E53935] hover:bg-[#d32f2f] text-white font-extrabold text-sm tracking-wide flex items-center justify-center gap-2 transition"
        >
          CONTINUE TO FOOD MENU <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
