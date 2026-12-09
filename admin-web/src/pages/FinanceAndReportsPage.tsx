import React, { useEffect, useState } from 'react';
import { api, downloadBlob } from '../lib/api';
import { Wallet, Download, Check } from 'lucide-react';

interface FinanceData {
  wallets: { _id: string; theatreId?: { name: string }; grossSales: number; totalPlatformFees: number; availableBalance: number; totalWithdrawn: number }[];
  withdrawals: { _id: string; requestRef: string; theatreId?: { name: string }; partnerId?: { name: string }; amount: number; status: string; createdAt: string }[];
}

export function FinanceAndReportsPage() {
  const [finance, setFinance] = useState<FinanceData | null>(null);

  const load = () => api.get('/admin/finance').then((res) => setFinance(res.data.data));
  useEffect(() => {
    load();
  }, []);

  const handleWithdrawalAction = async (id: string, status: 'paid' | 'rejected') => {
    await api.patch(`/admin/withdrawals/${id}`, {
      status,
      utrNumber: status === 'paid' ? `UTR${Date.now()}` : undefined,
    });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Wallet className="w-6 h-6 text-[#C81E2B]" /> Financial Ledger & Reports
          </h2>
          <p className="text-sm text-[#8B909A]">Platform & convenience fee accounting, partner wallets, withdrawal approvals, and Excel/CSV/PDF exports.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={() => downloadBlob('/reports/sales?format=xlsx', 'sales-report.xlsx')} className="bg-[#1B1E24] hover:bg-white/10 px-3 py-2 rounded-lg text-xs flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Sales Excel
          </button>
          <button onClick={() => downloadBlob('/reports/sales?format=csv', 'sales-report.csv')} className="bg-[#1B1E24] hover:bg-white/10 px-3 py-2 rounded-lg text-xs flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Sales CSV
          </button>
          <button onClick={() => downloadBlob('/reports/sales?format=pdf', 'sales-report.pdf')} className="bg-[#1B1E24] hover:bg-white/10 px-3 py-2 rounded-lg text-xs flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Sales PDF
          </button>
          <button onClick={() => downloadBlob('/reports/products?format=xlsx', 'products-report.xlsx')} className="bg-[#1B1E24] hover:bg-white/10 px-3 py-2 rounded-lg text-xs flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Products Excel
          </button>
          <button onClick={() => downloadBlob('/reports/customers?format=xlsx', 'customers-report.xlsx')} className="bg-[#1B1E24] hover:bg-white/10 px-3 py-2 rounded-lg text-xs flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Customers Excel
          </button>
        </div>
      </div>

      {finance && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
            <h3 className="font-bold mb-3">Theatre Wallets</h3>
            <div className="space-y-2">
              {finance.wallets.map((w) => (
                <div key={w._id} className="p-3 rounded-lg bg-[#0B0C0E] flex justify-between text-sm">
                  <div>
                    <div className="font-semibold">{w.theatreId?.name || 'Theatre'}</div>
                    <div className="text-xs text-[#8B909A]">Gross: ₹{w.grossSales} • Platform Fees: ₹{w.totalPlatformFees}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-emerald-400">₹{w.availableBalance}</div>
                    <div className="text-[11px] text-[#8B909A]">Available</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
            <h3 className="font-bold mb-3">Withdrawal Requests</h3>
            <div className="space-y-2">
              {finance.withdrawals.map((w) => (
                <div key={w._id} className="p-3 rounded-lg bg-[#0B0C0E] flex items-center justify-between text-sm">
                  <div>
                    <div className="font-mono text-xs">{w.requestRef} • ₹{w.amount}</div>
                    <div className="text-xs text-[#8B909A]">{w.theatreId?.name} ({w.partnerId?.name})</div>
                  </div>
                  {w.status === 'pending' ? (
                    <div className="flex gap-1.5">
                      <button onClick={() => handleWithdrawalAction(w._id, 'paid')} className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 text-xs flex items-center gap-1">
                        <Check className="w-3 h-3" /> Pay
                      </button>
                      <button onClick={() => handleWithdrawalAction(w._id, 'rejected')} className="px-2.5 py-1 rounded bg-rose-500/20 text-rose-300 text-xs">
                        Reject
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs uppercase text-[#8B909A]">{w.status}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
