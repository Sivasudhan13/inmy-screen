import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { QrCode, Sparkles, Grid3X3 } from 'lucide-react';

interface Theatre { _id: string; name: string; }
interface Screen { _id: string; name: string; aisleAfterColumns: number[]; }
interface Seat {
  _id: string;
  rowLabel: string;
  seatNumber: number;
  seatCode: string;
  gridRow: number;
  gridCol: number;
  seatType: string;
  isAisleGap: boolean;
  isAvailable: boolean;
  isActive: boolean;
  qr?: { _id: string; status: string; qrVersion: number } | null;
}

export function SeatBuilderPage() {
  const [theatres, setTheatres] = useState<Theatre[]>([]);
  const [screens, setScreens] = useState<Screen[]>([]);
  const [theatreId, setTheatreId] = useState('');
  const [screenId, setScreenId] = useState('');
  const [seats, setSeats] = useState<Seat[]>([]);

  const [startRow, setStartRow] = useState('A');
  const [endRow, setEndRow] = useState('E');
  const [seatsPerRow, setSeatsPerRow] = useState(10);
  const [aisleAfter, setAisleAfter] = useState('5');
  const [defaultSeatType, setDefaultSeatType] = useState('Regular');
  const [statusMsg, setStatusMsg] = useState('');
  const [qrStats, setQrStats] = useState<{ totalSeats: number; existingActiveQr: number; newQrGenerated: number; failed: number } | null>(null);

  useEffect(() => {
    api.get('/admin/theatres').then((res) => {
      setTheatres(res.data.data);
      if (res.data.data[0]) setTheatreId(res.data.data[0]._id);
    });
  }, []);

  useEffect(() => {
    if (!theatreId) return;
    api.get(`/admin/theatres/${theatreId}/screens`).then((res) => {
      setScreens(res.data.data);
      if (res.data.data[0]) setScreenId(res.data.data[0]._id);
      else setScreenId('');
    });
  }, [theatreId]);

  const loadSeats = async (sid: string) => {
    if (!sid) return setSeats([]);
    const res = await api.get(`/admin/screens/${sid}/seats`);
    setSeats(res.data.data);
  };

  useEffect(() => {
    loadSeats(screenId);
  }, [screenId]);

  const handleBulkCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screenId) return;
    const aisles = aisleAfter
      .split(',')
      .map((n) => parseInt(n.trim(), 10))
      .filter((n) => !isNaN(n));
    const res = await api.post(`/admin/screens/${screenId}/seats/bulk`, {
      startRow,
      endRow,
      seatsPerRow,
      aisleAfterColumns: aisles,
      defaultSeatType,
    });
    setStatusMsg(`Generated ${res.data.data.createdCount} seats (Total capacity: ${res.data.data.totalCapacity}).`);
    loadSeats(screenId);
  };

  const handleToggleSeatType = async (seat: Seat) => {
    const order = ['Regular', 'Premium', 'Recliner', 'VIP'];
    const next = order[(order.indexOf(seat.seatType) + 1) % order.length];
    await api.put(`/admin/seats/${seat._id}`, { seatType: next });
    loadSeats(screenId);
  };

  const handleGenerateQrCodes = async () => {
    if (!screenId) return;
    const res = await api.post('/admin/qr/generate-bulk', {
      theatreId,
      screenId,
      mode: 'missing_only',
    });
    setQrStats(res.data.data);
    setStatusMsg('Seat QR generation completed!');
    loadSeats(screenId);
  };

  const currentScreen = screens.find((s) => s._id === screenId);
  const aislesSet = new Set(currentScreen?.aisleAfterColumns || []);

  // Group seats by rowLabel
  const rowsMap = new Map<string, Seat[]>();
  for (const s of seats) {
    rowsMap.set(s.rowLabel, [...(rowsMap.get(s.rowLabel) || []), s]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Grid3X3 className="w-6 h-6 text-[#C81E2B]" /> Visual Screen & Seat Layout Builder
          </h2>
          <p className="text-sm text-[#8B909A]">
            Configure rows, aisle gaps, seat categories (click any seat to cycle category), and generate individual Seat QR codes.
          </p>
        </div>

        <button
          onClick={handleGenerateQrCodes}
          disabled={!screenId || seats.length === 0}
          className="flex items-center gap-2 bg-[#C81E2B] hover:bg-[#E02433] disabled:opacity-40 text-white font-semibold px-5 py-2.5 rounded-lg shadow-lg transition"
        >
          <QrCode className="w-4 h-4" /> GENERATE SEAT QR CODES
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#14161A] border border-white/10 rounded-xl p-4">
        <div>
          <label className="text-xs text-[#8B909A] block mb-1">Theatre</label>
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
          <label className="text-xs text-[#8B909A] block mb-1">Screen</label>
          <select
            value={screenId}
            onChange={(e) => setScreenId(e.target.value)}
            className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm"
          >
            {screens.map((s) => (
              <option key={s._id} value={s._id}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>

      <form onSubmit={handleBulkCreate} className="bg-[#14161A] border border-white/10 rounded-xl p-4 grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
        <div>
          <label className="text-xs text-[#8B909A] block mb-1">Start Row</label>
          <input value={startRow} onChange={(e) => setStartRow(e.target.value.toUpperCase())} maxLength={2} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs text-[#8B909A] block mb-1">End Row</label>
          <input value={endRow} onChange={(e) => setEndRow(e.target.value.toUpperCase())} maxLength={2} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs text-[#8B909A] block mb-1">Seats / Row</label>
          <input type="number" min={1} max={40} value={seatsPerRow} onChange={(e) => setSeatsPerRow(Number(e.target.value))} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs text-[#8B909A] block mb-1">Aisle After Cols</label>
          <input placeholder="e.g. 4, 8" value={aisleAfter} onChange={(e) => setAisleAfter(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs text-[#8B909A] block mb-1">Default Type</label>
          <select value={defaultSeatType} onChange={(e) => setDefaultSeatType(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
            <option>Regular</option>
            <option>Premium</option>
            <option>Recliner</option>
            <option>VIP</option>
          </select>
        </div>
        <button type="submit" className="bg-[#1B1E24] hover:bg-[#C81E2B] text-white py-2 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition">
          <Sparkles className="w-4 h-4" /> Bulk Create Seats
        </button>
      </form>

      {statusMsg && <div className="p-3 bg-emerald-500/15 border border-emerald-500/30 rounded-lg text-sm text-emerald-300">{statusMsg}</div>}

      {qrStats && (
        <div className="grid grid-cols-4 gap-3 bg-[#14161A] border border-emerald-500/30 rounded-xl p-4 text-center">
          <div><div className="text-xs text-[#8B909A]">Total Seats</div><div className="text-xl font-bold">{qrStats.totalSeats}</div></div>
          <div><div className="text-xs text-[#8B909A]">Existing Active QR</div><div className="text-xl font-bold text-sky-400">{qrStats.existingActiveQr}</div></div>
          <div><div className="text-xs text-[#8B909A]">New QR Generated</div><div className="text-xl font-bold text-emerald-400">{qrStats.newQrGenerated}</div></div>
          <div><div className="text-xs text-[#8B909A]">Failed</div><div className="text-xl font-bold text-rose-400">{qrStats.failed}</div></div>
        </div>
      )}

      <div className="bg-[#14161A] border border-white/10 rounded-xl p-6 overflow-x-auto">
        <div className="max-w-3xl mx-auto mb-8">
          <div className="h-2 bg-gradient-to-r from-transparent via-[#C81E2B] to-transparent rounded-full mb-2" />
          <p className="text-center text-xs tracking-[0.3em] text-[#8B909A] uppercase">
            {currentScreen?.name || 'SCREEN'} — EYES THIS WAY
          </p>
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
                      title={`${seat.seatCode} • ${seat.seatType} • ${seat.qr ? `QR v${seat.qr.qrVersion} (${seat.qr.status})` : 'No QR'}`}
                      className={`w-10 h-10 rounded-lg text-[11px] font-semibold flex flex-col items-center justify-center border transition ${
                        seat.qr?.status === 'active'
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
                          : 'bg-[#0B0C0E] border-white/15 text-[#F7F3EB]'
                      } hover:border-[#C81E2B]`}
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
