import React from 'react';
import { Link } from 'react-router-dom';
import { Phone } from 'lucide-react';

export function CustomerFooter() {
  return (
    <footer className="mt-10 border-t border-white/10 py-6 px-4 text-center text-xs text-[#777777] space-y-2.5">
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Link to="/support" className="hover:text-[#FFF8EE]">Contact Support</Link>
        <Link to="/privacy-policy" className="hover:text-[#FFF8EE]">Privacy Policy</Link>
        <Link to="/terms" className="hover:text-[#FFF8EE]">Terms & Conditions</Link>
        <Link to="/refund-policy" className="hover:text-[#FFF8EE]">Refund & Cancellation Policy</Link>
      </div>
      <div className="flex items-center justify-center gap-1.5 text-[#FFF8EE] font-semibold">
        <Phone className="w-3.5 h-3.5 text-[#E53935]" />
        <a href="tel:+918144337544">Customer Support: +91 8144337544</a>
      </div>
      <div className="text-[11px] font-bold tracking-wide text-[#777777]">
        Developed by InMyScreen
      </div>
    </footer>
  );
}
