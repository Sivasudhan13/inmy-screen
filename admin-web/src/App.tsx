import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { TheatresPage } from './pages/TheatresPage';
import { TheatreProfilePage } from './pages/TheatreProfilePage';
import { SeatBuilderPage } from './pages/SeatBuilderPage';
import { QrManagementPage } from './pages/QrManagementPage';
import { QrPrintCenterPage } from './pages/QrPrintCenterPage';
import { QrAnalyticsPage, QrRevokedAuditPage } from './pages/QrAnalyticsPage';
import { PartnersPage } from './pages/PartnersPage';
import { BusinessMonitoringPage } from './pages/BusinessMonitoringPage';
import { OrdersAndProductsPage } from './pages/OrdersAndProductsPage';
import { FinanceAndReportsPage } from './pages/FinanceAndReportsPage';
import { AdminScreenAdsPage } from './pages/AdminScreenAdsPage';

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-[#0B0C0E] text-[#F7F3EB]">Loading...</div>;
  if (!user) return <LoginPage />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/theatres" element={<TheatresPage />} />
        <Route path="/theatres/:theatreId/profile" element={<TheatreProfilePage />} />
        <Route path="/seat-builder" element={<SeatBuilderPage />} />
        <Route path="/qr-management" element={<QrManagementPage />} />
        <Route path="/qr-print" element={<QrPrintCenterPage />} />
        <Route path="/qr-analytics" element={<QrAnalyticsPage />} />
        <Route path="/qr-revoked" element={<QrRevokedAuditPage />} />
        <Route path="/partners" element={<PartnersPage />} />
        <Route path="/business-monitoring" element={<BusinessMonitoringPage />} />
        <Route path="/orders" element={<OrdersAndProductsPage />} />
        <Route path="/finance" element={<FinanceAndReportsPage />} />
        <Route path="/screen-ads" element={<AdminScreenAdsPage />} />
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
