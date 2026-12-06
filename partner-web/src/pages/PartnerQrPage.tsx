import React, { useEffect, useState } from 'react';
import { api, downloadBlob } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { QrCode, Printer, RefreshCw, Download, Ban } from 'lucide-react';

interface PartnerQrItem {
  _id: string;
  theatreId: { _id: string; name: string };
  screenId: { _id: string; name: string };
  seatId: { _id: string; seatCode: string; seatType: string };
  status: string;
  approvalStatus?: string;
  qrVersion: number;
  totalScans: number;
}

function QrImagePreview({ qrId, seatCode }: { qrId: string; seatCode: string }) {
  const [src, setSrc] = useState<string>('');
  useEffect(() => {
    let active = true;
    let objUrl = '';
    api.get(`/partner/qr/${qrId}/image?format=png`, { responseType: 'blob' }).then((res) => {
      if (!active) return;
      objUrl = URL.createObjectURL(res.data);
      setSrc(objUrl);
    }).catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [qrId]);

  if (!src) {
    return <div className="w-28 h-28 bg-neutral-100 animate-pulse rounded" />;
  }
  return <img src={src} alt={`Seat ${seatCode} QR`} className="w-28 h-28 object-contain" />;
}

export function PartnerQrPage() {
  const { user } = useAuth();
  const [theatres, setTheatres] = useState<{ _id: string; name: string }[]>([]);
  const [screens, setScreens] = useState<{ _id: string; name: string }[]>([]);
  const [theatreId, setTheatreId] = useState('');
  const [screenId, setScreenId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [qrs, setQrs] = useState<PartnerQrItem[]>([]);
  const [analytics, setAnalytics] = useState<{
    totalGenerated: number;
    activeCount: number;
    totalScans: number;
    validScans: number;
  } | null>(null);
  const [genStats, setGenStats] = useState<{
    totalSeats: number;
    existingActiveQr: number;
    pendingQr: number;
    newQrGenerated: number;
    failed: number;
  } | null>(null);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/partner/theatres').then((res) => {
      const list = res.data.data.theatres;
      setTheatres(list);
      if (list[0]) setTheatreId(list[0]._id);
    });
  }, []);

  useEffect(() => {
    if (!theatreId) return;
    api.get(`/partner/theatres/${theatreId}/screens`).then((res) => {
      setScreens(res.data.data);
      setScreenId('');
    });
  }, [theatreId]);

  const load = async () => {
    const params = new URLSearchParams();
    if (theatreId) params.set('theatreId', theatreId);
    if (screenId) params.set('screenId', screenId);
    if (statusFilter) params.set('status', statusFilter);

    const [qRes, aRes] = await Promise.all([
      api.get(`/partner/qr?${params.toString()}`),
      api.get('/partner/qr/analytics'),
    ]);
    setQrs(qRes.data.data.items);
    setAnalytics(aRes.data.data);
  };

  useEffect(() => {
    load();
  }, [theatreId, screenId, statusFilter]);

  const handleGenerateAllMissing = async () => {
    if (!theatreId) return;
    setErrMsg('');
    setMsg('');
    setBusy(true);
    try {
      const res = await api.post('/partner/qr/generate-bulk', {
        theatreId,
        screenId: screenId || undefined,
        mode: 'missing_only',
      });
      setGenStats(res.data.data);
      setMsg(`Generated ${res.data.data.newQrGenerated} new QR code(s).`);
      await load();
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      setErrMsg(m || 'Failed to generate QR codes');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async (id: string) => {
    setErrMsg('');
    await api.post(`/partner/qr/${id}/regenerate`, { reason: 'Partner regenerated QR' });
    setMsg('QR regenerated successfully.');
    load();
  };

  const handleRevoke = async (id: string) => {
    setErrMsg('');
    await api.post(`/partner/qr/${id}/revoke`, { reason: 'Partner revoked QR' });
    setMsg('QR revoked.');
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <QrCode className="w-6 h-6 text-[#C81E2B]" /> IN MY SCREEN Partner — Seat QR Codes
          </h2>
          <p className="text-sm text-[#8B909A]">
            Generate unique seat QR codes, preview labels, download PNG/SVG/ZIP, and print A4 PDF sheets.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {user?.permissions?.canGenerateQR !== false && (
            <button
              onClick={handleGenerateAllMissing}
              disabled={busy || !theatreId}
              className="bg-[#C81E2B] hover:bg-[#E02433] disabled:opacity-40 px-4 py-2 rounded-lg text-sm font-semibold"
            >
              {busy ? 'Generating...' : 'Generate Missing QRs'}
            </button>
          )}
          {user?.permissions?.canDownloadQR !== false && (
            <button
              onClick={() =>
                downloadBlob(
                  `/partner/qr/download?format=zip${theatreId ? `&theatreId=${theatreId}` : ''}${screenId ? `&screenId=${screenId}` : ''}`,
                  'theatre-qr-codes.zip'
                )
              }
              className="bg-[#1B1E24] hover:bg-white/10 px-4 py-2 rounded-lg text-sm flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" /> Download ZIP
            </button>
          )}
          {user?.permissions?.canPrintQR !== false && (
            <button
              onClick={() =>
                downloadBlob('/partner/qr/print-pdf', 'theatre-printable-qr-labels.pdf', 'POST', {
                  theatreId: theatreId || undefined,
                  screenId: screenId || undefined,
                  template: 'a4_grid',
                  labelsPerPage: 8,
                })
              }
              className="bg-[#1B1E24] hover:bg-white/10 px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" /> Print PDF Labels
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#14161A] border border-white/10 rounded-xl p-4">
        <select value={theatreId} onChange={(e) => setTheatreId(e.target.value)} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
          {theatres.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
        </select>
        <select value={screenId} onChange={(e) => setScreenId(e.target.value)} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
          <option value="">All Screens</option>
          {screens.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="generated">Pending Approval</option>
          <option value="revoked">Revoked</option>
        </select>
      </div>

      {errMsg && <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-sm text-rose-300">{errMsg}</div>}
      {msg && <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-sm text-emerald-300">{msg}</div>}

      {genStats && (
        <div className="grid grid-cols-5 gap-3 bg-[#14161A] border border-emerald-500/30 rounded-xl p-4 text-center">
          <div><div className="text-xs text-[#8B909A]">Total Seats</div><div className="text-xl font-bold">{genStats.totalSeats}</div></div>
          <div><div className="text-xs text-[#8B909A]">Existing Active QR</div><div className="text-xl font-bold text-sky-400">{genStats.existingActiveQr}</div></div>
          <div><div className="text-xs text-[#8B909A]">Pending QR</div><div className="text-xl font-bold text-amber-400">{genStats.pendingQr}</div></div>
          <div><div className="text-xs text-[#8B909A]">New QR Generated</div><div className="text-xl font-bold text-emerald-400">{genStats.newQrGenerated}</div></div>
          <div><div className="text-xs text-[#8B909A]">Failed</div><div className="text-xl font-bold text-rose-400">{genStats.failed}</div></div>
        </div>
      )}

      {analytics && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Total QRs</div><div className="text-xl font-bold">{analytics.totalGenerated}</div></div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Active QRs</div><div className="text-xl font-bold text-emerald-400">{analytics.activeCount}</div></div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Total Scans</div><div className="text-xl font-bold">{analytics.totalScans}</div></div>
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Valid Scans</div><div className="text-xl font-bold text-sky-400">{analytics.validScans}</div></div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {qrs.map((qr) => (
          <div key={qr._id} className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex justify-between items-start">
              <div>
                <div className="font-bold text-base">SEAT {qr.seatId?.seatCode}</div>
                <div className="text-xs text-[#8B909A]">{qr.theatreId?.name} • {qr.screenId?.name}</div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded uppercase font-semibold ${
                qr.status === 'active' ? 'bg-emerald-500/15 text-emerald-300' : qr.status === 'revoked' ? 'bg-rose-500/15 text-rose-300' : 'bg-amber-500/15 text-amber-300'
              }`}>
                {qr.status} v{qr.qrVersion}
              </span>
            </div>

            <div className="bg-white rounded-lg p-3 flex flex-col items-center justify-center text-black">
              <div className="text-[9px] font-black tracking-widest mb-1">IN MY SCREEN</div>
              <QrImagePreview qrId={qr._id} seatCode={qr.seatId?.seatCode || ''} />
              <div className="text-[9px] font-bold mt-1">SCAN TO ORDER FOOD</div>
            </div>

            <div className="flex justify-between text-xs text-[#8B909A]">
              <span>Scans: {qr.totalScans}</span>
              <span>{qr.seatId?.seatType}</span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {user?.permissions?.canDownloadQR !== false && (
                <>
                  <button onClick={() => downloadBlob(`/partner/qr/download?qrId=${qr._id}&format=png`, `${qr.seatId?.seatCode}.png`)} className="py-1.5 rounded bg-[#0B0C0E] hover:bg-white/10 text-xs">
                    PNG
                  </button>
                  <button onClick={() => downloadBlob(`/partner/qr/download?qrId=${qr._id}&format=svg`, `${qr.seatId?.seatCode}.svg`)} className="py-1.5 rounded bg-[#0B0C0E] hover:bg-white/10 text-xs">
                    SVG
                  </button>
                </>
              )}
              {user?.permissions?.canRegenerateQR !== false && (
                <button onClick={() => handleRegenerate(qr._id)} title="Regenerate QR" className="py-1.5 rounded bg-[#0B0C0E] hover:bg-sky-500/20 flex items-center justify-center">
                  <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
                </button>
              )}
              {user?.permissions?.canRevokeQR !== false && qr.status !== 'revoked' && (
                <button onClick={() => handleRevoke(qr._id)} title="Revoke QR" className="py-1.5 rounded bg-[#0B0C0E] hover:bg-rose-500/20 flex items-center justify-center">
                  <Ban className="w-3.5 h-3.5 text-rose-400" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
