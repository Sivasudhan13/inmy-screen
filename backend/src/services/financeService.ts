import PDFDocument from 'pdfkit';
import mongoose from 'mongoose';
import { Response } from 'express';
import {
  IOrder,
  OrderItem,
  PlatformFee,
  FinancialTransaction,
  PartnerWallet,
  Invoice,
} from '../models';
import { generateRef } from '../utils/crypto';
import { env } from '../config/env';
import { getOrderFeeDeduction } from '../utils/pricing';

export async function recordOrderFinancials(order: IOrder): Promise<void> {
  // Idempotent guard: ensure ₹1 platform fee and order ledger are recorded ONLY ONCE
  const existingFee = await PlatformFee.findOne({ orderId: order._id });
  if (existingFee) {
    return;
  }

  const feeAmount = getOrderFeeDeduction(order, env.platformFeeInr);

  await PlatformFee.create({
    orderId: order._id,
    theatreId: order.theatreId,
    amount: feeAmount,
    status: 'recorded',
    recordedAt: new Date(),
  });

  let wallet = await PartnerWallet.findOne({ theatreId: order.theatreId });
  if (!wallet) {
    wallet = await PartnerWallet.create({ theatreId: order.theatreId });
  }

  const netPartnerCredit = Math.max(0, order.totalAmount - feeAmount);
  wallet.grossSales += order.totalAmount;
  wallet.totalPlatformFees += feeAmount;

  if (order.paymentMethod === 'online') {
    wallet.onlineSales += order.totalAmount;
    wallet.availableBalance += netPartnerCredit;
  } else {
    wallet.codCollections += order.totalAmount;
    // For COD, theatre already holds cash; deduct platform fee from availableBalance
    wallet.availableBalance -= feeAmount;
  }
  await wallet.save();

  await FinancialTransaction.create({
    transactionRef: generateRef('TXN'),
    theatreId: order.theatreId,
    orderId: order._id,
    type: 'order_credit',
    amount: order.totalAmount,
    direction: 'credit',
    balanceAfter: wallet.availableBalance + feeAmount,
    description: `Order ${order.orderNumber} (${order.paymentMethod.toUpperCase()})`,
    isImmutable: true,
  });

  await FinancialTransaction.create({
    transactionRef: generateRef('FEE'),
    theatreId: order.theatreId,
    orderId: order._id,
    type: 'platform_fee_debit',
    amount: feeAmount,
    direction: 'debit',
    balanceAfter: wallet.availableBalance,
    description: `IN MY SCREEN Platform Fee (₹${feeAmount}) for ${order.orderNumber}`,
    isImmutable: true,
  });
}

export async function recordRefundFinancials(order: IOrder, refundAmount: number): Promise<void> {
  let wallet = await PartnerWallet.findOne({ theatreId: order.theatreId });
  if (!wallet) {
    wallet = await PartnerWallet.create({ theatreId: order.theatreId });
  }

  wallet.totalRefunds += refundAmount;
  wallet.availableBalance -= refundAmount;
  await wallet.save();

  await FinancialTransaction.create({
    transactionRef: generateRef('REF'),
    theatreId: order.theatreId,
    orderId: order._id,
    type: 'refund_debit',
    amount: refundAmount,
    direction: 'debit',
    balanceAfter: wallet.availableBalance,
    description: `Refund for Order ${order.orderNumber}`,
    isImmutable: true,
  });
}

export async function ensureDigitalInvoice(order: IOrder) {
  const existing = await Invoice.findOne({ orderId: order._id });
  if (existing) return existing;

  return Invoice.create({
    invoiceNumber: generateRef('INV'),
    orderId: order._id,
    customerId: order.customerId,
    theatreId: order.theatreId,
    subtotal: order.subtotal,
    discountAmount: order.discountAmount,
    taxAmount: order.taxAmount,
    platformFee: order.platformFee,
    transactionFee: order.transactionFee ?? 0,
    infrastructureFee: order.infrastructureFee ?? 0,
    applicationFee: order.applicationFee ?? 0,
    convenienceFee: order.convenienceFee ?? 0,
    gstAmount: order.gstAmount ?? 0,
    totalAmount: order.totalAmount,
    issuedAt: new Date(),
  });
}

export async function streamInvoicePdf(order: IOrder, res: Response): Promise<void> {
  const invoice = await ensureDigitalInvoice(order);
  const items = await OrderItem.find({ orderId: order._id });

  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.invoiceNumber}.pdf"`);
  doc.pipe(res);

  doc.font('Helvetica-Bold').fontSize(20).fillColor('#111111').text('IN MY SCREEN', { align: 'left' });
  doc.font('Helvetica').fontSize(10).fillColor('#555555').text('Theatre Seat-Based Food Ordering Platform');
  doc.moveDown(0.5);
  doc.font('Helvetica-Bold').fontSize(14).fillColor('#111111').text(`TAX INVOICE: ${invoice.invoiceNumber}`);
  doc.font('Helvetica').fontSize(10).text(`Order Number: ${order.orderNumber}`);
  doc.text(`Date: ${new Date(invoice.issuedAt).toLocaleString('en-IN')}`);
  doc.moveDown(0.5);

  doc.font('Helvetica-Bold').text(`Theatre: ${order.theatreNameSnapshot}`);
  doc.font('Helvetica').text(`Screen: ${order.screenNameSnapshot}  |  Seat: ${order.seatCodeSnapshot}`);
  doc.text(`Movie: ${order.movieTitleSnapshot} (${order.showTimeSnapshot})`);
  doc.moveDown();

  // Table header
  doc.font('Helvetica-Bold').fontSize(10);
  doc.text('Item', 40, doc.y, { continued: true, width: 260 });
  doc.text('Qty', 310, doc.y, { continued: true, width: 60 });
  doc.text('Price', 380, doc.y, { continued: true, width: 70 });
  doc.text('Total', 460, doc.y, { width: 80, align: 'right' });
  doc.moveTo(40, doc.y + 4).lineTo(550, doc.y + 4).stroke('#CCCCCC');
  doc.moveDown(0.5);

  doc.font('Helvetica').fontSize(10);
  for (const item of items) {
    const y = doc.y;
    doc.text(item.productName + (item.variantName ? ` (${item.variantName})` : ''), 40, y, { width: 260 });
    doc.text(String(item.quantity), 310, y, { width: 60 });
    doc.text(`₹${item.unitPrice.toFixed(2)}`, 380, y, { width: 70 });
    doc.text(`₹${item.lineTotal.toFixed(2)}`, 460, y, { width: 80, align: 'right' });
    doc.moveDown(0.4);
  }

  doc.moveTo(40, doc.y + 4).lineTo(550, doc.y + 4).stroke('#CCCCCC');
  doc.moveDown(0.8);

  doc.text(`Food Price: ₹${order.subtotal.toFixed(2)}`, { align: 'right' });
  if (order.discountAmount > 0) doc.text(`Discount: -₹${order.discountAmount.toFixed(2)}`, { align: 'right' });
  if ((order.convenienceFee ?? 0) > 0) {
    doc.text(`Convenience Fee: ₹${order.convenienceFee.toFixed(2)}`, { align: 'right' });
    doc.text(`GST: ₹${order.taxAmount.toFixed(2)}`, { align: 'right' });
  } else {
    doc.text(`Taxes: ₹${order.taxAmount.toFixed(2)}`, { align: 'right' });
    doc.text(`Platform Fee: ₹${order.platformFee.toFixed(2)}`, { align: 'right' });
  }
  doc.font('Helvetica-Bold').fontSize(12).text(`Total Payable: ₹${order.totalAmount.toFixed(2)}`, { align: 'right' });
  doc.moveDown();
  doc.font('Helvetica').fontSize(9).fillColor('#666666').text(
    `Payment Method: ${order.paymentMethod.toUpperCase()} | Payment Status: ${order.paymentStatus.toUpperCase()}`
  );

  doc.end();
}
