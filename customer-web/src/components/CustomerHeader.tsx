import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingBag, Bell, User, HelpCircle, Armchair, X, Sun, Moon } from 'lucide-react';
import { useSession } from '../context/SessionContext';

export function CustomerHeader() {
  const { verifiedSeat, cart, liveBanner, dismissLiveBanner, theme, toggleTheme } = useSession();
  const navigate = useNavigate();
  const totalQty = cart.reduce((s, c) => s + c.quantity, 0);

  return (
    <header className="sticky top-0 z-40 bg-[#151515]/95 backdrop-blur border-b border-white/10">
      {liveBanner && (
        <div className="bg-[#16834A] text-white text-xs px-4 py-2 flex items-center justify-between">
          <span className="font-medium truncate">{liveBanner}</span>
          <button onClick={dismissLiveBanner} aria-label="Dismiss notification">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
        <Link to={verifiedSeat ? '/menu' : '/'} className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#E53935] flex items-center justify-center font-black text-xs text-[#FFF8EE]">
            IM
          </div>
          <div className="leading-tight">
            <div className="text-xs font-black tracking-wider text-[#FFF8EE]">IN MY SCREEN</div>
            {verifiedSeat && (
              <div className="text-[10px] text-[#777777] truncate max-w-[130px]">
                {verifiedSeat.theatre.name}
              </div>
            )}
          </div>
        </Link>

        {verifiedSeat && (
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B0B0B] border border-[#E53935]/40 text-xs">
            <Armchair className="w-3.5 h-3.5 text-[#E53935]" />
            <span className="font-semibold text-[#FFF8EE]">
              Ordering for Seat {verifiedSeat.seat.seatCode}
            </span>
            <span className="text-[#777777]">• {verifiedSeat.screen.name}</span>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <button
            onClick={toggleTheme}
            aria-label="Toggle Theme"
            title={theme === 'dark' ? 'Switch to White Background' : 'Switch to Dark Theme'}
            className="p-2 rounded-full hover:bg-white/10 text-[#FFF8EE]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={() => navigate('/support')}
            aria-label="Help & Support"
            className="p-2 rounded-full hover:bg-white/10 text-[#FFF8EE]"
          >
            <HelpCircle className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate('/notifications')}
            aria-label="Notifications"
            className="p-2 rounded-full hover:bg-white/10 text-[#FFF8EE]"
          >
            <Bell className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate('/profile')}
            aria-label="Profile"
            className="p-2 rounded-full hover:bg-white/10 text-[#FFF8EE]"
          >
            <User className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate('/cart')}
            aria-label="Shopping Cart"
            className="relative p-2 rounded-full bg-[#E53935] text-white"
          >
            <ShoppingBag className="w-4 h-4" />
            {totalQty > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#FFF8EE] text-[#151515] text-[10px] font-black flex items-center justify-center">
                {totalQty}
              </span>
            )}
          </button>
        </div>
      </div>

      {verifiedSeat && (
        <div className="sm:hidden px-4 py-2 bg-[#0B0B0B] border-t border-white/5 flex items-center justify-between text-xs">
          <span className="font-bold text-[#FFF8EE] flex items-center gap-1.5">
            <Armchair className="w-4 h-4 text-[#E53935]" />
            {verifiedSeat.screen.name} • <span className="text-[#E53935]">Seat {verifiedSeat.seat.seatCode}</span>
          </span>
          <span className="text-[#777777] text-[11px] truncate max-w-[140px]">
            {verifiedSeat.theatre.name}
          </span>
        </div>
      )}
    </header>
  );
}
