import React, { useEffect, useState } from 'react';
import { api, downloadBlob } from '../lib/api';
import { Printer, Download, Upload, X } from 'lucide-react';

export function QrPrintCenterPage() {
  const [theatres, setTheatres] = useState<{ _id: string; name: string }[]>([]);
  const [screens, setScreens] = useState<{ _id: string; name: string }[]>([]);
  const [theatreId, setTheatreId] = useState('');
  const [screenId, setScreenId] = useState('');
  const [rowsText, setRowsText] = useState('');
  const [template, setTemplate] = useState<'a4_grid' | 'single_large' | 'custom'>('a4_grid');
  const [labelsPerPage, setLabelsPerPage] = useState(8);
  const [labelWidthMm, setLabelWidthMm] = useState(65);
  const [labelHeightMm, setLabelHeightMm] = useState(85);
  const [fontColor, setFontColor] = useState('#111111');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [bgImageDataUrl, setBgImageDataUrl] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    api.get('/admin/theatres').then((res) => {
      setTheatres(res.data.data);
      if (res.data.data[0]) setTheatreId(res.data.data[0]._id);
    });
  }, []);

  useEffect(() => {
    if (!theatreId) return;
    api.get(`/admin/theatres/${theatreId}/screens`).then((res) => {
      setScreens(res.data.data);
      setScreenId(res.data.data[0]?._id || '');
    });
  }, [theatreId]);

  const handleBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setBgImageDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const selectedTheatreName = theatres.find((t) => t._id === theatreId)?.name || 'IN MY CINEMAS';
  const selectedScreenName = screens.find((s) => s._id === screenId)?.name || 'SCREEN 1';

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const rows = rowsText
        .split(',')
        .map((r) => r.trim().toUpperCase())
        .filter(Boolean);
      await downloadBlob(
        '/admin/qr/print-pdf',
        `printable-qr-labels-${selectedScreenName.replace(/\s+/g, '-')}.pdf`,
        'POST',
        {
          theatreId: theatreId || undefined,
          screenId: screenId || undefined,
          rows: rows.length ? rows : undefined,
          template,
          labelsPerPage,
          labelWidthMm,
          labelHeightMm,
          fontColor,
          bgColor,
          backgroundImageDataUrl: bgImageDataUrl || undefined,
        }
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Printer className="w-6 h-6 text-[#C81E2B]" /> QR Print Center
        </h2>
        <p className="text-sm text-[#8B909A]">
          Customize label background image, font/background colors, and PDF sheet layouts for physical theatre seat attachment.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#14161A] border border-white/10 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Theatre</label>
              <select value={theatreId} onChange={(e) => setTheatreId(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
                {theatres.map((t) => (
                  <option key={t._id} value={t._id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Screen</label>
              <select value={screenId} onChange={(e) => setScreenId(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
                <option value="">All Screens</option>
                {screens.map((s) => (
                  <option key={s._id} value={s._id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Filter Rows (optional, comma-separated)</label>
              <input placeholder="e.g. A, B, C" value={rowsText} onChange={(e) => setRowsText(e.target.value)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Print Template</label>
              <select value={template} onChange={(e) => setTemplate(e.target.value as typeof template)} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm">
                <option value="a4_grid">A4 Sheet (Multiple Labels / Page)</option>
                <option value="single_large">Single Large Label / Page</option>
                <option value="custom">Custom Label Dimensions</option>
              </select>
            </div>
            {template !== 'single_large' && (
              <div>
                <label className="text-xs text-[#8B909A] block mb-1">Labels Per Page</label>
                <input type="number" min={2} max={24} value={labelsPerPage} onChange={(e) => setLabelsPerPage(Number(e.target.value))} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
              </div>
            )}
            {template === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-[#8B909A] block mb-1">Width (mm)</label>
                  <input type="number" value={labelWidthMm} onChange={(e) => setLabelWidthMm(Number(e.target.value))} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-[#8B909A] block mb-1">Height (mm)</label>
                  <input type="number" value={labelHeightMm} onChange={(e) => setLabelHeightMm(Number(e.target.value))} className="w-full bg-[#0B0C0E] border border-white/10 rounded-lg px-3 py-2 text-sm" />
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Font Color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={fontColor} onChange={(e) => setFontColor(e.target.value)} className="w-9 h-9 rounded bg-transparent cursor-pointer" />
                <input value={fontColor} onChange={(e) => setFontColor(e.target.value)} className="flex-1 bg-[#0B0C0E] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Background Color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="w-9 h-9 rounded bg-transparent cursor-pointer" />
                <input value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="flex-1 bg-[#0B0C0E] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
            <div>
              <label className="text-xs text-[#8B909A] block mb-1">Background Logo / Image</label>
              <div className="flex items-center gap-2">
                <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1B1E24] hover:bg-[#C81E2B] text-xs font-semibold cursor-pointer transition">
                  <Upload className="w-3.5 h-3.5" /> {bgImageDataUrl ? 'Change Image' : 'Upload Logo/BG'}
                  <input type="file" accept="image/png,image/jpeg" onChange={handleBgUpload} className="hidden" />
                </label>
                {bgImageDataUrl && (
                  <button type="button" onClick={() => setBgImageDataUrl('')} className="p-2 rounded-lg bg-[#0B0C0E] text-rose-400">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="w-full bg-[#C81E2B] hover:bg-[#E02433] disabled:opacity-50 text-white font-semibold py-3 rounded-lg flex items-center justify-center gap-2 transition"
          >
            <Download className="w-4 h-4" />
            {downloading ? 'Generating Printable PDF...' : 'Generate & Download Printable PDF Sheet'}
          </button>
        </div>

        {/* Live Label Preview */}
        <div className="bg-[#14161A] border border-white/10 rounded-xl p-6 flex flex-col items-center justify-center">
          <div className="text-xs text-[#8B909A] uppercase tracking-wider mb-3">Label Print Preview</div>
          <div
            style={{ backgroundColor: bgColor, color: fontColor, borderColor: fontColor }}
            className="relative overflow-hidden w-56 p-5 rounded-lg border-2 text-center space-y-1.5 shadow-xl"
          >
            {bgImageDataUrl && (
              <img
                src={bgImageDataUrl}
                alt="Label Background"
                className="absolute inset-0 w-full h-full object-contain opacity-20 pointer-events-none"
              />
            )}
            <div className="relative z-10 space-y-1">
              <div className="text-xs font-bold uppercase">{selectedTheatreName}</div>
              <div className="text-[11px] uppercase">{selectedScreenName}</div>
              <div className="text-lg font-black pt-1">SEAT A1</div>
              <div className="w-32 h-32 mx-auto my-2 bg-white text-black border border-black/20 flex items-center justify-center text-[10px] font-mono">
                [SHARP QR CODE]
              </div>
              <div className="text-[11px] font-extrabold tracking-wide pt-1">SCAN TO ORDER FOOD</div>
              <div className="text-[10px] font-bold tracking-widest opacity-85">- IN MY</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
