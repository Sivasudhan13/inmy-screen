import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Users, Plus, KeyRound, History, Film } from 'lucide-react';

interface Partner {
  _id: string;
  partnerCode?: string;
  username?: string;
  name: string;
  businessName?: string;
  email: string;
  phone: string;
  city?: string;
  partnerType?: string;
  qrGenerationPolicy: 'direct' | 'admin_approval' | 'restricted';
  status: string;
  lastLoginAt?: string;
  assignedTheatres: { _id: string; name: string }[];
  permissions: Record<string, boolean>;
}

export function PartnersPage() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [theatres, setTheatres] = useState<{ _id: string; name: string }[]>([]);
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'suspended'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [credentialsModal, setCredentialsModal] = useState<{
    partnerCode?: string;
    username?: string;
    email: string;
    temporaryPassword: string;
  } | null>(null);
  const [activityModal, setActivityModal] = useState<{
    name: string;
    logs: { _id: string; action: string; entityType: string; createdAt: string }[];
    loginHistory: { _id: string; ipAddress?: string; createdAt: string }[];
  } | null>(null);

  const [form, setForm] = useState({
    name: '',
    theatreName: '',
    businessName: '',
    email: '',
    phone: '',
    businessAddress: '',
    city: '',
    state: '',
    postalCode: '',
    partnerType: 'both',
    qrGenerationPolicy: 'direct',
    theatreId: '',
  });

  const load = async () => {
    const [pRes, tRes] = await Promise.all([api.get('/admin/partners'), api.get('/admin/theatres')]);
    setPartners(pRes.data.data);
    setTheatres(tRes.data.data);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/admin/partners', {
      ...form,
      assignedTheatres: form.theatreId ? [form.theatreId] : [],
    });
    setShowCreate(false);
    setCredentialsModal(res.data.data.credentials);
    load();
  };

  const handleResetPassword = async (p: Partner) => {
    const res = await api.post(`/admin/partners/${p._id}/reset-password`);
    setCredentialsModal(res.data.data);
  };

  const handleAssignTheatre = async (p: Partner, theatreId: string) => {
    if (!theatreId) return;
    await api.post(`/admin/partners/${p._id}/assign-theatre`, {
      theatreIds: [theatreId],
      mode: 'add',
    });
    load();
  };

  const handlePolicyChange = async (p: Partner, policy: Partner['qrGenerationPolicy']) => {
    await api.put(`/admin/partners/${p._id}`, { qrGenerationPolicy: policy });
    load();
  };

  const togglePermission = async (p: Partner, key: string) => {
    await api.put(`/admin/partners/${p._id}`, {
      permissions: { ...p.permissions, [key]: !p.permissions?.[key] },
    });
    load();
  };

  const toggleStatus = async (p: Partner) => {
    await api.put(`/admin/partners/${p._id}`, {
      status: p.status === 'active' ? 'suspended' : 'active',
    });
    load();
  };

  const openActivity = async (p: Partner) => {
    const res = await api.get(`/admin/partners/${p._id}/activity`);
    setActivityModal({ name: p.name, ...res.data.data });
  };

  const filtered = partners.filter((p) => (filterTab === 'all' ? true : p.status === filterTab));

  const permKeys = [
    'canManageScreens',
    'canManageSeats',
    'canViewQR',
    'canGenerateQR',
    'canDownloadQR',
    'canPrintQR',
    'canRegenerateQR',
    'canViewCustomerPhone',
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Users className="w-6 h-6 text-[#C81E2B]" /> Partner Management & Permissions
          </h2>
          <p className="text-sm text-[#8B909A]">
            Create partner accounts with auto-generated credentials, assign theatres, configure QR policies, and monitor activity.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="bg-[#C81E2B] hover:bg-[#E02433] text-white px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add New Partner
        </button>
      </div>

      <div className="flex gap-2">
        {(['all', 'active', 'suspended'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setFilterTab(t)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
              filterTab === t ? 'bg-[#C81E2B] text-white' : 'bg-[#14161A] border border-white/10 text-[#8B909A]'
            }`}
          >
            {t} Partners
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filtered.map((p) => (
          <div key={p._id} className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-lg">{p.name}</h3>
                  {p.partnerCode && <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/10">{p.partnerCode}</span>}
                  {p.username && <span className="text-xs font-mono text-sky-400">@{p.username}</span>}
                </div>
                <p className="text-xs text-[#8B909A]">{p.email} • {p.phone} {p.city ? `• ${p.city}` : ''}</p>
                <p className="text-xs text-sky-400 mt-1 flex items-center gap-1">
                  <Film className="w-3.5 h-3.5" /> Assigned Theatres: {p.assignedTheatres.map((t) => t.name).join(', ') || 'None'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={p.qrGenerationPolicy || 'direct'}
                  onChange={(e) => handlePolicyChange(p, e.target.value as Partner['qrGenerationPolicy'])}
                  className="bg-[#0B0C0E] border border-white/10 rounded-lg px-2.5 py-1.5"
                >
                  <option value="direct">QR Policy: Direct</option>
                  <option value="admin_approval">QR Policy: Admin Approval</option>
                  <option value="restricted">QR Policy: Restricted (Admin Only)</option>
                </select>

                <select
                  defaultValue=""
                  onChange={(e) => { handleAssignTheatre(p, e.target.value); e.target.value = ''; }}
                  className="bg-[#0B0C0E] border border-white/10 rounded-lg px-2.5 py-1.5"
                >
                  <option value="">+ Assign Theatre</option>
                  {theatres.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                </select>

                <button onClick={() => handleResetPassword(p)} className="px-2.5 py-1.5 rounded-lg bg-[#1B1E24] hover:bg-white/10 flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5" /> Reset Password
                </button>
                <button onClick={() => openActivity(p)} className="px-2.5 py-1.5 rounded-lg bg-[#1B1E24] hover:bg-white/10 flex items-center gap-1">
                  <History className="w-3.5 h-3.5" /> Activity
                </button>
                <button
                  onClick={() => toggleStatus(p)}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    p.status === 'active' ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {p.status === 'active' ? 'Suspend' : 'Activate'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/5 text-[11px]">
              {permKeys.map((perm) => (
                <button
                  key={perm}
                  onClick={() => togglePermission(p, perm)}
                  className={`px-2.5 py-1 rounded-md border transition ${
                    p.permissions?.[perm]
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#0B0C0E] border-white/10 text-[#8B909A]'
                  }`}
                >
                  {perm}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCreate} className="bg-[#14161A] border border-white/15 rounded-2xl p-6 w-full max-w-lg space-y-3 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold">Add New Partner (Auto-Generates Credentials)</h3>
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="Partner Full Name *" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Theatre Name * (e.g. Kasi Cinemas)" required={!form.theatreId} value={form.theatreName} onChange={(e) => setForm({ ...form, theatreName: e.target.value })} className="bg-[#0B0C0E] border border-[#C81E2B]/50 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Email Address *" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Mobile Number *" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Business Name (Optional)" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Business Address" value={form.businessAddress} onChange={(e) => setForm({ ...form, businessAddress: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm col-span-2" />
              <select value={form.partnerType} onChange={(e) => setForm({ ...form, partnerType: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
                <option value="both">Role: Theatre + Canteen Partner</option>
                <option value="theatre_owner">Role: Theatre Partner (Screens, Seats, QRs)</option>
                <option value="canteen_partner">Role: Canteen Partner (Menu, Orders, Kitchen)</option>
              </select>
              <select value={form.qrGenerationPolicy} onChange={(e) => setForm({ ...form, qrGenerationPolicy: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
                <option value="direct">QR Policy: Direct</option>
                <option value="admin_approval">QR Policy: Admin Approval</option>
                <option value="restricted">QR Policy: Restricted</option>
              </select>
              <select value={form.theatreId} onChange={(e) => setForm({ ...form, theatreId: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm col-span-2">
                <option value="">Or Select Existing Theatre (Optional)</option>
                {theatres.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg bg-[#1B1E24] text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#C81E2B] text-sm font-semibold">Create & Generate Credentials</button>
            </div>
          </form>
        </div>
      )}

      {credentialsModal && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="bg-[#14161A] border border-emerald-500/40 rounded-2xl p-6 w-full max-w-md space-y-3">
            <h3 className="text-lg font-bold text-emerald-400">Partner Credentials Generated</h3>
            <p className="text-xs text-[#8B909A]">
              Share these credentials securely with the partner. They will be required to change their temporary password on first login.
            </p>
            <div className="bg-[#0B0C0E] rounded-xl p-4 space-y-2 text-sm font-mono">
              {credentialsModal.partnerCode && <div>Partner ID: <span className="text-[#F7F3EB]">{credentialsModal.partnerCode}</span></div>}
              {credentialsModal.username && <div>Username: <span className="text-[#F7F3EB]">{credentialsModal.username}</span></div>}
              <div>Email: <span className="text-[#F7F3EB]">{credentialsModal.email}</span></div>
              <div>Temp Password: <span className="text-emerald-400 font-bold">{credentialsModal.temporaryPassword}</span></div>
            </div>
            <button onClick={() => setCredentialsModal(null)} className="w-full py-2.5 rounded-lg bg-[#C81E2B] font-semibold text-sm">
              Done
            </button>
          </div>
        </div>
      )}

      {activityModal && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="bg-[#14161A] border border-white/15 rounded-2xl p-6 w-full max-w-lg space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold">{activityModal.name} — Activity & Login History</h3>
              <button onClick={() => setActivityModal(null)} className="text-xs text-[#8B909A]">Close</button>
            </div>
            <div>
              <div className="text-xs font-bold uppercase text-[#8B909A] mb-2">Recent Logins ({activityModal.loginHistory.length})</div>
              <div className="space-y-1.5">
                {activityModal.loginHistory.map((l) => (
                  <div key={l._id} className="text-xs bg-[#0B0C0E] p-2 rounded flex justify-between">
                    <span>IP: {l.ipAddress || 'local'}</span>
                    <span className="text-[#8B909A]">{new Date(l.createdAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="text-xs font-bold uppercase text-[#8B909A] mb-2">Audit Actions ({activityModal.logs.length})</div>
              <div className="space-y-1.5">
                {activityModal.logs.map((a) => (
                  <div key={a._id} className="text-xs bg-[#0B0C0E] p-2 rounded flex justify-between">
                    <span className="font-mono text-sky-400">{a.action}</span>
                    <span className="text-[#8B909A]">{new Date(a.createdAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
