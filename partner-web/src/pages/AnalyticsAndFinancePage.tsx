import React, { useEffect, useState } from 'react';
import { api, downloadBlob } from '../lib/api';
import { BarChart3, Wallet, Download } from 'lucide-react';

export function AnalyticsPage() {
  const [products, setProducts] = useState<{ productName: string; totalQuantity: number; totalRevenue: number }[]>([]);
  const [customers, setCustomers] = useState<{ customerName: string; totalOrders: number; totalSpent: number }[]>([]);

  useEffect(() => {
    api.get('/reports/products').then((res) => setProducts(res.data.data));
    api.get('/reports/customers').then((res) => setCustomers(res.data.data));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-[#C81E2B]" /> Sales & Customer Analytics
        </h2>
        <div className="flex gap-2">
          <button onClick={() => downloadBlob('/reports/sales?format=xlsx', 'partner-sales.xlsx')} className="bg-[#1B1E24] px-3 py-2 rounded-lg text-xs flex items-center gap-1"><Download className="w-3.5 h-3.5" /> Excel</button>
          <button onClick={() => downloadBlob('/reports/sales?format=csv', 'partner-sales.csv')} className="bg-[#1B1E24] px-3 py-2 rounded-lg text-xs flex items-center gap-1"><Download className="w-3.5 h-3.5" /> CSV</button>
          <button onClick={() => downloadBlob('/reports/sales?format=pdf', 'partner-sales.pdf')} className="bg-[#1B1E24] px-3 py-2 rounded-lg text-xs flex items-center gap-1"><Download className="w-3.5 h-3.5" /> PDF</button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
          <h3 className="font-bold mb-3">Top Selling Products</h3>
          <div className="space-y-2">
            {products.map((p, i) => (
              <div key={i} className="p-2.5 rounded bg-[#0B0C0E] flex justify-between text-sm">
                <span>{p.productName} ({p.totalQuantity} sold)</span>
                <span className="font-bold">₹{p.totalRevenue}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
          <h3 className="font-bold mb-3">Customer Purchase History</h3>
          <div className="space-y-2">
            {customers.map((c, i) => (
              <div key={i} className="p-2.5 rounded bg-[#0B0C0E] flex justify-between text-sm">
                <span>{c.customerName} ({c.totalOrders} orders)</span>
                <span className="font-bold">₹{c.totalSpent}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function FinancePage() {
  const [data, setData] = useState<{
    wallets: { _id: string; theatreId: { _id: string; name: string }; grossSales: number; totalPlatformFees: number; availableBalance: number }[];
    transactions: { _id: string; transactionRef: string; description: string; amount: number; direction: string }[];
    withdrawals: { _id: string; requestRef: string; amount: number; status: string }[];
  } | null>(null);

  useEffect(() => {
    api.get('/partner/finance').then((res) => setData(res.data.data));
  }, []);

  if (!data) return <div className="text-[#8B909A]">Loading finance...</div>;

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold flex items-center gap-2">
        <Wallet className="w-6 h-6 text-[#C81E2B]" /> Partner Finance & Wallet
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {data.wallets.map((w) => (
          <div key={w._id} className="bg-[#14161A] border border-white/10 rounded-xl p-5 space-y-1">
            <div className="text-xs text-[#8B909A]">{w.theatreId?.name}</div>
            <div className="text-2xl font-bold text-emerald-400">₹{w.availableBalance}</div>
            <div className="text-xs text-[#8B909A]">Gross: ₹{w.grossSales} • Fees: ₹{w.totalPlatformFees}</div>
          </div>
        ))}
      </div>

      <div className="bg-[#14161A] border border-white/10 rounded-xl p-5">
        <h3 className="font-bold mb-3">Recent Ledger Transactions</h3>
        <div className="space-y-2">
          {data.transactions.map((t) => (
            <div key={t._id} className="p-2.5 rounded bg-[#0B0C0E] flex justify-between text-sm">
              <div>
                <div className="font-mono text-xs">{t.transactionRef}</div>
                <div className="text-xs text-[#8B909A]">{t.description}</div>
              </div>
              <span className={t.direction === 'credit' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                {t.direction === 'credit' ? '+' : '-'}₹{t.amount}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
