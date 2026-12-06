import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ChefHat } from 'lucide-react';

interface KitchenOrder {
  _id: string;
  orderNumber: string;
  screenNameSnapshot: string;
  seatCodeSnapshot: string;
  status: string;
  items: { productName: string; variantName?: string; quantity: number; addons: { name: string }[]; specialInstructions?: string }[];
}

export function KitchenDisplayPage() {
  const { socket } = useAuth();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);

  const load = () => {
    api.get('/partner/orders').then((res) => {
      const active = (res.data.data as KitchenOrder[]).filter((o) =>
        ['received', 'accepted', 'preparing', 'ready'].includes(o.status)
      );
      setOrders(active);
    });
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!socket) return;
    socket.on('order:created', load);
    socket.on('order:status_updated', load);
    return () => {
      socket.off('order:created', load);
      socket.off('order:status_updated', load);
    };
  }, [socket]);

  const action = async (id: string, status: string) => {
    await api.patch(`/partner/orders/${id}/status`, { status });
    load();
  };

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold flex items-center gap-2">
        <ChefHat className="w-7 h-7 text-[#C81E2B]" /> Kitchen Display System (KDS)
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {orders.map((o) => (
          <div key={o._id} className="bg-[#14161A] border-2 border-white/15 rounded-2xl p-5 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex justify-between items-center border-b border-white/10 pb-3">
                <span className="font-mono text-lg font-black text-[#C81E2B]">{o.orderNumber}</span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-bold uppercase">
                  {o.status}
                </span>
              </div>
              <div className="text-lg font-bold mt-2">
                {o.screenNameSnapshot} • SEAT {o.seatCodeSnapshot}
              </div>

              <div className="mt-3 space-y-2">
                {o.items.map((it, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-[#0B0C0E] border border-white/5">
                    <div className="font-bold text-base">
                      {it.quantity} × {it.productName}
                    </div>
                    {it.variantName && <div className="text-xs text-[#8B909A]">Variant: {it.variantName}</div>}
                    {it.addons?.length > 0 && (
                      <div className="text-xs text-sky-400">+ {it.addons.map((a) => a.name).join(', ')}</div>
                    )}
                    {it.specialInstructions && (
                      <div className="text-xs text-amber-300 italic">Note: {it.specialInstructions}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                onClick={() => action(o._id, 'preparing')}
                disabled={o.status === 'preparing' || o.status === 'ready'}
                className="py-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-30 font-bold text-sm"
              >
                START
              </button>
              <button
                onClick={() => action(o._id, 'ready')}
                disabled={o.status === 'ready'}
                className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 font-bold text-sm"
              >
                READY
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
