import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Bell, HelpCircle, LogOut, Trash2, ChevronRight, Phone } from 'lucide-react';
import { api } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { CustomerHeader } from '../components/CustomerHeader';
import { CustomerFooter } from '../components/CustomerFooter';

export function ProfilePage() {
  const { user, logout } = useSession();
  const navigate = useNavigate();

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
          </div>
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
  const { token } = useSession();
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
          <div className="font-bold">Direct Customer Support</div>
          <a href="tel:+918144337544" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E53935] text-white font-bold text-sm">
            <Phone className="w-4 h-4" /> Call Support: +91 8144337544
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
