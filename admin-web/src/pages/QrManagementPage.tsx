import React, { useEffect, useState } from 'react';
import { api, downloadBlob } from '../lib/api';
import { QrCode, Download, RefreshCw, Ban, CheckCircle, Archive } from 'lucide-react';

interface QrItem {
  _id: string;
  theatreId: { _id: string; name: string; theatreCode: string };
  screenId: { _id: string; name: string };
  seatId: { _id: string; seatCode: string; rowLabel: string; seatType: string };
  qrVersion: number;
  status: string;
  approvalStatus?: string;
  generatedByType?: string;
  totalScans: number;
  generatedAt: string;
  lastScannedAt?: string;
}

export function QrManagementPage() {
  const [qrs, setQrs] = useState<QrItem[]>([]);
  const [theatres, setTheatres] = useState<{ _id: string; name: string }[]>([]);
  const [theatreId, setTheatreId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [bulkStats, setBulkStats] = useState<{ totalSeats: number; existingActiveQr: number; newQrGenerated: number; failed: number } | null>(null);

  const loadData = async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (theatreId) params.set('theatreId', theatreId);
    if (statusFilter) params.set('status', statusFilter);
    const res = await api.get(`/admin/qr?${params.toString()}`);
    setQrs(res.data.data.items);
    setLoading(false);
  };

  useEffect(() => {
    api.get('/admin/theatres').then((res) => setTheatres(res.data.data));
  }, []);

  useEffect(() => {
    loadData();
  }, [theatreId, statusFilter]);

  const handleBulkGenerate = async () => {
    const res = await api.post('/admin/qr/generate-bulk', {
      theatreId: theatreId || undefined,
      mode: 'missing_only',
    });
    setBulkStats(res.data.data);
    loadData();
  };

  const handleRegenerate = async (id: string) => {
    await api.post(`/admin/qr/${id}/regenerate`, { reason: 'Admin regenerated from QR Center' });
    loadData();
  };

  const handleRevoke = async (id: string) => {
    await api.post(`/admin/qr/${id}/revoke`, { reason: 'Revoked by Admin' });
    loadData();
  };

  const handleStatusToggle = async (id: string, current: string) => {
    const next = current === 'active' ? 'inactive' : 'active';
    await api.patch(`/admin/qr/${id}/status`, { status: next });
    loadData();
  };

  const handleApprove = async (id: string) => {
    await api.post(`/admin/qr/${id}/approve`);
    loadData();
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const apiToken = localStorage.getItem('ims_admin_token') || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <QrCode className="w-6 h-6 text-[#C81E2B]" /> Central Seat QR Code Management
          </h2>
          <p className="text-sm text-[#8B909A]">Generate, preview, download (PNG/SVG/PDF/ZIP), revoke, and atomically regenerate seat QR codes.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleBulkGenerate}
            className="bg-[#C81E2B] hover:bg-[#E02433] text-white px-4 py-2 rounded-lg text-sm font-semibold"
          >
            Generate Missing QRs
          </button>
          <button
            onClick={() =>
              downloadBlob(
                `/admin/qr/download?format=zip${theatreId ? `&theatreId=${theatreId}` : ''}${
                  selectedIds.length ? `&qrIds=${selectedIds.join(',')}` : ''
                }`,
                'inmyscreen-qr-codes.zip'
              )
            }
            className="bg-[#1B1E24] hover:bg-white/10 border border-white/10 px-4 py-2 rounded-lg text-sm flex items-center gap-1.5"
          >
            <Archive className="w-4 h-4" /> Download ZIP ({selectedIds.length || 'All'})
          </button>
          <button
            onClick={() =>
              downloadBlob(
                `/admin/qr/download?format=pdf${theatreId ? `&theatreId=${theatreId}` : ''}${
                  selectedIds.length ? `&qrIds=${selectedIds.join(',')}` : ''
                }`,
                'inmyscreen-qr-codes.pdf'
              )
            }
            className="bg-[#1B1E24] hover:bg-white/10 border border-white/10 px-4 py-2 rounded-lg text-sm flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Download PDF
          </button>
        </div>
      </div>

      {bulkStats && (
        <div className="grid grid-cols-4 gap-3 bg-[#14161A] border border-emerald-500/30 rounded-xl p-4 text-center">
          <div><div className="text-xs text-[#8B909A]">Total Seats</div><div className="text-xl font-bold">{bulkStats.totalSeats}</div></div>
          <div><div className="text-xs text-[#8B909A]">Existing Active QR</div><div className="text-xl font-bold text-sky-400">{bulkStats.existingActiveQr}</div></div>
          <div><div className="text-xs text-[#8B909A]">New QR Generated</div><div className="text-xl font-bold text-emerald-400">{bulkStats.newQrGenerated}</div></div>
          <div><div className="text-xs text-[#8B909A]">Failed</div><div className="text-xl font-bold text-rose-400">{bulkStats.failed}</div></div>
        </div>
      )}

      <div className="flex flex-wrap gap-3 bg-[#14161A] border border-white/10 rounded-xl p-4">
        <select value={theatreId} onChange={(e) => setTheatreId(e.target.value)} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
          <option value="">All Theatres</option>
          {theatres.map((t) => (
            <option key={t._id} value={t._id}>{t.name}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="suspended">Suspended</option>
          <option value="revoked">Revoked</option>
        </select>
      </div>

      {loading ? (
        <div className="text-[#8B909A]">Loading QR grid...</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {qrs.map((qr) => (
            <div key={qr._id} className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(qr._id)}
                    onChange={() => toggleSelect(qr._id)}
                  />
                  <div>
                    <div className="font-bold text-base">SEAT {qr.seatId?.seatCode}</div>
                    <div className="text-xs text-[#8B909A]">{qr.theatreId?.name} • {qr.screenId?.name}</div>
                  </div>
                </label>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded uppercase font-semibold ${
                    qr.status === 'active'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : qr.status === 'revoked'
                      ? 'bg-rose-500/15 text-rose-400'
                      : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  {qr.status} v{qr.qrVersion}
                </span>
              </div>

              <div className="bg-white rounded-lg p-3 flex items-center justify-center">
                <img
                  src={`/api/v1/admin/qr/${qr._id}/image?format=png&t=${encodeURIComponent(apiToken)}`}
                  alt={`QR ${qr.seatId?.seatCode}`}
                  className="w-32 h-32 object-contain"
                  onError={(e) => {
                    // Fallback: fetch with Authorization header if needed
                    const img = e.currentTarget;
                    if (img.dataset.fetched) return;
                    img.dataset.fetched = '1';
                    api.get(`/admin/qr/${qr._id}/image?format=png`, { responseType: 'blob' }).then((r) => {
                      img.src = URL.createObjectURL(r.data);
                    });
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-[#8B909A]">
                <span>Scans: {qr.totalScans} • By: {qr.generatedByType || 'admin'}</span>
                <span>{qr.seatId?.seatType}</span>
              </div>
              {qr.approvalStatus === 'pending_approval' && (
                <button
                  onClick={() => handleApprove(qr._id)}
                  className="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-emerald-500/20 text-amber-300 hover:text-emerald-300 text-xs font-bold"
                >
                  Approve Partner QR
                </button>
              )}

              <div className="grid grid-cols-4 gap-1.5 pt-1">
                <button
                  onClick={() => downloadBlob(`/admin/qr/download?qrId=${qr._id}&format=png`, `${qr.seatId?.seatCode}.png`)}
                  title="Download PNG"
                  className="p-2 rounded bg-[#0B0C0E] hover:bg-white/10 flex items-center justify-center text-xs"
                >
                  PNG
                </button>
                <button
                  onClick={() => downloadBlob(`/admin/qr/download?qrId=${qr._id}&format=svg`, `${qr.seatId?.seatCode}.svg`)}
                  title="Download SVG"
                  className="p-2 rounded bg-[#0B0C0E] hover:bg-white/10 flex items-center justify-center text-xs"
                >
                  SVG
                </button>
                <button
                  onClick={() => handleStatusToggle(qr._id, qr.status)}
                  disabled={qr.status === 'revoked'}
                  title="Toggle Active/Inactive"
                  className="p-2 rounded bg-[#0B0C0E] hover:bg-white/10 disabled:opacity-30 flex items-center justify-center"
                >
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                </button>
                {qr.status !== 'revoked' ? (
                  <button
                    onClick={() => handleRevoke(qr._id)}
                    title="Revoke QR"
                    className="p-2 rounded bg-[#0B0C0E] hover:bg-rose-500/20 flex items-center justify-center"
                  >
                    <Ban className="w-3.5 h-3.5 text-rose-400" />
                  </button>
                ) : (
                  <button
                    onClick={() => handleRegenerate(qr._id)}
                    title="Regenerate QR"
                    className="p-2 rounded bg-[#0B0C0E] hover:bg-sky-500/20 flex items-center justify-center"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
