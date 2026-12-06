import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Plus, Monitor, CalendarClock, Pencil, Trash2 } from 'lucide-react';

interface TheatreItem {
  _id: string;
  theatreCode: string;
  name: string;
  ownerName: string;
  city: string;
  state: string;
  operatingStatus: string;
  codEnabled: boolean;
  screensCount: number;
  seatsCount: number;
  activeQrCount: number;
  assignedPartners?: { name: string; partnerCode?: string; partnerType?: string }[];
}

interface ScreenItem {
  _id: string;
  name: string;
  screenNumber: number;
  capacity: number;
  seatsCount?: number;
  qrCount?: number;
  isActive: boolean;
}

export function TheatresPage() {
  const [theatres, setTheatres] = useState<TheatreItem[]>([]);
  const [selectedTheatre, setSelectedTheatre] = useState<TheatreItem | null>(null);
  const [screens, setScreens] = useState<ScreenItem[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTheatreId, setEditingTheatreId] = useState<string | null>(null);
  const [editingScreen, setEditingScreen] = useState<ScreenItem | null>(null);
  const [form, setForm] = useState({
    theatreCode: '',
    name: '',
    ownerName: '',
    contactNumber: '',
    email: '',
    address: '',
    city: '',
    state: '',
    postalCode: '',
    operatingStatus: 'active',
    codEnabled: true,
  });
  const [newScreen, setNewScreen] = useState({ name: '', screenNumber: 1 });
  const [showForm, setShowForm] = useState({ screenId: '', movieTitle: '', showTimeLabel: '6:30 PM' });
  const [msg, setMsg] = useState('');

  const loadTheatres = async () => {
    const res = await api.get('/admin/theatres');
    const list = res.data.data as TheatreItem[];
    setTheatres(list);
    if (list.length > 0 && !selectedTheatre) {
      selectTheatre(list[0]);
    }
  };

  useEffect(() => {
    loadTheatres();
  }, []);

  const selectTheatre = async (t: TheatreItem) => {
    setSelectedTheatre(t);
    const res = await api.get(`/admin/theatres/${t._id}/screens`);
    setScreens(res.data.data);
  };

  const openCreateModal = () => {
    setEditingTheatreId(null);
    setForm({
      theatreCode: '',
      name: '',
      ownerName: '',
      contactNumber: '',
      email: '',
      address: '',
      city: '',
      state: '',
      postalCode: '',
      operatingStatus: 'active',
      codEnabled: true,
    });
    setShowCreateModal(true);
  };

  const openEditTheatreModal = async (t: TheatreItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await api.get(`/admin/theatres/${t._id}`);
    const full = res.data.data;
    setEditingTheatreId(t._id);
    setForm({
      theatreCode: full.theatreCode || '',
      name: full.name || '',
      ownerName: full.ownerName || '',
      contactNumber: full.contactNumber || '',
      email: full.email || '',
      address: full.address || '',
      city: full.city || '',
      state: full.state || '',
      postalCode: full.postalCode || '',
      operatingStatus: full.operatingStatus || 'active',
      codEnabled: full.codEnabled ?? true,
    });
    setShowCreateModal(true);
  };

  const handleSaveTheatre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingTheatreId) {
      await api.put(`/admin/theatres/${editingTheatreId}`, form);
      setMsg('Theatre updated successfully');
    } else {
      await api.post('/admin/theatres', form);
      setMsg('Theatre created successfully');
    }
    setShowCreateModal(false);
    loadTheatres();
  };

  const handleSaveScreenEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingScreen || !selectedTheatre) return;
    await api.put(`/admin/screens/${editingScreen._id}`, {
      name: editingScreen.name,
      screenNumber: editingScreen.screenNumber,
    });
    setEditingScreen(null);
    setMsg('Screen updated');
    selectTheatre(selectedTheatre);
  };

  const handleDeleteScreen = async (screenId: string) => {
    if (!selectedTheatre || !window.confirm('Delete this screen and its seats?')) return;
    await api.delete(`/admin/screens/${screenId}`);
    setMsg('Screen deleted');
    selectTheatre(selectedTheatre);
    loadTheatres();
  };

  const handleAddScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTheatre) return;
    await api.post(`/admin/theatres/${selectedTheatre._id}/screens`, newScreen);
    setNewScreen({ name: '', screenNumber: screens.length + 2 });
    selectTheatre(selectedTheatre);
    loadTheatres();
  };

  const handleCreateShow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showForm.screenId) return;
    const now = new Date();
    const end = new Date(now.getTime() + 4 * 60 * 60 * 1000);
    await api.post(`/admin/screens/${showForm.screenId}/shows`, {
      movieTitle: showForm.movieTitle,
      showTimeLabel: showForm.showTimeLabel,
      startTime: now.toISOString(),
      endTime: end.toISOString(),
      orderingCutoffTime: end.toISOString(),
      status: 'active',
    });
    setMsg(`Active show "${showForm.movieTitle}" created!`);
    setShowForm({ ...showForm, movieTitle: '' });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Theatres & Screens</h2>
          <p className="text-sm text-[#8B909A]">Create theatres, add screens, and schedule active movie shows.</p>
        </div>
        <button
          onClick={openCreateModal}
          className="flex items-center gap-2 bg-[#C81E2B] hover:bg-[#E02433] text-white px-4 py-2 rounded-lg text-sm font-semibold"
        >
          <Plus className="w-4 h-4" /> Add Theatre
        </button>
      </div>

      {msg && <div className="p-3 bg-emerald-500/15 border border-emerald-500/30 rounded-lg text-sm text-emerald-300">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {theatres.map((t) => (
            <div
              key={t._id}
              onClick={() => selectTheatre(t)}
              className={`p-4 rounded-xl border cursor-pointer transition ${
                selectedTheatre?._id === t._id
                  ? 'bg-[#1B1E24] border-[#C81E2B]'
                  : 'bg-[#14161A] border-white/10 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-mono text-[#C81E2B]">{t.theatreCode}</span>
                  <h3 className="text-lg font-bold">{t.name}</h3>
                  <p className="text-xs text-[#8B909A]">{t.city}, {t.state} • Owner: {t.ownerName}</p>
                  {t.assignedPartners && t.assignedPartners.length > 0 && (
                    <p className="text-xs text-sky-400 mt-1">
                      Partner: {t.assignedPartners.map((p) => p.name).join(', ')}
                    </p>
                  )}
                </div>
                <div className="text-right text-xs space-y-1">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={(e) => openEditTheatreModal(t, e)}
                      title="Edit Theatre"
                      className="p-1.5 rounded-lg bg-[#0B0C0E] hover:bg-white/10 text-sky-400"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <div className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 inline-block uppercase">
                      {t.operatingStatus}
                    </div>
                  </div>
                  <div className="text-[#8B909A]">
                    {t.screensCount} Screens • {t.seatsCount} Seats • {t.activeQrCount} QRs
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-5">
          {!selectedTheatre ? (
            <div className="text-sm text-[#8B909A]">Select a theatre to manage its screens and active shows.</div>
          ) : (
            <>
              <div>
                <h3 className="font-bold text-lg">{selectedTheatre.name}</h3>
                <p className="text-xs text-[#8B909A]">Screens ({screens.length})</p>
              </div>

              <div className="space-y-2">
                {screens.map((s) => (
                  <div key={s._id} className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0C0E] border border-white/5 text-sm">
                    <div className="flex items-center gap-2">
                      <Monitor className="w-4 h-4 text-[#C81E2B]" />
                      <span>{s.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#8B909A]">
                        {s.seatsCount ?? s.capacity} seats • <span className="text-emerald-400">{s.qrCount ?? 0} QRs</span>
                      </span>
                      <button onClick={() => setEditingScreen(s)} title="Edit Screen" className="p-1 rounded hover:bg-white/10 text-sky-400">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDeleteScreen(s._id)} title="Delete Screen" className="p-1 rounded hover:bg-rose-500/20 text-rose-400">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddScreen} className="space-y-2 pt-3 border-t border-white/10">
                <div className="text-xs font-semibold uppercase text-[#8B909A]">Add Screen</div>
                <input
                  placeholder="Screen Name (e.g. Screen 2)"
                  required
                  value={newScreen.name}
                  onChange={(e) => setNewScreen({ ...newScreen, name: e.target.value })}
                  className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  placeholder="Screen #"
                  required
                  value={newScreen.screenNumber}
                  onChange={(e) => setNewScreen({ ...newScreen, screenNumber: Number(e.target.value) })}
                  className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                />
                <button className="w-full bg-[#1B1E24] hover:bg-[#C81E2B] py-2 rounded-lg text-sm font-medium transition">
                  + Add Screen
                </button>
              </form>

              {screens.length > 0 && (
                <form onSubmit={handleCreateShow} className="space-y-2 pt-3 border-t border-white/10">
                  <div className="text-xs font-semibold uppercase text-[#8B909A] flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5" /> Start Active Show Session
                  </div>
                  <select
                    required
                    value={showForm.screenId}
                    onChange={(e) => setShowForm({ ...showForm, screenId: e.target.value })}
                    className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="">Select Screen</option>
                    {screens.map((s) => (
                      <option key={s._id} value={s._id}>{s.name}</option>
                    ))}
                  </select>
                  <input
                    placeholder="Movie Title"
                    required
                    value={showForm.movieTitle}
                    onChange={(e) => setShowForm({ ...showForm, movieTitle: e.target.value })}
                    className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                  />
                  <input
                    placeholder="Show Time (e.g. 6:30 PM)"
                    required
                    value={showForm.showTimeLabel}
                    onChange={(e) => setShowForm({ ...showForm, showTimeLabel: e.target.value })}
                    className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                  />
                  <button className="w-full bg-[#C81E2B] hover:bg-[#E02433] py-2 rounded-lg text-sm font-semibold">
                    Activate Show Session
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSaveTheatre} className="bg-[#14161A] border border-white/15 rounded-2xl p-6 w-full max-w-lg space-y-3">
            <h3 className="text-lg font-bold">{editingTheatreId ? 'Edit Theatre' : 'Create New Theatre'}</h3>
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="Theatre Code (e.g. IMC002)" required disabled={!!editingTheatreId} value={form.theatreCode} onChange={(e) => setForm({ ...form, theatreCode: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm disabled:opacity-50" />
              <input placeholder="Theatre Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Owner Name" required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Contact Number" required value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm col-span-2" />
              <input placeholder="Full Address" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm col-span-2" />
              <input placeholder="City" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="State" required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Postal Code" required value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              <select value={form.operatingStatus} onChange={(e) => setForm({ ...form, operatingStatus: e.target.value })} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="maintenance">Maintenance</option>
              </select>
              <label className="flex items-center gap-2 text-sm col-span-2">
                <input type="checkbox" checked={form.codEnabled} onChange={(e) => setForm({ ...form, codEnabled: e.target.checked })} />
                COD Enabled
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg bg-[#1B1E24] text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#C81E2B] text-sm font-semibold">
                {editingTheatreId ? 'Update Theatre' : 'Save Theatre'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingScreen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSaveScreenEdit} className="bg-[#14161A] border border-white/15 rounded-2xl p-6 w-full max-w-sm space-y-3">
            <h3 className="text-lg font-bold">Edit Screen</h3>
            <input required value={editingScreen.name} onChange={(e) => setEditingScreen({ ...editingScreen, name: e.target.value })} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
            <input type="number" required value={editingScreen.screenNumber} onChange={(e) => setEditingScreen({ ...editingScreen, screenNumber: Number(e.target.value) })} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingScreen(null)} className="px-4 py-2 rounded-lg bg-[#1B1E24] text-sm">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#C81E2B] text-sm font-semibold">Save Screen</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
