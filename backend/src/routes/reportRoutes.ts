import { Router, Response } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import mongoose from 'mongoose';
import { Order, OrderItem, QRScanLog, SeatQRCode } from '../models';
import { asyncHandler } from '../utils/errors';
import { authenticate, requireActor, assertTheatreAccess } from '../middleware/auth';

const router = Router();
router.use(authenticate, requireActor('admin', 'partner'));

function buildMatchFilter(req: { auth?: { actorType: string; theatreIds?: string[] }; query: Record<string, unknown> }) {
  const match: Record<string, unknown> = {};
  const theatreId = req.query.theatreId ? String(req.query.theatreId) : undefined;
  if (req.auth!.actorType === 'partner') {
    const allowed = (req.auth!.theatreIds || []).map((id) => new mongoose.Types.ObjectId(id));
    if (theatreId) {
      assertTheatreAccess(req.auth! as never, theatreId);
      match.theatreId = new mongoose.Types.ObjectId(theatreId);
    } else {
      match.theatreId = { $in: allowed };
    }
  } else if (theatreId) {
    match.theatreId = new mongoose.Types.ObjectId(theatreId);
  }
  if (req.query.from || req.query.to) {
    const df: Record<string, Date> = {};
    if (req.query.from) df.$gte = new Date(String(req.query.from));
    if (req.query.to) df.$lte = new Date(String(req.query.to));
    match.createdAt = df;
  }
  return match;
}

async function sendExportResponse(
  res: Response,
  format: string,
  title: string,
  columns: { header: string; key: string; width?: number }[],
  rows: Record<string, unknown>[]
) {
  const fmt = format.toLowerCase();
  if (fmt === 'csv') {
    const headerLine = columns.map((c) => `"${c.header}"`).join(',');
    const bodyLines = rows.map((r) =>
      columns.map((c) => `"${String(r[c.key] ?? '').replace(/"/g, '""')}"`).join(',')
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${title.toLowerCase().replace(/\s+/g, '-')}.csv"`);
    return res.send([headerLine, ...bodyLines].join('\n'));
  }

  if (fmt === 'xlsx' || fmt === 'excel') {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(title);
    ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width || 20 }));
    rows.forEach((r) => ws.addRow(r));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${title.toLowerCase().replace(/\s+/g, '-')}.xlsx"`);
    await wb.xlsx.write(res);
    return res.end();
  }

  if (fmt === 'pdf') {
    const doc = new PDFDocument({ size: 'A4', margin: 32, layout: 'landscape' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${title.toLowerCase().replace(/\s+/g, '-')}.pdf"`);
    doc.pipe(res);
    doc.font('Helvetica-Bold').fontSize(16).text(`IN MY SCREEN — ${title}`);
    doc.font('Helvetica').fontSize(9).text(`Generated: ${new Date().toLocaleString('en-IN')}`);
    doc.moveDown();

    const colW = Math.floor((doc.page.width - 64) / columns.length);
    doc.font('Helvetica-Bold').fontSize(8);
    let x = 32;
    const headerY = doc.y;
    for (const c of columns) {
      doc.text(c.header, x, headerY, { width: colW - 4 });
      x += colW;
    }
    doc.moveDown();
    doc.font('Helvetica').fontSize(8);

    for (const r of rows.slice(0, 100)) {
      let rx = 32;
      const ry = doc.y;
      if (ry > doc.page.height - 50) {
        doc.addPage();
      }
      for (const c of columns) {
        doc.text(String(r[c.key] ?? ''), rx, doc.y, { width: colW - 4, continued: false });
        rx += colW;
      }
      doc.moveDown(0.3);
    }
    doc.end();
    return;
  }

  return res.json({ success: true, data: rows });
}

router.get(
  '/sales',
  asyncHandler(async (req, res) => {
    const match = buildMatchFilter(req as never);
    const orders = await Order.find(match).sort({ createdAt: -1 }).limit(500);
    const rows = orders.map((o) => ({
      orderNumber: o.orderNumber,
      theatre: o.theatreNameSnapshot,
      screen: o.screenNameSnapshot,
      seat: o.seatCodeSnapshot,
      movie: o.movieTitleSnapshot,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      status: o.status,
      subtotal: o.subtotal,
      convenienceFee: o.convenienceFee ?? 0,
      taxAmount: o.taxAmount,
      platformFee: o.platformFee,
      totalAmount: o.totalAmount,
      createdAt: o.createdAt.toISOString(),
    }));

    return sendExportResponse(
      res,
      String(req.query.format || 'json'),
      'Sales Report',
      [
        { header: 'Order #', key: 'orderNumber', width: 22 },
        { header: 'Theatre', key: 'theatre', width: 24 },
        { header: 'Screen', key: 'screen', width: 14 },
        { header: 'Seat', key: 'seat', width: 10 },
        { header: 'Movie', key: 'movie', width: 24 },
        { header: 'Method', key: 'paymentMethod', width: 10 },
        { header: 'Status', key: 'status', width: 16 },
        { header: 'Food Price', key: 'subtotal', width: 12 },
        { header: 'Convenience Fee', key: 'convenienceFee', width: 16 },
        { header: 'GST', key: 'taxAmount', width: 12 },
        { header: 'Platform Fee', key: 'platformFee', width: 12 },
        { header: 'Total (INR)', key: 'totalAmount', width: 14 },
        { header: 'Date', key: 'createdAt', width: 24 },
      ],
      rows
    );
  })
);

router.get(
  '/products',
  asyncHandler(async (req, res) => {
    const match = buildMatchFilter(req as never);
    const orders = await Order.find({ ...match, status: { $nin: ['rejected', 'cancelled'] } }).select('_id');
    const orderIds = orders.map((o) => o._id);

    const agg = await OrderItem.aggregate([
      { $match: { orderId: { $in: orderIds } } },
      {
        $group: {
          _id: '$productName',
          totalQuantity: { $sum: '$quantity' },
          totalRevenue: { $sum: '$lineTotal' },
          orderCount: { $sum: 1 },
        },
      },
      { $sort: { totalRevenue: -1 } },
    ]);

    const rows = agg.map((a) => ({
      productName: a._id,
      totalQuantity: a.totalQuantity,
      totalRevenue: Number(a.totalRevenue.toFixed(2)),
      orderCount: a.orderCount,
    }));

    return sendExportResponse(
      res,
      String(req.query.format || 'json'),
      'Product Sales Report',
      [
        { header: 'Product Name', key: 'productName', width: 30 },
        { header: 'Qty Sold', key: 'totalQuantity', width: 14 },
        { header: 'Orders', key: 'orderCount', width: 14 },
        { header: 'Revenue (INR)', key: 'totalRevenue', width: 18 },
      ],
      rows
    );
  })
);

router.get(
  '/customers',
  asyncHandler(async (req, res) => {
    const match = buildMatchFilter(req as never);
    const agg = await Order.aggregate([
      { $match: { ...match, status: { $nin: ['rejected', 'cancelled'] } } },
      {
        $group: {
          _id: '$customerId',
          totalOrders: { $sum: 1 },
          totalSpent: { $sum: '$totalAmount' },
          lastOrderAt: { $max: '$createdAt' },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      { $sort: { totalSpent: -1 } },
    ]);

    const rows = agg.map((c) => ({
      customerName: c.user?.fullName || 'Unknown',
      email: c.user?.email || '',
      mobileNumber: c.user?.mobileNumber || '',
      totalOrders: c.totalOrders,
      totalSpent: Number(c.totalSpent.toFixed(2)),
      lastOrderAt: c.lastOrderAt ? new Date(c.lastOrderAt).toISOString() : '',
    }));

    return sendExportResponse(
      res,
      String(req.query.format || 'json'),
      'Customer Report',
      [
        { header: 'Customer Name', key: 'customerName', width: 24 },
        { header: 'Email', key: 'email', width: 28 },
        { header: 'Mobile', key: 'mobileNumber', width: 16 },
        { header: 'Orders', key: 'totalOrders', width: 12 },
        { header: 'Total Spent (INR)', key: 'totalSpent', width: 18 },
        { header: 'Last Order', key: 'lastOrderAt', width: 24 },
      ],
      rows
    );
  })
);

router.get(
  '/qr',
  asyncHandler(async (req, res) => {
    const match = buildMatchFilter(req as never);
    delete match.createdAt;
    const qrs = await SeatQRCode.find(match)
      .populate('theatreId', 'name')
      .populate('screenId', 'name')
      .populate('seatId', 'seatCode seatType')
      .limit(1000);

    const scanOrderCounts = await QRScanLog.aggregate([
      { $match: { ...match, orderCreated: true } },
      { $group: { _id: '$qrId', ordersCount: { $sum: 1 } } },
    ]);
    const ocMap = new Map(scanOrderCounts.map((x) => [String(x._id), x.ordersCount]));

    const rows = qrs.map((q) => ({
      theatre: (q.theatreId as unknown as { name?: string })?.name || '',
      screen: (q.screenId as unknown as { name?: string })?.name || '',
      seat: (q.seatId as unknown as { seatCode?: string })?.seatCode || '',
      status: q.status,
      qrVersion: q.qrVersion,
      totalScans: q.totalScans,
      ordersGenerated: ocMap.get(q._id.toString()) || 0,
      lastScannedAt: q.lastScannedAt ? q.lastScannedAt.toISOString() : '',
    }));

    return sendExportResponse(
      res,
      String(req.query.format || 'json'),
      'QR Analytics Report',
      [
        { header: 'Theatre', key: 'theatre', width: 24 },
        { header: 'Screen', key: 'screen', width: 16 },
        { header: 'Seat', key: 'seat', width: 10 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Version', key: 'qrVersion', width: 10 },
        { header: 'Total Scans', key: 'totalScans', width: 14 },
        { header: 'Orders', key: 'ordersGenerated', width: 12 },
        { header: 'Last Scanned', key: 'lastScannedAt', width: 24 },
      ],
      rows
    );
  })
);

export default router;
