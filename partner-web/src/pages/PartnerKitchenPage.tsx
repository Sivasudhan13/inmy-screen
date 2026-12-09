import React, { useEffect, useState } from 'react';
import { Package, Plus, Minus, AlertTriangle, Trash2, History } from 'lucide-react';
import { api } from '../lib/api';

interface TheatreOption {
  _id: string;
  name: string;
}

interface StockLog {
  action: 'added' | 'taken';
  quantity: number;
  balanceAfter: number;
  note?: string;
  byName: string;
  at: string;
}

interface KitchenStockItem {
  _id: string;
  theatreId: string;
  itemName: string;
  unit: 'kg' | 'liters' | 'pcs' | 'packets' | 'boxes';
  currentStock: number;
  lowStockAlertLevel: number;
  lastUpdatedBy?: string;
  usageLogs: StockLog[];
}

export function PartnerKitchenPage() {
  const [theatres, setTheatres] = useState<TheatreOption[]>([]);
  const [stocks, setStocks] = useState<KitchenStockItem[]>([]);
  const [theatreId, setTheatreId] = useState('');
  const [itemName, setItemName] = useState('');
  const [unit, setUnit] = useState<KitchenStockItem['unit']>('kg');
  const [currentStock, setCurrentStock] = useState('20');
  const [lowStockAlertLevel, setLowStockAlertLevel] = useState('5');
  const [adjustQty, setAdjustQty] = useState<Record<string, string>>({});
  const [adjustNote, setAdjustNote] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    const [tRes, sRes] = await Promise.all([api.get('/partner/theatres'), api.get('/partner/kitchen-stocks')]);
    const rawT = tRes.data?.data;
    const tList = (Array.isArray(rawT?.theatres) ? rawT.theatres : Array.isArray(rawT) ? rawT : []) as TheatreOption[];
    setTheatres(tList);
    if (!theatreId && tList.length > 0) setTheatreId(tList[0]._id);
    setStocks(Array.isArray(sRes.data?.data) ? sRes.data.data : []);
  };

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!theatreId || !itemName.trim()) return;
    setSaving(true);
    try {
      await api.post('/partner/kitchen-stocks', {
        theatreId,
        itemName: itemName.trim(),
        unit,
        currentStock: Number(currentStock) || 0,
        lowStockAlertLevel: Number(lowStockAlertLevel) || 5,
      });
      setItemName('');
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async (id: string, action: 'added' | 'taken') => {
    const qty = Number(adjustQty[id] || 1);
    if (!qty || qty <= 0) return;
    await api.post(`/partner/kitchen-stocks/${id}/adjust`, {
      action,
      quantity: qty,
      note: adjustNote[id] || undefined,
    });
    setAdjustQty((prev) => ({ ...prev, [id]: '' }));
    setAdjustNote((prev) => ({ ...prev, [id]: '' }));
    await loadAll();
  };

  const handleDelete = async (id: string) => {
    await api.delete(`/partner/kitchen-stocks/${id}`);
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
          <Package className="w-6 h-6 text-[#C81E2B]" /> Kitchen Management &amp; Stock Inventory
        </h1>
        <p className="text-xs sm:text-sm text-[#8B909A]">
          Maintain raw kitchen stocks and log quantities taken or restocked by staff.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleAddItem} className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-3 h-fit">
          <div className="text-sm font-bold flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#C81E2B]" /> Add Kitchen Stock Item
          </div>
          <select
            value={theatreId}
            onChange={(e) => setTheatreId(e.target.value)}
            className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-xs"
          >
            {theatres.map((t) => (
              <option key={t._id} value={t._id}>{t.name}</option>
            ))}
          </select>
          <input
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="Item Name (e.g. Popcorn Kernels, Butter Oil)"
            required
            className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-3 gap-2">
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as KitchenStockItem['unit'])}
              className="bg-[#0B0C0E] border border-white/10 rounded-lg px-2 py-2 text-xs"
            >
              <option value="kg">kg</option>
              <option value="liters">liters</option>
              <option value="pcs">pcs</option>
              <option value="packets">packets</option>
              <option value="boxes">boxes</option>
            </select>
            <input
              type="number"
              min={0}
              value={currentStock}
              onChange={(e) => setCurrentStock(e.target.value)}
              placeholder="Stock"
              className="bg-[#0B0C0E] border border-white/10 rounded-lg px-2.5 py-2 text-xs"
            />
            <input
              type="number"
              min={0}
              value={lowStockAlertLevel}
              onChange={(e) => setLowStockAlertLevel(e.target.value)}
              placeholder="Low Alert"
              className="bg-[#0B0C0E] border border-white/10 rounded-lg px-2.5 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-[#C81E2B] hover:bg-[#b01824] text-white text-xs font-bold"
          >
            {saving ? 'Adding...' : 'Add Stock Item'}
          </button>
        </form>

        <div className="lg:col-span-2 space-y-3">
          {stocks.length === 0 ? (
            <div className="bg-[#14161A] border border-white/10 rounded-xl p-8 text-center text-sm text-[#8B909A]">
              No kitchen stock items added yet.
            </div>
          ) : (
            stocks.map((st) => {
              const isLow = st.currentStock <= st.lowStockAlertLevel;
              return (
                <div key={st._id} className="bg-[#14161A] border border-white/10 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm">{st.itemName}</span>
                        {isLow && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> LOW STOCK
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#8B909A] mt-0.5">
                        Available: <strong className="text-emerald-400 text-sm">{st.currentStock} {st.unit}</strong> • Alert below {st.lowStockAlertLevel} {st.unit}
                      </div>
                    </div>
                    <button onClick={() => handleDelete(st._id)} className="p-2 rounded-lg bg-[#0B0C0E] text-[#8B909A] hover:text-[#C81E2B]">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 items-center bg-[#0B0C0E] border border-white/10 rounded-lg p-2.5">
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      placeholder={`Qty (${st.unit})`}
                      value={adjustQty[st._id] || ''}
                      onChange={(e) => setAdjustQty((p) => ({ ...p, [st._id]: e.target.value }))}
                      className="w-24 bg-[#14161A] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                    <input
                      placeholder="Note (optional)"
                      value={adjustNote[st._id] || ''}
                      onChange={(e) => setAdjustNote((p) => ({ ...p, [st._id]: e.target.value }))}
                      className="flex-1 min-w-[120px] bg-[#14161A] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                    <button
                      onClick={() => handleAdjust(st._id, 'taken')}
                      className="px-3 py-1.5 rounded-lg bg-[#C81E2B] text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Minus className="w-3.5 h-3.5" /> Take
                    </button>
                    <button
                      onClick={() => handleAdjust(st._id, 'added')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>

                  {st.usageLogs?.length > 0 && (
                    <div className="text-[11px] text-[#8B909A] space-y-1">
                      <div className="flex items-center gap-1 font-semibold"><History className="w-3 h-3" /> Recent Usage</div>
                      {st.usageLogs.slice(0, 3).map((lg, i) => (
                        <div key={i} className="flex justify-between">
                          <span>
                            {lg.action === 'taken' ? 'Took' : 'Added'} <strong>{lg.quantity} {st.unit}</strong> by {lg.byName}
                            {lg.note ? ` (${lg.note})` : ''}
                          </span>
                          <span>Bal: {lg.balanceAfter}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
