import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Bell, HelpCircle, LogOut, Trash2, ChevronRight, Phone, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { CustomerHeader } from '../components/CustomerHeader';
import { CustomerFooter } from '../components/CustomerFooter';

const SOS_HOLD_MS = 7000;

export function ProfilePage() {
  const { user, token, verifiedSeat, setAuthSession, logout } = useSession();
  const navigate = useNavigate();

  const [holdProgress, setHoldProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [sosSending, setSosSending] = useState(false);
  const [sosResult, setSosResult] = useState<{ alertRef: string; seatCode?: string; theatreName?: string } | null>(null);
  const [sosError, setSosError] = useState('');

  const [quickName, setQuickName] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickLoading, setQuickLoading] = useState(false);

  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const triggeredRef = useRef<boolean>(false);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearHoldTimer();
  }, []);

  const triggerSosAlert = async () => {
    setSosSending(true);
    setSosError('');
    try {
      const res = await api.post('/customer/sos', {
        theatreId: verifiedSeat?.theatre?.id,
        theatreName: verifiedSeat?.theatre?.name,
        screenName: verifiedSeat?.screen?.name,
        seatCode: verifiedSeat?.seat?.seatCode,
      });
      const alert = res.data.data;
      setSosResult({
        alertRef: alert.alertRef,
        seatCode: alert.seatCode,
        theatreName: alert.theatreName,
      });
    } catch (err: any) {
      setSosError(err?.response?.data?.error?.message || 'Failed to send SOS alert. Please try again.');
    } finally {
      setSosSending(false);
      setHolding(false);
      setHoldProgress(0);
    }
  };

  const startHold = () => {
    if (!token || sosSending || holding) return;
    setSosError('');
    setSosResult(null);
    triggeredRef.current = false;
    setHolding(true);
    holdStartRef.current = Date.now();

    clearHoldTimer();
    holdTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - holdStartRef.current;
      const pct = Math.min(100, (elapsed / SOS_HOLD_MS) * 100);
      setHoldProgress(pct);
      if (elapsed >= SOS_HOLD_MS && !triggeredRef.current) {
        triggeredRef.current = true;
        clearHoldTimer();
        triggerSosAlert();
      }
    }, 50);
  };

  const cancelHold = () => {
    if (!holding) return;
    clearHoldTimer();
    setHolding(false);
    if (!triggeredRef.current) {
      setHoldProgress(0);
      setSosError('Hold cancelled — press and hold for a full 7 seconds to send SOS.');
    }
  };

  const handleQuickVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setSosError('');
    setQuickLoading(true);
    try {
      const res = await api.post('/auth/customer/quick-checkout', {
        fullName: quickName.trim(),
        mobileNumber: quickPhone.trim(),
      });
      setAuthSession(res.data.data.token, res.data.data.user);
    } catch (err: any) {
      setSosError(err?.response?.data?.error?.message || 'Please enter a valid name and 10-digit phone number.');
    } finally {
      setQuickLoading(false);
    }
  };

  const secondsRemaining = Math.max(1, Math.ceil(((100 - holdProgress) / 100) * 7));

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE] pb-16">
      <CustomerHeader />
      <div className="max-w-xl mx-auto px-4 pt-6 space-y-5">
        <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-[#E53935] flex items-center justify-center font-bold text-lg">
            {user?.fullName?.[0] || <User className="w-6 h-6" />}
          </div>
          <div>
            <div className="font-bold text-base">{user?.fullName || 'Guest Customer'}</div>
            <div className="text-xs text-[#777777]">{user?.mobileNumber || user?.email || 'Not signed in'}</div>
            {verifiedSeat && (
              <div className="text-[11px] text-emerald-400 mt-0.5">
                {verifiedSeat.theatre.name} · {verifiedSeat.screen.name} · Seat {verifiedSeat.seat.seatCode}
              </div>
            )}
          </div>
        </div>

        {/* Emergency SOS Card (7-second hold) */}
        <div className="bg-[#1A0D0E] border border-[#E53935]/50 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E53935]/20 flex items-center justify-center text-[#E53935]">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-white">Emergency SOS</h2>
              <p className="text-xs text-[#B8A9A9]">
                Press &amp; hold for <span className="font-bold text-white">7 seconds</span> to alert theatre staff with your name, phone number{verifiedSeat ? ` & Seat ${verifiedSeat.seat.seatCode}` : ''}.
              </p>
            </div>
          </div>

          {sosResult && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">SOS Alert Sent ({sosResult.alertRef})</div>
                <div>
                  Theatre staff have been alerted
                  {sosResult.seatCode ? ` for Seat ${sosResult.seatCode}` : ''}
                  {sosResult.theatreName ? ` at ${sosResult.theatreName}` : ''}.
                </div>
              </div>
            </div>
          )}

          {sosError && (
            <div className="p-2.5 rounded-xl bg-[#E53935]/20 border border-[#E53935]/40 text-xs text-rose-200">
              {sosError}
            </div>
          )}

          {!token ? (
            <form onSubmit={handleQuickVerify} className="space-y-2.5 pt-1">
              <p className="text-xs text-[#B8A9A9]">Enter your name and phone number to enable the SOS button:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Your Name"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  className="bg-[#0B0B0B] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone Number"
                  value={quickPhone}
                  onChange={(e) => setQuickPhone(e.target.value)}
                  className="bg-[#0B0B0B] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={quickLoading}
                className="w-full py-2.5 rounded-xl bg-[#E53935] text-white text-xs font-bold"
              >
                {quickLoading ? 'Verifying...' : 'Enable SOS Button'}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onMouseDown={startHold}
              onMouseUp={cancelHold}
              onMouseLeave={cancelHold}
              onTouchStart={startHold}
              onTouchEnd={cancelHold}
              onTouchCancel={cancelHold}
              disabled={sosSending}
              className="relative w-full overflow-hidden rounded-xl bg-[#C81E2B] hover:bg-[#b51824] active:scale-[0.99] text-white font-bold py-4 text-sm select-none touch-none transition"
            >
              <div
                className="absolute inset-y-0 left-0 bg-white/25 transition-all duration-75"
                style={{ width: `${holdProgress}%` }}
              />
              <span className="relative z-10 flex items-center justify-center gap-2">
                <ShieldAlert className="w-4 h-4" />
                {sosSending
                  ? 'Sending SOS Alert...'
                  : holding
                    ? `Keep Holding... ${secondsRemaining}s`
                    : 'HOLD 7 SECONDS FOR SOS'}
              </span>
            </button>
          )}
        </div>

        <div className="bg-[#151515] border border-white/10 rounded-2xl divide-y divide-white/5 text-sm">
          <Link to="/orders" className="p-4 flex items-center justify-between"><span>My Orders & History</span><ChevronRight className="w-4 h-4 text-[#777777]" /></Link>
          <Link to="/notifications" className="p-4 flex items-center justify-between"><span>Notifications</span><ChevronRight className="w-4 h-4 text-[#777777]" /></Link>
          <Link to="/support" className="p-4 flex items-center justify-between"><span>Help & Support</span><ChevronRight className="w-4 h-4 text-[#777777]" /></Link>
          <Link to="/privacy-policy" className="p-4 flex items-center justify-between"><span>Privacy Policy</span><ChevronRight className="w-4 h-4 text-[#777777]" /></Link>
          <Link to="/terms" className="p-4 flex items-center justify-between"><span>Terms & Conditions</span><ChevronRight className="w-4 h-4 text-[#777777]" /></Link>
          <Link to="/account/delete" className="p-4 flex items-center justify-between text-[#E53935]"><span>Delete Account</span><Trash2 className="w-4 h-4" /></Link>
        </div>

        {user && (
          <button
            onClick={() => { logout(); navigate('/'); }}
            className="w-full py-3.5 rounded-xl bg-[#151515] border border-white/10 text-sm font-bold flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" /> Logout
          </button>
        )}
      </div>
    </div>
  );
}

export function NotificationsPage() {
  const { token } = useSession();
  const [items, setItems] = useState<{ _id: string; title: string; body: string; createdAt: string }[]>([]);

  useEffect(() => {
    if (token) api.get('/notifications').then((res) => setItems(res.data.data || []));
  }, [token]);

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE]">
      <CustomerHeader />
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-4">
        <h1 className="text-xl font-bold flex items-center gap-2"><Bell className="w-5 h-5 text-[#E53935]" /> Notifications</h1>
        {items.length === 0 ? (
          <div className="bg-[#151515] rounded-2xl p-6 text-center text-sm text-[#777777]">No notifications yet.</div>
        ) : (
          items.map((n) => (
            <div key={n._id} className="bg-[#151515] border border-white/10 rounded-2xl p-4">
              <div className="font-bold text-sm">{n.title}</div>
              <div className="text-xs text-[#777777] mt-1">{n.body}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function SupportPage() {
  const { token, verifiedSeat } = useSession();
  const supportPhone = verifiedSeat?.theatre?.managerPhone || '+91 8144337544';
  const [category, setCategory] = useState('order_delay');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    await api.post('/customer/support', { category, message });
    setSubmitted(true);
    setMessage('');
  };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE]">
      <CustomerHeader />
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-5">
        <h1 className="text-xl font-bold flex items-center gap-2"><HelpCircle className="w-5 h-5 text-[#E53935]" /> Customer Support</h1>
        <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 space-y-3 text-sm">
          <div className="font-bold">
            {verifiedSeat?.theatre?.name ? `${verifiedSeat.theatre.name} — Theatre Manager Support` : 'Direct Customer Support'}
          </div>
          <a href={`tel:${supportPhone.replace(/\s+/g, '')}`} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E53935] text-white font-bold text-sm">
            <Phone className="w-4 h-4" /> Call Manager: {supportPhone}
          </a>
          <div className="font-bold pt-2">Frequently Asked Questions</div>
          <p className="text-xs text-[#777777]">• <strong>Wrong seat shown?</strong> Rescan the physical QR code on your armrest. Seat identity is locked by the backend for accurate delivery.</p>
          <p className="text-xs text-[#777777]">• <strong>Payment deducted but order failed?</strong> Refunds are processed automatically within 5-7 business days.</p>
        </div>

        {submitted && (
          <div className="p-3 rounded-xl bg-[#16834A]/20 border border-[#16834A] text-xs">Support request submitted! Our team will assist you shortly.</div>
        )}

        <form onSubmit={handleSubmit} className="bg-[#151515] border border-white/10 rounded-2xl p-5 space-y-3">
          <div className="font-bold text-sm">Report an Issue</div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
            <option value="order_delay">Order Delay</option>
            <option value="missing_item">Missing Item</option>
            <option value="wrong_item">Wrong Item</option>
            <option value="payment_issue">Payment Issue</option>
            <option value="refund_issue">Refund Issue</option>
          </select>
          <textarea
            required
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Describe your issue..."
            className="w-full bg-[#0B0B0B] border border-white/10 rounded-xl px-3 py-2.5 text-sm"
          />
          <button type="submit" disabled={!token} className="w-full py-3 rounded-xl bg-[#E53935] disabled:opacity-40 text-white font-bold text-sm">
            {token ? 'Submit Support Request' : 'Verify Mobile at Checkout to Submit'}
          </button>
        </form>
      </div>
      <CustomerFooter />
    </div>
  );
}

export function LegalPage({ title, body }: { title: string; body: string }) {
  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE]">
      <CustomerHeader />
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-4">
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="bg-[#151515] border border-white/10 rounded-2xl p-5 text-sm text-[#777777] leading-relaxed">
          {body}
        </div>
      </div>
      <CustomerFooter />
    </div>
  );
}

export function DeleteAccountPage() {
  const { logout } = useSession();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);

  const handleDelete = async () => {
    await api.delete('/customer/account');
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#FFF8EE]">
      <CustomerHeader />
      <div className="max-w-md mx-auto px-4 pt-10 space-y-4">
        <h1 className="text-xl font-bold text-[#E53935]">Delete Account</h1>
        <p className="text-sm text-[#777777]">
          This anonymizes your personal profile while retaining required financial tax/invoice records.
        </p>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          I understand this action cannot be undone.
        </label>
        <button
          disabled={!confirm}
          onClick={handleDelete}
          className="w-full py-3 rounded-xl bg-[#E53935] disabled:opacity-40 text-white font-bold text-sm"
        >
          Permanently Delete My Account
        </button>
      </div>
    </div>
  );
}
