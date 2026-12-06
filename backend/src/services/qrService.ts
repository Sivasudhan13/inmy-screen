import QRCode from 'qrcode';
import PDFDocument from 'pdfkit';
import archiver from 'archiver';
import mongoose from 'mongoose';
import { Response } from 'express';
import {
  Theatre,
  TheatreScreen,
  TheatreSeat,
  SeatQRCode,
  ISeatQRCode,
} from '../models';
import { generateSecureQrToken, hashQrToken } from '../utils/crypto';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

export interface BulkGenerateOptions {
  theatreId?: string;
  screenId?: string;
  seatIds?: string[];
  mode?: 'missing_only' | 'selected' | 'regenerate_selected' | 'regenerate_all';
  confirmRegenerateAll?: boolean;
  adminId: string;
  generatedByType?: 'admin' | 'partner';
  approvalStatus?: 'approved' | 'pending_approval';
}

export interface BulkGenerateResult {
  totalSeats: number;
  existingActiveQr: number;
  newQrGenerated: number;
  failed: number;
  qrCodes: ISeatQRCode[];
}

export async function generateSeatQRCodesBulk(opts: BulkGenerateOptions): Promise<BulkGenerateResult> {
  const mode = opts.mode || 'missing_only';
  if (mode === 'regenerate_all' && !opts.confirmRegenerateAll) {
    throw new AppError(
      'Explicit confirmation (confirmRegenerateAll: true) is required to regenerate all QR codes',
      400,
      'CONFIRMATION_REQUIRED'
    );
  }

  const seatFilter: Record<string, unknown> = { isActive: true, isAisleGap: false };
  if (opts.theatreId) seatFilter.theatreId = new mongoose.Types.ObjectId(opts.theatreId);
  if (opts.screenId) seatFilter.screenId = new mongoose.Types.ObjectId(opts.screenId);
  if (opts.seatIds && opts.seatIds.length > 0) {
    seatFilter._id = { $in: opts.seatIds.map((id) => new mongoose.Types.ObjectId(id)) };
  }

  const seats = await TheatreSeat.find(seatFilter).sort({ gridRow: 1, gridCol: 1 });
  const totalSeats = seats.length;

  if (totalSeats === 0) {
    return { totalSeats: 0, existingActiveQr: 0, newQrGenerated: 0, failed: 0, qrCodes: [] };
  }

  const seatObjectIds = seats.map((s) => s._id);
  const existingNonRevoked = await SeatQRCode.find({
    seatId: { $in: seatObjectIds },
    status: { $ne: 'revoked' },
  });

  const existingBySeat = new Map<string, ISeatQRCode>();
  for (const qr of existingNonRevoked) {
    existingBySeat.set(qr.seatId.toString(), qr);
  }

  let existingActiveQr = 0;
  let newQrGenerated = 0;
  let failed = 0;
  const resultQrs: ISeatQRCode[] = [];

  for (const seat of seats) {
    const seatKey = seat._id.toString();
    const existing = existingBySeat.get(seatKey);

    if (existing && (mode === 'missing_only' || mode === 'selected')) {
      existingActiveQr++;
      resultQrs.push(existing);
      continue;
    }

    try {
      let nextVersion = 1;
      if (existing && (mode === 'regenerate_selected' || mode === 'regenerate_all')) {
        await SeatQRCode.findOneAndUpdate(
          { _id: existing._id, status: { $ne: 'revoked' } },
          {
            $set: {
              status: 'revoked',
              revokedAt: new Date(),
              revokedBy: new mongoose.Types.ObjectId(opts.adminId),
              revokeReason: 'Bulk regeneration',
            },
          }
        );
        nextVersion = existing.qrVersion + 1;
      } else {
        const latestRevoked = await SeatQRCode.findOne({ seatId: seat._id })
          .sort({ qrVersion: -1 })
          .select('qrVersion');
        if (latestRevoked) {
          nextVersion = latestRevoked.qrVersion + 1;
        }
      }

      const rawToken = generateSecureQrToken();
      const secureTokenHash = hashQrToken(rawToken);
      const qrUrl = `${env.qrBaseUrl.replace(/\/$/, '')}/${rawToken}`;

      const created = await SeatQRCode.create({
        theatreId: seat.theatreId,
        screenId: seat.screenId,
        seatId: seat._id,
        secureTokenHash,
        qrUrl,
        qrVersion: nextVersion,
        status: opts.approvalStatus === 'pending_approval' ? 'generated' : 'active',
        approvalStatus: opts.approvalStatus || 'approved',
        generatedByType: opts.generatedByType || 'admin',
        generatedAt: new Date(),
        generatedBy: new mongoose.Types.ObjectId(opts.adminId),
      });

      newQrGenerated++;
      resultQrs.push(created);
    } catch (err) {
      failed++;
      console.error(`[QR Bulk] Failed for seat ${seat.seatCode}:`, (err as Error).message);
    }
  }

  return {
    totalSeats,
    existingActiveQr,
    newQrGenerated,
    failed,
    qrCodes: resultQrs,
  };
}

export async function regenerateSingleQR(
  qrId: string,
  adminId: string,
  reason = 'Admin regenerated QR'
): Promise<ISeatQRCode> {
  const existing = await SeatQRCode.findById(qrId);
  if (!existing) {
    throw new AppError('QR code not found', 404, 'QR_NOT_FOUND');
  }

  // Atomically revoke if not already revoked
  if (existing.status !== 'revoked') {
    await SeatQRCode.findOneAndUpdate(
      { _id: existing._id, status: { $ne: 'revoked' } },
      {
        $set: {
          status: 'revoked',
          revokedAt: new Date(),
          revokedBy: new mongoose.Types.ObjectId(adminId),
          revokeReason: reason,
        },
      }
    );
  }

  const latest = await SeatQRCode.findOne({ seatId: existing.seatId }).sort({ qrVersion: -1 });
  const nextVersion = (latest?.qrVersion || existing.qrVersion) + 1;

  const rawToken = generateSecureQrToken();
  const secureTokenHash = hashQrToken(rawToken);
  const qrUrl = `${env.qrBaseUrl.replace(/\/$/, '')}/${rawToken}`;

  return SeatQRCode.create({
    theatreId: existing.theatreId,
    screenId: existing.screenId,
    seatId: existing.seatId,
    secureTokenHash,
    qrUrl,
    qrVersion: nextVersion,
    status: 'active',
    generatedAt: new Date(),
    generatedBy: new mongoose.Types.ObjectId(adminId),
  });
}

export async function generateQrPngBuffer(qrUrl: string, width = 400): Promise<Buffer> {
  return QRCode.toBuffer(qrUrl, {
    type: 'png',
    width,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: { dark: '#000000', light: '#FFFFFF' },
  });
}

export async function generateQrSvgString(qrUrl: string): Promise<string> {
  return QRCode.toString(qrUrl, {
    type: 'svg',
    margin: 2,
    errorCorrectionLevel: 'H',
    color: { dark: '#000000', light: '#FFFFFF' },
  });
}

export interface PrintableQrItem {
  qrId: string;
  qrUrl: string;
  theatreName: string;
  screenName: string;
  seatCode: string;
  rowLabel: string;
}

export async function fetchPrintableQrItems(params: {
  qrIds?: string[];
  theatreId?: string;
  screenId?: string;
  rows?: string[];
  seatIds?: string[];
  status?: string;
}): Promise<PrintableQrItem[]> {
  const filter: Record<string, unknown> = {};
  if (params.qrIds && params.qrIds.length > 0) {
    filter._id = { $in: params.qrIds.map((id) => new mongoose.Types.ObjectId(id)) };
  }
  if (params.theatreId) filter.theatreId = new mongoose.Types.ObjectId(params.theatreId);
  if (params.screenId) filter.screenId = new mongoose.Types.ObjectId(params.screenId);
  if (params.seatIds && params.seatIds.length > 0) {
    filter.seatId = { $in: params.seatIds.map((id) => new mongoose.Types.ObjectId(id)) };
  }
  if (params.status) {
    filter.status = params.status;
  } else {
    filter.status = { $in: ['active', 'generated'] };
  }

  const qrs = await SeatQRCode.find(filter)
    .populate('theatreId', 'name')
    .populate('screenId', 'name')
    .populate('seatId', 'seatCode rowLabel gridRow gridCol');

  const items: PrintableQrItem[] = [];
  for (const qr of qrs) {
    const theatre = qr.theatreId as unknown as { name: string } | null;
    const screen = qr.screenId as unknown as { name: string } | null;
    const seat = qr.seatId as unknown as { seatCode: string; rowLabel: string } | null;
    if (!theatre || !screen || !seat) continue;
    if (params.rows && params.rows.length > 0 && !params.rows.includes(seat.rowLabel)) continue;

    items.push({
      qrId: qr._id.toString(),
      qrUrl: qr.qrUrl,
      theatreName: theatre.name,
      screenName: screen.name,
      seatCode: seat.seatCode,
      rowLabel: seat.rowLabel,
    });
  }

  items.sort((a, b) => a.seatCode.localeCompare(b.seatCode, undefined, { numeric: true }));
  return items;
}

export async function streamQrZipDownload(
  items: PrintableQrItem[],
  format: 'png' | 'svg',
  res: Response
): Promise<void> {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="inmyscreen-qr-codes-${format}.zip"`);

  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);

  for (const item of items) {
    const safeTheatre = item.theatreName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeScreen = item.screenName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${safeTheatre}/${safeScreen}/${item.seatCode}.${format}`;

    if (format === 'png') {
      const buf = await generateQrPngBuffer(item.qrUrl, 500);
      archive.append(buf, { name: filename });
    } else {
      const svg = await generateQrSvgString(item.qrUrl);
      archive.append(svg, { name: filename });
    }
  }

  await archive.finalize();
}

export async function streamPrintableQrPdf(
  items: PrintableQrItem[],
  options: {
    template?: 'a4_grid' | 'single_large' | 'custom';
    labelsPerPage?: number;
    labelWidthMm?: number;
    labelHeightMm?: number;
    fontColor?: string;
    bgColor?: string;
    backgroundImageDataUrl?: string;
  },
  res: Response
): Promise<void> {
  const template = options.template || 'a4_grid';
  const fontColor = options.fontColor || '#111111';
  const bgColor = options.bgColor || '#FFFFFF';

  let bgImageBuf: Buffer | null = null;
  if (options.backgroundImageDataUrl && options.backgroundImageDataUrl.startsWith('data:image/')) {
    const base64Part = options.backgroundImageDataUrl.split(',')[1];
    if (base64Part) {
      try {
        bgImageBuf = Buffer.from(base64Part, 'base64');
      } catch {
        bgImageBuf = null;
      }
    }
  }

  const doc = new PDFDocument({ size: 'A4', margin: 24 });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="inmyscreen-printable-qr-labels.pdf"');
  doc.pipe(res);

  const pageWidth = doc.page.width - 48;
  const pageHeight = doc.page.height - 48;

  if (template === 'single_large') {
    for (let i = 0; i < items.length; i++) {
      if (i > 0) doc.addPage();
      const item = items[i];
      const png = await generateQrPngBuffer(item.qrUrl, 600);

      doc.save();
      doc.rect(40, 40, pageWidth - 32, pageHeight - 32).fillAndStroke(bgColor, fontColor);
      if (bgImageBuf) {
        doc.save();
        doc.opacity(0.18);
        doc.image(bgImageBuf, 42, 42, { fit: [pageWidth - 36, pageHeight - 36], align: 'center', valign: 'center' });
        doc.restore();
      }
      doc.restore();

      doc.font('Helvetica-Bold').fontSize(22).fillColor(fontColor).text(item.theatreName.toUpperCase(), 40, 85, { align: 'center', width: pageWidth - 32 });
      doc.font('Helvetica').fontSize(17).fillColor(fontColor).text(item.screenName.toUpperCase(), 40, 125, { align: 'center', width: pageWidth - 32 });
      doc.font('Helvetica-Bold').fontSize(34).fillColor(fontColor).text(`SEAT ${item.seatCode}`, 40, 165, { align: 'center', width: pageWidth - 32 });

      const qrSize = 300;
      const qrX = (doc.page.width - qrSize) / 2;
      doc.rect(qrX - 8, 222, qrSize + 16, qrSize + 16).fill('#FFFFFF');
      doc.image(png, qrX, 230, { width: qrSize, height: qrSize });

      doc.font('Helvetica-Bold').fontSize(18).fillColor(fontColor).text('SCAN TO ORDER FOOD', 40, 565, { align: 'center', width: pageWidth - 32 });
      doc.font('Helvetica-Bold').fontSize(13).fillColor(fontColor).text('- IN MY', 40, 595, { align: 'center', width: pageWidth - 32 });
    }
    doc.end();
    return;
  }

  // Grid layout (A4 sheet or custom)
  const labelsPerPage = options.labelsPerPage || 8; // 2 cols x 4 rows default
  const cols = labelsPerPage <= 4 ? 2 : 3;
  const rows = Math.ceil(labelsPerPage / cols);
  const gap = 10;

  const mmToPt = (mm: number) => mm * 2.83465;
  const cellWidth =
    template === 'custom' && options.labelWidthMm
      ? Math.min(mmToPt(options.labelWidthMm), (pageWidth - gap * (cols - 1)) / cols)
      : (pageWidth - gap * (cols - 1)) / cols;
  const cellHeight =
    template === 'custom' && options.labelHeightMm
      ? Math.min(mmToPt(options.labelHeightMm), (pageHeight - gap * (rows - 1)) / rows)
      : (pageHeight - gap * (rows - 1)) / rows;

  for (let i = 0; i < items.length; i++) {
    const indexOnPage = i % (cols * rows);
    if (i > 0 && indexOnPage === 0) {
      doc.addPage();
    }

    const col = indexOnPage % cols;
    const row = Math.floor(indexOnPage / cols);
    const x = 24 + col * (cellWidth + gap);
    const y = 24 + row * (cellHeight + gap);

    const item = items[i];
    const png = await generateQrPngBuffer(item.qrUrl, 360);

    doc.save();
    doc.rect(x, y, cellWidth, cellHeight).lineWidth(1).fillAndStroke(bgColor, fontColor);
    if (bgImageBuf) {
      doc.save();
      doc.opacity(0.18);
      doc.image(bgImageBuf, x + 2, y + 2, { fit: [cellWidth - 4, cellHeight - 4], align: 'center', valign: 'center' });
      doc.restore();
    }
    doc.restore();

    doc.font('Helvetica-Bold').fontSize(9).fillColor(fontColor).text(item.theatreName.toUpperCase(), x + 4, y + 8, {
      width: cellWidth - 8,
      align: 'center',
      ellipsis: true,
    });
    doc.font('Helvetica').fontSize(8).fillColor(fontColor).text(item.screenName.toUpperCase(), x + 4, y + 20, {
      width: cellWidth - 8,
      align: 'center',
    });
    doc.font('Helvetica-Bold').fontSize(12).fillColor(fontColor).text(`SEAT ${item.seatCode}`, x + 4, y + 32, {
      width: cellWidth - 8,
      align: 'center',
    });

    const maxQrSize = Math.min(cellWidth - 28, cellHeight - 82);
    const qrSize = Math.max(50, maxQrSize);
    const qrX = x + (cellWidth - qrSize) / 2;
    const qrY = y + 48;
    doc.rect(qrX - 3, qrY - 3, qrSize + 6, qrSize + 6).fill('#FFFFFF');
    doc.image(png, qrX, qrY, { width: qrSize, height: qrSize });

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(fontColor).text('SCAN TO ORDER FOOD', x + 4, y + cellHeight - 24, {
      width: cellWidth - 8,
      align: 'center',
    });
    doc.font('Helvetica-Bold').fontSize(6.5).fillColor(fontColor).text('- IN MY', x + 4, y + cellHeight - 13, {
      width: cellWidth - 8,
      align: 'center',
    });
  }

  doc.end();
}
