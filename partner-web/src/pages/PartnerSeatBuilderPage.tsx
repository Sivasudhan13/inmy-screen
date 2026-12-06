import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Grid3X3, QrCode, Sparkles, Plus, Monitor, Film } from 'lucide-react';

interface Seat {
  _id: string;
  rowLabel: string;
  seatCode: string;
  gridCol: number;
  seatType: string;
  qr?: { status: string; qrVersion: number } | null;
}

export function PartnerSeatBuilderPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [theatres, setTheatres] = useState<{ _id: string; name: string; theatreCode?: string }[]>([]);
  const [screens, setScreens] = useState<{ _id: string; name: string; screenNumber: number; aisleAfterColumns: number[]; seatsCount?: number; qrCount?: number }[]>([]);
  const [theatreId, setTheatreId] = useState('');
  const [screenId, setScreenId] = useState('');
  const [seats, setSeats] = useState<Seat[]>([]);
  const [newScreenName, setNewScreenName] = useState('');
  const [showAddScreen, setShowAddScreen] = useState(false);

  const [genMode, setGenMode] = useState<'count' | 'rows'>('count');
  const [totalSeatsInput, setTotalSeatsInput] = useState(24);
  const [startRow, setStartRow] = useState('A');
  const [endRow, setEndRow] = useState('C');
  const [seatsPerRow, setSeatsPerRow] = useState(8);
  const [aisleAfter, setAisleAfter] = useState('4');
  const [defaultSeatType, setDefaultSeatType] = useState('Regular');
  const [replaceExisting, setReplaceExisting] = useState(false);

  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [qrStats, setQrStats] = useState<{
    totalSeats: number;
    existingActiveQr: number;
    pendingQr: number;
    newQrGenerated: number;
    failed: number;
  } | null>(null);

  useEffect(() => {
    api.get('/partner/theatres').then((res) => {
      const list = res.data.data.theatres;
      setTheatres(list);
      if (list[0]) setTheatreId(list[0]._id);
    });
  }, []);

  const loadScreens = async (tid: string, preferScreenId?: string) => {
    const res = await api.get(`/partner/theatres/${tid}/screens`);
    const list = res.data.data;
    setScreens(list);
    if (preferScreenId && list.some((s: { _id: string }) => s._id === preferScreenId)) {
      setScreenId(preferScreenId);
    } else if (list[0]) {
      setScreenId(list[0]._id);
    } else {
      setScreenId('');
    }
  };

  useEffect(() => {
    if (!theatreId) return;
    loadScreens(theatreId, searchParams.get('screenId') || undefined);
  }, [theatreId]);

  const handleQuickAddScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!theatreId) {
      setErrMsg('No theatre is assigned to your partner account. Ask Super Admin to assign a theatre first.');
      return;
    }
    if (!newScreenName.trim()) {
      setErrMsg('Please enter a screen name.');
      return;
    }
    setErrMsg('');
    setBusy(true);
    try {
      const res = await api.post(`/partner/theatres/${theatreId}/screens`, {
        name: newScreenName.trim(),
        screenNumber: screens.length + 1,
      });
      setNewScreenName('');
      setShowAddScreen(false);
      await loadScreens(theatreId, res.data.data._id);
      setMsg(`Screen "${res.data.data.name}" added! Now create seats below.`);
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setErrMsg(m || 'Failed to add screen');
    } finally {
      setBusy(false);
    }
  };

  const loadSeats = async (sid: string) => {
    if (!sid) return setSeats([]);
    const res = await api.get(`/partner/screens/${sid}/seats`);
    setSeats(res.data.data);
  };

  useEffect(() => {
    loadSeats(screenId);
  }, [screenId]);

  const handleBulkSeats = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screenId) return;
    setErrMsg('');
    setMsg('');
    setBusy(true);
    try {
      const aisles = aisleAfter
        .split(',')
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => !isNaN(n));
      const payload =
        genMode === 'count'
          ? {
              totalSeats: totalSeatsInput,
              seatsPerRow,
              aisleAfterColumns: aisles,
              defaultSeatType,
              replaceExisting,
            }
          : {
              startRow,
              endRow,
              seatsPerRow,
              aisleAfterColumns: aisles,
              defaultSeatType,
              replaceExisting,
            };
      const res = await api.post(`/partner/screens/${screenId}/seats/bulk`, payload);
      setMsg(
        `Created ${res.data.data.createdCount} new seats. Total active seats on screen: ${res.data.data.totalCapacity}.`
      );
      await loadSeats(screenId);
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setErrMsg(m || 'Failed to create seats');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSeatType = async (seat: Seat) => {
    const order = ['Regular', 'Premium', 'Recliner', 'VIP'];
    const next = order[(order.indexOf(seat.seatType) + 1) % order.length];
    await api.put(`/partner/seats/${seat._id}`, { seatType: next });
    loadSeats(screenId);
  };

  const handleGenerateQr = async () => {
    if (!theatreId || !screenId) return;
    setErrMsg('');
    setMsg('');
    setBusy(true);
    try {
      const res = await api.post('/partner/qr/generate-bulk', {
        theatreId,
        screenId,
        mode: 'missing_only',
      });
      setQrStats(res.data.data);
      setMsg(
        `QR Generation complete: ${res.data.data.newQrGenerated} new QR codes generated for ${res.data.data.totalSeats} seats.`
      );
      await loadSeats(screenId);
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setErrMsg(m || 'Failed to generate QR codes');
    } finally {
      setBusy(false);
    }
  };

  const currentScreen = screens.find((s) => s._id === screenId);
  const aislesSet = new Set(currentScreen?.aisleAfterColumns || []);
  const rowsMap = new Map<string, Seat[]>();
  seats.forEach((s) => rowsMap.set(s.rowLabel, [...(rowsMap.get(s.rowLabel) || []), s]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Grid3X3 className="w-6 h-6 text-[#C81E2B]" /> IN MY SCREEN Partner — Seat Layout Builder
          </h2>
          <p className="text-sm text-[#8B909A]">
            Configure exact seat counts or row ranges, set aisle gaps & seat types, and generate individual Seat QR codes.
          </p>
        </div>

        {user?.permissions?.canGenerateQR !== false && (
          <button
            onClick={handleGenerateQr}
            disabled={busy || !screenId || seats.length === 0}
            className="bg-[#C81E2B] hover:bg-[#E02433] disabled:opacity-40 text-white px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2"
          >
            <QrCode className="w-4 h-4" /> GENERATE SEAT QR CODES ({seats.length} Seats)
          </button>
        )}
      </div>

      {/* Assigned Theatre (Auto-locked from Admin) & Screen Tabs */}
      <div className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-[#C81E2B]" />
            <span className="text-xs text-[#8B909A] uppercase">Assigned Theatre:</span>
            {theatres.length === 0 ? (
              <span className="font-bold text-sm text-rose-400">
                No theatre assigned yet — ask Admin to assign your theatre
              </span>
            ) : theatres.length === 1 ? (
              <span className="font-bold text-sm text-[#F7F3EB]">
                {theatres[0]?.name} {theatres[0]?.theatreCode ? `(${theatres[0].theatreCode})` : ''}
              </span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {theatres.map((t) => (
                  <button
                    key={t._id}
                    type="button"
                    onClick={() => setTheatreId(t._id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${theatreId === t._id ? 'bg-[#C81E2B] text-white' : 'bg-[#0B0C0E] text-[#8B909A]'}`}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {user?.permissions?.canManageScreens !== false && (
            <button
              type="button"
              onClick={() => setShowAddScreen((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-[#1B1E24] hover:bg-[#C81E2B] text-xs font-semibold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Add New Screen
            </button>
          )}
        </div>

        {showAddScreen && (
          <form onSubmit={handleQuickAddScreen} className="flex gap-2 pt-2 border-t border-white/10">
            <input
              placeholder="Enter Screen Name (e.g. Screen 2 - Dolby)"
              required
              value={newScreenName}
              onChange={(e) => setNewScreenName(e.target.value)}
              className="flex-1 bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
            />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#C81E2B] text-white text-xs font-semibold">
              Save Screen
            </button>
          </form>
        )}

        <div className="flex flex-wrap gap-2">
          {screens.length === 0 ? (
            <div className="text-xs text-[#8B909A]">No screens yet. Click "+ Add New Screen" above to create your first screen.</div>
          ) : (
            screens.map((s) => (
              <button
                key={s._id}
                type="button"
                onClick={() => setScreenId(s._id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold border flex items-center gap-2 transition ${
                  screenId === s._id
                    ? 'bg-[#C81E2B] border-[#C81E2B] text-white'
                    : 'bg-[#0B0C0E] border-white/10 text-[#F7F3EB] hover:border-white/30'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>{s.name}</span>
                <span className="opacity-75">({s.seatsCount ?? 0} seats • {s.qrCount ?? 0} QRs)</span>
              </button>
            ))
          )}
        </div>
      </div>

      {user?.permissions?.canManageSeats !== false && (
        <form onSubmit={handleBulkSeats} className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGenMode('count')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${genMode === 'count' ? 'bg-[#C81E2B] text-white' : 'bg-[#0B0C0E] text-[#8B909A]'}`}
              >
                By Number of Seats
              </button>
              <button
                type="button"
                onClick={() => setGenMode('rows')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${genMode === 'rows' ? 'bg-[#C81E2B] text-white' : 'bg-[#0B0C0E] text-[#8B909A]'}`}
              >
                By Row Range (A–Z)
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#8B909A] cursor-pointer">
              <input type="checkbox" checked={replaceExisting} onChange={(e) => setReplaceExisting(e.target.checked)} />
              Replace existing seats (only if no orders/QRs yet)
            </label>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
            {genMode === 'count' ? (
              <div className="md:col-span-2">
                <label className="text-xs text-[#8B909A] block mb-1">Number of Seats</label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={totalSeatsInput}
                  onChange={(e) => setTotalSeatsInput(Number(e.target.value))}
                  className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="text-xs text-[#8B909A] block mb-1">Start Row</label>
                  <input value={startRow} onChange={(e) => setStartRow(e.target.value.toUpperCase())} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-[#8B909A] block mb-1">End Row</label>
                  <input value={endRow} onChange={(e) => setEndRow(e.target.value.toUpperCase())} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
                </div>
              </>
            )}
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Seats / Row</label>
              <input type="number" min={1} max={40} value={seatsPerRow} onChange={(e) => setSeatsPerRow(Number(e.target.value))} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Aisle After Cols</label>
              <input value={aisleAfter} onChange={(e) => setAisleAfter(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Seat Type</label>
              <select value={defaultSeatType} onChange={(e) => setDefaultSeatType(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
                <option>Regular</option>
                <option>Premium</option>
                <option>Recliner</option>
                <option>VIP</option>
              </select>
            </div>
            <button type="submit" disabled={busy} className="bg-[#1B1E24] hover:bg-[#C81E2B] py-2 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5">
              <Sparkles className="w-4 h-4" /> Create Seats
            </button>
          </div>
        </form>
      )}

      {errMsg && <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-sm text-rose-300">{errMsg}</div>}
      {msg && <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-sm text-emerald-300">{msg}</div>}

      {qrStats && (
        <div className="grid grid-cols-5 gap-3 bg-[#14161A] border border-emerald-500/30 rounded-xl p-4 text-center">
          <div><div className="text-xs text-[#8B909A]">Total Seats</div><div className="text-xl font-bold">{qrStats.totalSeats}</div></div>
          <div><div className="text-xs text-[#8B909A]">Existing Active QR</div><div className="text-xl font-bold text-sky-400">{qrStats.existingActiveQr}</div></div>
          <div><div className="text-xs text-[#8B909A]">Pending QR</div><div className="text-xl font-bold text-amber-400">{qrStats.pendingQr}</div></div>
          <div><div className="text-xs text-[#8B909A]">New QR Generated</div><div className="text-xl font-bold text-emerald-400">{qrStats.newQrGenerated}</div></div>
          <div><div className="text-xs text-[#8B909A]">Failed</div><div className="text-xl font-bold text-rose-400">{qrStats.failed}</div></div>
        </div>
      )}

      <div className="bg-[#14161A] border border-white/10 rounded-xl p-6 overflow-x-auto">
        <div className="text-xs text-[#8B909A] text-center mb-4">
          Current Screen Seats: <strong className="text-[#F7F3EB]">{seats.length}</strong> (Green = Active QR generated; click any seat to cycle category)
        </div>
        <div className="space-y-2.5 min-w-max mx-auto flex flex-col items-center">
          {Array.from(rowsMap.entries()).map(([rowLabel, rowSeats]) => (
            <div key={rowLabel} className="flex items-center gap-2">
              <span className="w-6 text-xs font-bold text-[#8B909A]">{rowLabel}</span>
              <div className="flex items-center gap-1.5">
                {rowSeats.map((seat) => (
                  <React.Fragment key={seat._id}>
                    <button
                      type="button"
                      onClick={() => handleToggleSeatType(seat)}
                      className={`w-10 h-10 rounded-lg text-[11px] font-semibold flex flex-col items-center justify-center border ${
                        seat.qr?.status === 'active'
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
                          : 'bg-[#0B0C0E] border-white/15 text-[#F7F3EB]'
                      }`}
                    >
                      <span>{seat.seatCode}</span>
                      <span className="text-[8px] text-[#8B909A]">{seat.seatType.slice(0, 3)}</span>
                    </button>
                    {aislesSet.has(seat.gridCol) && <div className="w-6" />}
                  </React.Fragment>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
