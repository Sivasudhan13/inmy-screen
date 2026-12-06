import React, { useEffect, useState } from 'react';
import { api, downloadBlob } from '../lib/api';
import { BarChart3, Download, ShieldAlert } from 'lucide-react';

interface AnalyticsData {
  totalGenerated: number;
  activeCount: number;
  inactiveCount: number;
  revokedCount: number;
  totalScans: number;
  validScans: number;
  invalidScans: number;
  ordersFromScans: number;
  conversionRate: number;
  scansByTheatre: { theatreId: string; theatreName: string; scans: number; validScans: number }[];
  scansByScreen: { screenId: string; screenName: string; scans: number; validScans: number }[];
}

export function PartnerQrAnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);

  useEffect(() => {
    api.get('/partner/qr/analytics').then((res) => setData(res.data.data));
  }, []);

  if (!data) return <div className="text-[#8B909A]">Loading QR scan analytics...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[#C81E2B]" /> QR Scan Analytics
          </h2>
          <p className="text-sm text-[#8B909A]">Track seat QR validations, invalid attempts, and scan-to-order conversions.</p>
        </div>
        <button
          onClick={() => downloadBlob('/reports/qr?format=xlsx', 'partner-qr-analytics.xlsx')}
          className="bg-[#1B1E24] hover:bg-white/10 border border-white/10 px-4 py-2 rounded-lg text-sm flex items-center gap-1.5"
        >
          <Download className="w-4 h-4" /> Export Excel
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Total Generated</div><div className="text-2xl font-bold">{data.totalGenerated}</div></div>
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Active / Revoked</div><div className="text-2xl font-bold">{data.activeCount} / <span className="text-rose-400">{data.revokedCount}</span></div></div>
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Valid / Invalid Scans</div><div className="text-2xl font-bold text-emerald-400">{data.validScans} <span className="text-rose-400 text-base">/ {data.invalidScans}</span></div></div>
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-4"><div className="text-xs text-[#8B909A]">Scan → Order Conversion</div><div className="text-2xl font-bold text-sky-400">{data.conversionRate}%</div></div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
          <h3 className="font-bold mb-3">Theatre-wise Scans</h3>
          <div className="space-y-2">
            {data.scansByTheatre.map((t, i) => (
              <div key={i} className="flex justify-between text-sm p-2.5 rounded bg-[#0B0C0E]">
                <span>{t.theatreName || 'Assigned Theatre'}</span>
                <span className="text-[#8B909A]">{t.validScans} valid / {t.scans} total</span>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
          <h3 className="font-bold mb-3">Screen-wise Scans</h3>
          <div className="space-y-2">
            {data.scansByScreen.map((s, i) => (
              <div key={i} className="flex justify-between text-sm p-2.5 rounded bg-[#0B0C0E]">
                <span>{s.screenName || 'Screen'}</span>
                <span className="text-[#8B909A]">{s.validScans} valid / {s.scans} total</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PartnerQrRevokedAuditPage() {
  const [revokedQrs, setRevokedQrs] = useState<{ _id: string; seatId?: { seatCode: string }; screenId?: { name: string }; theatreId?: { name: string }; qrVersion: number; revokedAt?: string; revokeReason?: string }[]>([]);
  const [logs, setLogs] = useState<{ _id: string; action: string; entityType: string; createdAt: string }[]>([]);

  useEffect(() => {
    api.get('/partner/qr?status=revoked').then((res) => setRevokedQrs(res.data.data.items));
    api.get('/partner/qr/audit-logs').then((res) => setLogs(res.data.data));
  }, []);

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold flex items-center gap-2">
        <ShieldAlert className="w-6 h-6 text-[#C81E2B]" /> Revoked QRs & Audit Logs
      </h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
          <h3 className="font-bold mb-3">Revoked Seat QR Codes ({revokedQrs.length})</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {revokedQrs.length === 0 ? (
              <div className="text-xs text-[#8B909A]">No revoked QR codes.</div>
            ) : (
              revokedQrs.map((q) => (
                <div key={q._id} className="p-3 rounded-lg bg-[#0B0C0E] text-sm flex justify-between">
                  <div>
                    <div className="font-semibold">Seat {q.seatId?.seatCode} (v{q.qrVersion})</div>
                    <div className="text-xs text-[#8B909A]">{q.theatreId?.name} • {q.screenId?.name} • {q.revokeReason || 'Revoked'}</div>
                  </div>
                  <span className="text-xs text-rose-400">{q.revokedAt ? new Date(q.revokedAt).toLocaleDateString() : ''}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
          <h3 className="font-bold mb-3">Partner Activity & Audit Logs ({logs.length})</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {logs.map((l) => (
              <div key={l._id} className="p-3 rounded-lg bg-[#0B0C0E] text-sm flex justify-between">
                <div>
                  <div className="font-mono text-xs text-sky-400">{l.action}</div>
                  <div className="text-xs text-[#8B909A]">{l.entityType}</div>
                </div>
                <span className="text-xs text-[#8B909A]">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
