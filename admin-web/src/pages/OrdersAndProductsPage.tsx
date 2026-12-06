import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { ShoppingBag } from 'lucide-react';

export function OrdersAndProductsPage() {
  const [orders, setOrders] = useState<{ _id: string; orderNumber: string; theatreNameSnapshot: string; screenNameSnapshot: string; seatCodeSnapshot: string; totalAmount: number; paymentMethod: string; status: string; createdAt: string }[]>([]);
  const [products, setProducts] = useState<{ _id: string; name: string; price: number; isAvailable: boolean; theatreId?: { name: string } }[]>([]);
  const [tab, setTab] = useState<'orders' | 'products'>('orders');

  useEffect(() => {
    api.get('/admin/orders').then((res) => setOrders(res.data.data));
    api.get('/admin/products').then((res) => setProducts(res.data.data));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <ShoppingBag className="w-6 h-6 text-[#C81E2B]" /> Global Orders & Product Monitoring
        </h2>
        <div className="flex gap-2">
          <button onClick={() => setTab('orders')} className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'orders' ? 'bg-[#C81E2B]' : 'bg-[#14161A]'}`}>Orders ({orders.length})</button>
          <button onClick={() => setTab('products')} className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'products' ? 'bg-[#C81E2B]' : 'bg-[#14161A]'}`}>Products ({products.length})</button>
        </div>
      </div>

      {tab === 'orders' ? (
        <div className="bg-[#14161A] border border-white/10 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#0B0C0E] text-xs text-[#8B909A] uppercase">
              <tr>
                <th className="p-3">Order #</th>
                <th className="p-3">Theatre / Screen / Seat</th>
                <th className="p-3">Method</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {orders.map((o) => (
                <tr key={o._id}>
                  <td className="p-3 font-mono text-xs">{o.orderNumber}</td>
                  <td className="p-3">{o.theatreNameSnapshot} • {o.screenNameSnapshot} • <span className="font-bold text-[#C81E2B]">Seat {o.seatCodeSnapshot}</span></td>
                  <td className="p-3 uppercase text-xs">{o.paymentMethod}</td>
                  <td className="p-3 uppercase text-xs">{o.status}</td>
                  <td className="p-3 text-right font-semibold">₹{o.totalAmount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {products.map((p) => (
            <div key={p._id} className="bg-[#14161A] border border-white/10 rounded-xl p-4 flex justify-between items-center">
              <div>
                <div className="font-bold">{p.name}</div>
                <div className="text-xs text-[#8B909A]">{p.theatreId?.name}</div>
              </div>
              <div className="text-right">
                <div className="font-bold">₹{p.price}</div>
                <div className={`text-xs ${p.isAvailable ? 'text-emerald-400' : 'text-rose-400'}`}>{p.isAvailable ? 'Available' : 'Disabled'}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
