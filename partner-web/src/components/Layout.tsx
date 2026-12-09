import React, { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardList,
  ChefHat,
  QrCode,
  UtensilsCrossed,
  BarChart3,
  Wallet,
  LogOut,
  Film,
  Grid3X3,
  Printer,
  ShieldAlert,
  ChevronDown,
  ChevronRight,
  Phone,
  Users,
  Megaphone,
  Menu,
  X,
  Contact,
  Package,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export function Layout() {
  const { user, socket, logout } = useAuth();
  const [liveOrdersCount, setLiveOrdersCount] = useState(0);
  const [activeSosCount, setActiveSosCount] = useState(0);
  const [theatreMenuOpen, setTheatreMenuOpen] = useState(true);
  const [qrMenuOpen, setQrMenuOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const refreshLiveCount = () => {
    api
      .get('/partner/orders')
      .then((res) => {
        const active = (res.data.data as { status: string }[]).filter((o) =>
          ['placed', 'received', 'accepted', 'preparing', 'ready', 'out_for_delivery'].includes(o.status)
        );
        setLiveOrdersCount(active.length);
      })
      .catch(() => {});
  };

  const refreshSosCount = () => {
    api
      .get('/partner/sos-alerts')
      .then((res) => {
        const active = (res.data.data as { status: string }[]).filter((a) => a.status === 'active');
        setActiveSosCount(active.length);
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshLiveCount();
    refreshSosCount();
  }, []);

  useEffect(() => {
    if (!socket) return;
    socket.on('order:created', refreshLiveCount);
    socket.on('order:status_updated', refreshLiveCount);
    socket.on('sos:alert', refreshSosCount);
    return () => {
      socket.off('order:created', refreshLiveCount);
      socket.off('order:status_updated', refreshLiveCount);
      socket.off('sos:alert', refreshSosCount);
    };
  }, [socket]);

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#C81E2B] text-[#F7F3EB]'
        : 'text-[#8B909A] hover:text-[#F7F3EB] hover:bg-[#1B1E24]'
    }`;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#0B0C0E] text-[#F7F3EB]">
      {/* Mobile Header */}
      <header className="md:hidden sticky top-0 z-40 bg-[#14161A] border-b border-white/10 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#C81E2B] flex items-center justify-center font-black text-white text-xs">
            IP
          </div>
          <div>
            <div className="font-bold tracking-wider text-xs">IN MY SCREEN</div>
            <div className="text-[10px] text-[#C81E2B] font-bold uppercase tracking-widest">PARTNER</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          aria-label="Toggle Menu"
          className="p-2 rounded-lg bg-[#0B0C0E] border border-white/10 text-[#F7F3EB]"
        >
          {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Mobile Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 md:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) setMobileNavOpen(false);
        }}
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#14161A] border-r border-white/10 flex flex-col shrink-0 transform transition-transform duration-200 md:static md:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#C81E2B] flex items-center justify-center font-black text-white">
              IP
            </div>
            <div>
              <h1 className="font-bold tracking-wider text-sm">IN MY SCREEN</h1>
              <p className="text-[11px] text-[#C81E2B] font-bold uppercase tracking-widest">PARTNER</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          <NavLink to="/" end className={navClass}>
            <span className="flex items-center gap-3"><LayoutDashboard className="w-4 h-4" /> Dashboard</span>
          </NavLink>
          <NavLink to="/orders" className={navClass}>
            <span className="flex items-center gap-3"><ClipboardList className="w-4 h-4" /> Live Orders</span>
            {liveOrdersCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-white text-[#C81E2B] text-[11px] font-black">
                {liveOrdersCount}
              </span>
            )}
          </NavLink>
          <NavLink to="/kitchen" className={navClass}>
            <span className="flex items-center gap-3"><ChefHat className="w-4 h-4" /> Kitchen Display</span>
          </NavLink>
          <NavLink to="/sos-alerts" className={navClass}>
            <span className="flex items-center gap-3"><ShieldAlert className="w-4 h-4" /> SOS Alerts</span>
            {activeSosCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#C81E2B] text-white text-[11px] font-black animate-pulse">
                {activeSosCount}
              </span>
            )}
          </NavLink>
          <NavLink to="/staff" className={navClass}>
            <span className="flex items-center gap-3"><Users className="w-4 h-4" /> Staff Accounts</span>
          </NavLink>
          <NavLink to="/crm" className={navClass}>
            <span className="flex items-center gap-3"><Contact className="w-4 h-4" /> CRM (Employees)</span>
          </NavLink>
          <NavLink to="/screen-ads" className={navClass}>
            <span className="flex items-center gap-3"><Megaphone className="w-4 h-4" /> Screen Ads</span>
          </NavLink>

          {/* Collapsible Theatre Management */}
          <button
            type="button"
            onClick={() => setTheatreMenuOpen((v) => !v)}
            className="w-full flex items-center justify-between pt-3 pb-1 px-3 text-[10px] font-bold tracking-wider text-[#8B909A] hover:text-[#F7F3EB] uppercase"
          >
            <span>Theatre Management</span>
            {theatreMenuOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          {theatreMenuOpen && (
            <div className="space-y-1 pl-1">
              <NavLink to="/theatres" className={navClass}>
                <span className="flex items-center gap-3"><Film className="w-4 h-4" /> My Theatres & Screens</span>
              </NavLink>
              <NavLink to="/seat-builder" className={navClass}>
                <span className="flex items-center gap-3"><Grid3X3 className="w-4 h-4" /> Visual Seat Builder</span>
              </NavLink>
            </div>
          )}

          {/* Collapsible QR Code Management */}
          {user?.permissions?.canViewQR !== false && (
            <>
              <button
                type="button"
                onClick={() => setQrMenuOpen((v) => !v)}
                className="w-full flex items-center justify-between pt-3 pb-1 px-3 text-[10px] font-bold tracking-wider text-[#8B909A] hover:text-[#F7F3EB] uppercase"
              >
                <span>QR Code Management</span>
                {qrMenuOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
              {qrMenuOpen && (
                <div className="space-y-1 pl-1">
                  <NavLink to="/qr" className={navClass}>
                    <span className="flex items-center gap-3"><QrCode className="w-4 h-4" /> QR Center & Bulk Gen</span>
                  </NavLink>
                  {user?.permissions?.canPrintQR !== false && (
                    <NavLink to="/qr-print" className={navClass}>
                      <span className="flex items-center gap-3"><Printer className="w-4 h-4" /> Print QR Labels</span>
                    </NavLink>
                  )}
                  {user?.permissions?.canViewQRAnalytics !== false && (
                    <NavLink to="/qr-analytics" className={navClass}>
                      <span className="flex items-center gap-3"><BarChart3 className="w-4 h-4" /> QR Scan Analytics</span>
                    </NavLink>
                  )}
                  <NavLink to="/qr-revoked" className={navClass}>
                    <span className="flex items-center gap-3"><ShieldAlert className="w-4 h-4" /> Revoked & Audit Logs</span>
                  </NavLink>
                </div>
              )}
            </>
          )}

          <div className="pt-3 pb-1 px-3 text-[10px] font-bold tracking-wider text-[#8B909A] uppercase">
            Canteen & Finance
          </div>
          <NavLink to="/menu" className={navClass}>
            <span className="flex items-center gap-3"><UtensilsCrossed className="w-4 h-4" /> Menu & Inventory</span>
          </NavLink>
          <NavLink to="/kitchen-management" className={navClass}>
            <span className="flex items-center gap-3"><Package className="w-4 h-4" /> Kitchen Management</span>
          </NavLink>
          <NavLink to="/analytics" className={navClass}>
            <span className="flex items-center gap-3"><BarChart3 className="w-4 h-4" /> Sales & Analytics</span>
          </NavLink>
          <NavLink to="/finance" className={navClass}>
            <span className="flex items-center gap-3"><Wallet className="w-4 h-4" /> Partner Finance</span>
          </NavLink>
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="bg-[#0B0C0E] border border-white/10 rounded-lg p-2.5 text-xs space-y-1">
            <div className="text-[10px] font-bold uppercase text-[#8B909A]">Customer & Partner Support</div>
            <a href="tel:+918144337544" className="flex items-center gap-1.5 font-bold text-[#F7F3EB] hover:text-[#C81E2B]">
              <Phone className="w-3.5 h-3.5 text-[#C81E2B]" /> +91 8144337544
            </a>
          </div>
          <div>
            <div className="text-xs font-semibold truncate">{user?.name}</div>
            <div className="text-[11px] text-[#8B909A] truncate mb-2">{user?.email}</div>
          </div>
          <button onClick={logout} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#C81E2B]/20 text-sm">
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
          <div className="text-[10px] text-center text-[#8B909A] pt-1">Developed by InMyScreen</div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}
