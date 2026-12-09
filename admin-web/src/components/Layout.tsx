import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Film,
  Grid3X3,
  QrCode,
  Printer,
  BarChart3,
  Users,
  ShoppingBag,
  Wallet,
  LogOut,
  ShieldAlert,
  Activity,
  Megaphone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Layout() {
  const { user, logout } = useAuth();

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#C81E2B] text-[#F7F3EB] shadow-sm'
        : 'text-[#8B909A] hover:text-[#F7F3EB] hover:bg-[#1B1E24]'
    }`;

  return (
    <div className="min-h-screen flex bg-[#0B0C0E] text-[#F7F3EB]">
      <aside className="w-68 bg-[#14161A] border-r border-white/10 flex flex-col shrink-0">
        <div className="p-5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#C81E2B] flex items-center justify-center font-black text-white">
              IM
            </div>
            <div>
              <h1 className="font-bold tracking-wider text-sm text-[#F7F3EB]">IN MY SCREEN</h1>
              <p className="text-[11px] text-[#8B909A] uppercase tracking-widest">Super Admin</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          <NavLink to="/" end className={navClass}>
            <LayoutDashboard className="w-4 h-4" /> Dashboard Overview
          </NavLink>
          <NavLink to="/theatres" className={navClass}>
            <Film className="w-4 h-4" /> Theatres & Screens
          </NavLink>
          <NavLink to="/seat-builder" className={navClass}>
            <Grid3X3 className="w-4 h-4" /> Visual Seat Builder
          </NavLink>

          <div className="pt-4 pb-1 px-3 text-[11px] font-semibold tracking-wider text-[#8B909A] uppercase">
            QR Code Management
          </div>
          <NavLink to="/qr-management" className={navClass}>
            <QrCode className="w-4 h-4" /> QR Center & Bulk Gen
          </NavLink>
          <NavLink to="/qr-print" className={navClass}>
            <Printer className="w-4 h-4" /> Print QR Labels
          </NavLink>
          <NavLink to="/qr-analytics" className={navClass}>
            <BarChart3 className="w-4 h-4" /> QR Scan Analytics
          </NavLink>
          <NavLink to="/qr-revoked" className={navClass}>
            <ShieldAlert className="w-4 h-4" /> Revoked & Audit Logs
          </NavLink>

          <div className="pt-4 pb-1 px-3 text-[11px] font-semibold tracking-wider text-[#8B909A] uppercase">
            Operations & Finance
          </div>
          <NavLink to="/partners" className={navClass}>
            <Users className="w-4 h-4" /> Partners & Permissions
          </NavLink>
          <NavLink to="/business-monitoring" className={navClass}>
            <Activity className="w-4 h-4" /> Business Monitoring
          </NavLink>
          <NavLink to="/orders" className={navClass}>
            <ShoppingBag className="w-4 h-4" /> Global Orders & Menu
          </NavLink>
          <NavLink to="/finance" className={navClass}>
            <Wallet className="w-4 h-4" /> Finance & Reports
          </NavLink>
          <NavLink to="/screen-ads" className={navClass}>
            <Megaphone className="w-4 h-4" /> Screen Ads & Payouts
          </NavLink>
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2">
          <div className="text-xs text-[#8B909A] truncate">{user?.email}</div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#C81E2B]/20 text-sm text-[#F7F3EB] transition"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
          <div className="text-[10px] text-center text-[#8B909A] pt-1">Developed by InMyScreen</div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}
