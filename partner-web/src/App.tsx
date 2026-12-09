import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { api } from './lib/api';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { OrdersPage } from './pages/OrdersPage';
import { KitchenDisplayPage } from './pages/KitchenDisplayPage';
import { PartnerTheatresPage } from './pages/PartnerTheatresPage';
import { PartnerSeatBuilderPage } from './pages/PartnerSeatBuilderPage';
import { PartnerQrPage } from './pages/PartnerQrPage';
import { PartnerQrPrintPage } from './pages/PartnerQrPrintPage';
import { PartnerQrAnalyticsPage, PartnerQrRevokedAuditPage } from './pages/PartnerQrAnalyticsAuditPage';
import { MenuInventoryPage } from './pages/MenuInventoryPage';
import { AnalyticsPage, FinancePage } from './pages/AnalyticsAndFinancePage';
import { PartnerSosPage } from './pages/PartnerSosPage';
import { PartnerStaffPage } from './pages/PartnerStaffPage';
import { PartnerScreenAdsPage } from './pages/PartnerScreenAdsPage';
import { PartnerCrmPage } from './pages/PartnerCrmPage';
import { PartnerKitchenPage } from './pages/PartnerKitchenPage';

function ForcePasswordChange() {
  const { clearMustChangePassword } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6 || newPassword !== confirm) {
      setErr('Passwords must match and be at least 6 characters.');
      return;
    }
    await api.post('/auth/partner/change-password', { newPassword });
    clearMustChangePassword();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0B0C0E] p-4">
      <form onSubmit={submit} className="w-full max-w-md bg-[#14161A] border border-white/10 rounded-2xl p-8 space-y-4">
        <h2 className="text-xl font-bold">Change Temporary Password</h2>
        <p className="text-xs text-[#8B909A]">For security, please set a new password before accessing your theatre portal.</p>
        {err && <div className="p-2.5 rounded bg-[#C81E2B]/20 text-xs">{err}</div>}
        <input type="password" placeholder="New Password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2.5 text-sm" />
        <input type="password" placeholder="Confirm New Password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2.5 text-sm" />
        <button className="w-full py-2.5 rounded-lg bg-[#C81E2B] font-semibold text-sm">Save New Password</button>
      </form>
    </div>
  );
}

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-[#0B0C0E]">Loading...</div>;
  if (!user) return <LoginPage />;
  if (user.mustChangePassword) return <ForcePasswordChange />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/kitchen" element={<KitchenDisplayPage />} />
        <Route path="/sos-alerts" element={<PartnerSosPage />} />
        <Route path="/staff" element={<PartnerStaffPage />} />
        <Route path="/crm" element={<PartnerCrmPage />} />
        <Route path="/theatres" element={<PartnerTheatresPage />} />
        <Route path="/seat-builder" element={<PartnerSeatBuilderPage />} />
        <Route path="/qr" element={<PartnerQrPage />} />
        <Route path="/qr-print" element={<PartnerQrPrintPage />} />
        <Route path="/qr-analytics" element={<PartnerQrAnalyticsPage />} />
        <Route path="/qr-revoked" element={<PartnerQrRevokedAuditPage />} />
        <Route path="/menu" element={<MenuInventoryPage />} />
        <Route path="/kitchen-management" element={<PartnerKitchenPage />} />
        <Route path="/screen-ads" element={<PartnerScreenAdsPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/finance" element={<FinancePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
