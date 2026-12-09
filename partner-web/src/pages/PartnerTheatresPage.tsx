import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Film, Monitor, CalendarClock, Plus, ArrowRight, Pencil, Trash2 } from 'lucide-react';

interface Theatre {
  _id: string;
  name: string;
  theatreCode: string;
  city: string;
  managerPhone?: string;
  contactNumber?: string;
}

interface Screen {
  _id: string;
  name: string;
  screenNumber: number;
  capacity: number;
  seatsCount?: number;
  qrCount?: number;
}

export function PartnerTheatresPage() {
  const { user } = useAuth();
  const [theatres, setTheatres] = useState<Theatre[]>([]);
  const [selectedTheatre, setSelectedTheatre] = useState<Theatre | null>(null);
  const [screens, setScreens] = useState<Screen[]>([]);
  const [editingScreen, setEditingScreen] = useState<Screen | null>(null);
  const [newScreen, setNewScreen] = useState({ name: '', screenNumber: 1 });
  const [showForm, setShowForm] = useState({ screenId: '', movieTitle: '', showTimeLabel: '6:30 PM' });
  const [managerPhone, setManagerPhone] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/partner/theatres').then((res) => {
      const list = res.data.data.theatres as Theatre[];
      setTheatres(list);
      if (list[0]) setSelectedTheatre(list[0]);
    });
  }, []);

  const loadScreens = async (tid: string) => {
    const res = await api.get(`/partner/theatres/${tid}/screens`);
    setScreens(res.data.data);
  };

  useEffect(() => {
    if (selectedTheatre) {
      loadScreens(selectedTheatre._id);
      setManagerPhone(selectedTheatre.managerPhone || selectedTheatre.contactNumber || '');
    }
  }, [selectedTheatre]);

  const handleAddScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTheatre) return;
    await api.post(`/partner/theatres/${selectedTheatre._id}/screens`, newScreen);
    setMsg(`Screen "${newScreen.name}" created!`);
    setNewScreen({ name: '', screenNumber: screens.length + 2 });
    loadScreens(selectedTheatre._id);
  };

  const handleSaveScreenEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingScreen || !selectedTheatre) return;
    await api.put(`/partner/screens/${editingScreen._id}`, {
      name: editingScreen.name,
      screenNumber: editingScreen.screenNumber,
    });
    setEditingScreen(null);
    setMsg('Screen updated!');
    loadScreens(selectedTheatre._id);
  };

  const handleDeleteScreen = async (screenId: string) => {
    if (!selectedTheatre || !window.confirm('Delete this screen and its seats?')) return;
    await api.delete(`/partner/screens/${screenId}`);
    setMsg('Screen deleted!');
    loadScreens(selectedTheatre._id);
  };

  const handleStartShow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showForm.screenId) return;
    await api.post(`/partner/screens/${showForm.screenId}/shows`, {
      movieTitle: showForm.movieTitle,
      showTimeLabel: showForm.showTimeLabel,
    });
    setMsg(`Active show "${showForm.movieTitle}" started!`);
    setShowForm({ ...showForm, movieTitle: '' });
  };

  const handleSaveManagerPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTheatre || managerPhone.trim().length < 10) return;
    setSavingPhone(true);
    try {
      const res = await api.patch(`/partner/theatres/${selectedTheatre._id}/manager-phone`, {
        managerPhone: managerPhone.trim(),
      });
      const updated = res.data.data as Theatre;
      setTheatres((prev) => prev.map((t) => (t._id === updated._id ? { ...t, managerPhone: updated.managerPhone } : t)));
      setSelectedTheatre((prev) => (prev ? { ...prev, managerPhone: updated.managerPhone } : prev));
      setMsg('Theatre Manager Support Phone updated!');
    } finally {
      setSavingPhone(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Film className="w-6 h-6 text-[#C81E2B]" /> My Assigned Theatres & Screens
        </h2>
        <p className="text-sm text-[#8B909A]">Manage screens and active show sessions for your assigned theatres.</p>
      </div>

      {msg && <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-sm text-emerald-300">{msg}</div>}

      <div className="flex flex-wrap gap-2">
        {theatres.map((t) => (
          <button
            key={t._id}
            onClick={() => setSelectedTheatre(t)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold border transition ${
              selectedTheatre?._id === t._id
                ? 'bg-[#C81E2B] border-[#C81E2B] text-white'
                : 'bg-[#14161A] border-white/10 text-[#8B909A]'
            }`}
          >
            {t.name} ({t.theatreCode})
          </button>
        ))}
      </div>

      {selectedTheatre && (
        <div className="space-y-6">
          <form onSubmit={handleSaveManagerPhone} className="bg-[#14161A] border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-bold uppercase text-[#8B909A] mb-1">
                Theatre Manager Phone (Shown as Customer Support Number)
              </label>
              <input
                value={managerPhone}
                onChange={(e) => setManagerPhone(e.target.value)}
                placeholder="e.g. +91 98765 43210"
                required
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={savingPhone}
              className="px-5 py-2 rounded-lg bg-[#C81E2B] hover:bg-[#b01824] text-white text-xs font-bold shrink-0"
            >
              {savingPhone ? 'Saving...' : 'Save Support Number'}
            </button>
          </form>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            {screens.map((s) => (
              <div key={s._id} className="bg-[#14161A] border border-white/10 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Monitor className="w-5 h-5 text-[#C81E2B]" />
                  <div>
                    <div className="font-bold">{s.name}</div>
                    <div className="text-xs text-[#8B909A]">Screen #{s.screenNumber}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right text-xs">
                    <div className="font-semibold">{s.seatsCount ?? s.capacity} Seats</div>
                    <div className="text-emerald-400">{s.qrCount ?? 0} QR Codes</div>
                  </div>
                  {user?.permissions?.canManageScreens !== false && (
                    <>
                      <button onClick={() => setEditingScreen(s)} title="Edit Screen" className="p-1.5 rounded-lg bg-[#0B0C0E] hover:bg-white/10 text-sky-400">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDeleteScreen(s._id)} title="Delete Screen" className="p-1.5 rounded-lg bg-[#0B0C0E] hover:bg-rose-500/20 text-rose-400">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <Link
                    to={`/seat-builder?screenId=${s._id}`}
                    className="px-3 py-1.5 rounded-lg bg-[#1B1E24] hover:bg-[#C81E2B] text-xs font-semibold flex items-center gap-1 transition"
                  >
                    Seats & QRs <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-5">
            {user?.permissions?.canManageScreens !== false && (
              <form onSubmit={handleAddScreen} className="space-y-2.5">
                <div className="text-xs font-bold uppercase text-[#8B909A] flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add Screen
                </div>
                <input
                  placeholder="Screen Name (e.g. Screen 2)"
                  required
                  value={newScreen.name}
                  onChange={(e) => setNewScreen({ ...newScreen, name: e.target.value })}
                  className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  required
                  value={newScreen.screenNumber}
                  onChange={(e) => setNewScreen({ ...newScreen, screenNumber: Number(e.target.value) })}
                  className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                />
                <button className="w-full py-2 rounded-lg bg-[#1B1E24] hover:bg-[#C81E2B] text-sm font-semibold transition">
                  Create Screen
                </button>
              </form>
            )}

            <form onSubmit={handleStartShow} className="space-y-2.5 pt-4 border-t border-white/10">
              <div className="text-xs font-bold uppercase text-[#8B909A] flex items-center gap-1">
                <CalendarClock className="w-3.5 h-3.5" /> Start Active Show
              </div>
              <select
                required
                value={showForm.screenId}
                onChange={(e) => setShowForm({ ...showForm, screenId: e.target.value })}
                className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Select Screen</option>
                {screens.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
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
              <button className="w-full py-2 rounded-lg bg-[#C81E2B] hover:bg-[#E02433] text-sm font-semibold">
                Activate Show
              </button>
            </form>
          </div>
        </div>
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
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#C81E2B] text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
