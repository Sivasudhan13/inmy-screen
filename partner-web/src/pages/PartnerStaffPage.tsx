import React, { useCallback, useEffect, useState } from 'react';
import { Users, Plus, KeyRound, CheckCircle2, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';

interface TheatreOption {
  _id: string;
  name: string;
  theatreCode: string;
}

interface StaffMember {
  _id: string;
  staffCode?: string;
  name: string;
  email: string;
  phone: string;
  staffRole: 'manager' | 'kitchen' | 'delivery' | 'cashier';
  isActive: boolean;
  theatreId?: { _id: string; name: string; theatreCode: string } | string;
}

export function PartnerStaffPage() {
  const [theatres, setTheatres] = useState<TheatreOption[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);

  const [theatreId, setTheatreId] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'delivery' | 'kitchen' | 'manager' | 'cashier'>('delivery');

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [createdCreds, setCreatedCreds] = useState<{ staffCode: string; email: string; password: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [thRes, stRes] = await Promise.all([api.get('/partner/theatres'), api.get('/partner/staff')]);
      const rawTheatres = thRes.data?.data;
      const ths: TheatreOption[] = Array.isArray(rawTheatres)
        ? rawTheatres
        : Array.isArray(rawTheatres?.theatres)
          ? rawTheatres.theatres
          : [];
      setTheatres(ths);
      setTheatreId((prev) => prev || ths[0]?._id || '');
      const rawStaff = stRes.data?.data;
      setStaffList(Array.isArray(rawStaff) ? rawStaff : []);
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || 'Failed to load theatres and staff');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCreatedCreds(null);
    setCreating(true);
    try {
      const res = await api.post('/partner/staff', {
        theatreId,
        staffCode: staffCode.trim() || undefined,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        staffRole,
      });
      const created: StaffMember = res.data.data;
      setCreatedCreds({
        staffCode: created.staffCode || email.trim(),
        email: created.email,
        password,
      });
      setStaffCode('');
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || 'Failed to create staff account');
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (member: StaffMember) => {
    await api.patch(`/partner/staff/${member._id}`, { isActive: !member.isActive });
    await loadData();
  };

  const resetPassword = async (member: StaffMember) => {
    const newPass = window.prompt(`Enter new password (min 6 chars) for ${member.name}:`);
    if (!newPass || newPass.length < 6) return;
    await api.patch(`/partner/staff/${member._id}`, { password: newPass });
    setCreatedCreds({
      staffCode: member.staffCode || member.email,
      email: member.email,
      password: newPass,
    });
  };

  if (loading) return <div className="text-[#8B909A]">Loading theatre staff...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Users className="w-6 h-6 text-[#C81E2B]" /> Theatre Staff Accounts
        </h2>
        <p className="text-sm text-[#8B909A]">
          Create Staff IDs &amp; passwords for delivery and kitchen staff to log in on the IN MY SCREEN Staff App.
        </p>
      </div>

      {createdCreds && (
        <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-sm text-emerald-300">
            <CheckCircle2 className="w-4 h-4" /> Staff Credentials Ready
          </div>
          <div>
            Staff ID: <span className="font-mono font-bold text-white">{createdCreds.staffCode}</span> · Email:{' '}
            <span className="font-mono text-white">{createdCreds.email}</span> · Password:{' '}
            <span className="font-mono font-bold text-white">{createdCreds.password}</span>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-[#C81E2B]/15 border border-[#C81E2B] text-xs text-rose-200">{error}</div>
      )}

      <form onSubmit={handleCreate} className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Plus className="w-4 h-4 text-[#C81E2B]" /> Create New Staff Account
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">Theatre *</label>
            <select
              value={theatreId}
              onChange={(e) => setTheatreId(e.target.value)}
              className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
              required
            >
              {theatres.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name} ({t.theatreCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">Staff ID (Optional — auto-generated if blank)</label>
            <input
              type="text"
              value={staffCode}
              onChange={(e) => setStaffCode(e.target.value)}
              placeholder="e.g. STF101"
              className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB] uppercase"
            />
          </div>
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">Staff Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Karthik"
              className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">Email *</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@theatre.com"
              className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">Phone *</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9876543210"
              className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">Password (min 6 chars) *</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              minLength={6}
              className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-[#8B909A] mb-1">Role *</label>
            <select
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value as any)}
              className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F7F3EB]"
            >
              <option value="delivery">Delivery Staff</option>
              <option value="kitchen">Kitchen Staff</option>
              <option value="manager">Manager</option>
              <option value="cashier">Cashier</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating || !theatreId}
            className="px-4 py-2 rounded-lg bg-[#C81E2B] hover:bg-[#a81823] disabled:opacity-50 text-white text-sm font-semibold"
          >
            {creating ? 'Creating Staff...' : 'Create Staff ID & Password'}
          </button>
        </div>
      </form>

      <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold">Registered Staff ({staffList.length})</h3>
        {staffList.length === 0 ? (
          <p className="text-xs text-[#8B909A]">No staff accounts created yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[#8B909A] border-b border-white/10">
                <tr>
                  <th className="py-2 pr-3">Staff ID</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-3">Theatre</th>
                  <th className="py-2 px-3">Role</th>
                  <th className="py-2 px-3">Email / Phone</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {staffList.map((s) => (
                  <tr key={s._id}>
                    <td className="py-2.5 pr-3 font-mono font-bold text-white">{s.staffCode || '—'}</td>
                    <td className="py-2.5 px-3 font-medium text-[#F7F3EB]">{s.name}</td>
                    <td className="py-2.5 px-3 text-[#8B909A]">
                      {typeof s.theatreId === 'object' && s.theatreId ? s.theatreId.name : '—'}
                    </td>
                    <td className="py-2.5 px-3 uppercase">
                      <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-semibold">
                        {s.staffRole}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#8B909A]">
                      <div>{s.email}</div>
                      <div>{s.phone}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          s.isActive ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {s.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => resetPassword(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px]"
                      >
                        <KeyRound className="w-3 h-3" /> Reset Password
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActive(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px]"
                      >
                        <ShieldCheck className="w-3 h-3" /> {s.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
