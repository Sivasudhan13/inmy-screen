import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, Phone, MapPin, User, CheckCircle2, Clock } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface SosAlertItem {
  _id: string;
  alertRef: string;
  customerName: string;
  customerPhone: string;
  theatreName?: string;
  screenName?: string;
  seatCode?: string;
  message?: string;
  status: 'active' | 'acknowledged' | 'resolved';
  createdAt: string;
}

export function PartnerSosPage() {
  const { socket } = useAuth();
  const [alerts, setAlerts] = useState<SosAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await api.get('/partner/sos-alerts');
      setAlerts(res.data.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  useEffect(() => {
    if (!socket) return;
    const onAlert = () => {
      fetchAlerts();
    };
    socket.on('sos:alert', onAlert);
    return () => {
      socket.off('sos:alert', onAlert);
    };
  }, [socket, fetchAlerts]);

  const updateStatus = async (id: string, status: 'acknowledged' | 'resolved') => {
    setUpdatingId(id);
    try {
      await api.patch(`/partner/sos-alerts/${id}`, { status });
      await fetchAlerts();
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) return <div className="text-[#8B909A]">Loading SOS alerts...</div>;

  const activeAlerts = alerts.filter((a) => a.status === 'active');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-[#C81E2B]" /> SOS Alerts
          </h2>
          <p className="text-sm text-[#8B909A]">
            Emergency alerts triggered by customers (7-second SOS hold) with seat, name, and phone number.
          </p>
        </div>
        {activeAlerts.length > 0 && (
          <span className="px-3 py-1.5 rounded-full bg-[#C81E2B] text-white text-xs font-bold animate-pulse">
            {activeAlerts.length} Active SOS {activeAlerts.length === 1 ? 'Alert' : 'Alerts'}
          </span>
        )}
      </div>

      {alerts.length === 0 ? (
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-8 text-center text-sm text-[#8B909A]">
          No SOS alerts received yet.
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((a) => {
            const isActive = a.status === 'active';
            return (
              <div
                key={a._id}
                className={`rounded-xl p-5 border transition ${
                  isActive
                    ? 'bg-[#1F1012] border-[#C81E2B]'
                    : 'bg-[#14161A] border-white/10'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-xs font-bold uppercase px-2.5 py-0.5 rounded-full ${
                          isActive
                            ? 'bg-[#C81E2B] text-white'
                            : a.status === 'acknowledged'
                              ? 'bg-amber-500/20 text-amber-400'
                              : 'bg-emerald-500/20 text-emerald-400'
                        }`}
                      >
                        {a.status}
                      </span>
                      <span className="text-xs font-mono text-[#8B909A]">{a.alertRef}</span>
                      {a.seatCode && (
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded bg-white/10 text-white">
                          Seat: {a.seatCode}
                        </span>
                      )}
                      {a.screenName && (
                        <span className="text-xs text-[#8B909A]">{a.screenName}</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-sm">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#F7F3EB]">
                        <User className="w-4 h-4 text-[#C81E2B]" /> {a.customerName}
                      </span>
                      <a
                        href={`tel:${a.customerPhone}`}
                        className="inline-flex items-center gap-1.5 font-semibold text-sky-400 hover:underline"
                      >
                        <Phone className="w-4 h-4" /> {a.customerPhone}
                      </a>
                      {a.theatreName && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-[#8B909A]">
                          <MapPin className="w-3.5 h-3.5" /> {a.theatreName}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs text-[#8B909A]">
                        <Clock className="w-3.5 h-3.5" /> {new Date(a.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>

                    {a.message && <p className="text-xs text-[#B8A9A9]">{a.message}</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {a.status === 'active' && (
                      <button
                        type="button"
                        disabled={updatingId === a._id}
                        onClick={() => updateStatus(a._id, 'acknowledged')}
                        className="px-3.5 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-semibold"
                      >
                        Acknowledge
                      </button>
                    )}
                    {a.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={updatingId === a._id}
                        onClick={() => updateStatus(a._id, 'resolved')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Mark Resolved
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
