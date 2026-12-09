import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import Razorpay from 'razorpay';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { AppError, asyncHandler } from '../utils/errors';
import { generateRef } from '../utils/crypto';
import { env } from '../config/env';
import { authenticate, requireActor, assertTheatreAccess } from '../middleware/auth';
import { Theatre, PartnerWallet } from '../models';
import { uploadAdVideoFile, fetchAdVideoFromS3 } from '../services/storageService';
import { TheatreAdRateCard } from '../models/TheatreAdRateCard';
import { AdBooking } from '../models/AdBooking';
import {
  AD_DURATIONS,
  AD_DURATION_MAX_MB,
  AdDurationSeconds,
  calculatePartnerAdQuote,
} from '../utils/adPricing';
import { getFeeConfig } from '../services/feeConfigService';

const router = Router();

const adVideosDir = path.resolve(process.cwd(), 'uploads', 'ad-videos');
fs.mkdirSync(adVideosDir, { recursive: true });

const uploadVideo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.mp4', '.mov', '.webm', '.mkv', '.m4v'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!allowed.includes(ext) && !file.mimetype.startsWith('video/')) {
      return cb(new AppError('Only MP4, MOV, or WebM video files are allowed', 400, 'INVALID_VIDEO_TYPE'));
    }
    cb(null, true);
  },
});

async function sendBookingVideo(
  booking: { videoUrl: string; videoFileName?: string },
  res: import('express').Response
): Promise<void> {
  const safeName = path.basename(booking.videoUrl);
  const downloadName = booking.videoFileName || safeName;
  const localPath = path.join(adVideosDir, safeName);
  if (fs.existsSync(localPath)) {
    res.download(localPath, downloadName);
    return;
  }
  const s3Video = await fetchAdVideoFromS3(safeName);
  if (s3Video) {
    res.setHeader('Content-Type', s3Video.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    res.send(s3Video.buffer);
    return;
  }
  throw new AppError('Video file not found in cloud or local storage', 404, 'VIDEO_NOT_FOUND');
}

function getRazorpayInstance(): Razorpay | null {
  if (env.nodeEnv === 'test' || !env.razorpayKeyId || !env.razorpayKeySecret) return null;
  return new Razorpay({ key_id: env.razorpayKeyId, key_secret: env.razorpayKeySecret });
}

const quoteSchema = z.object({
  rateCardId: z.string().min(1),
  durationSeconds: z.coerce
    .number()
    .refine((v): v is AdDurationSeconds => [10, 15, 20, 30, 60].includes(v), {
      message: 'Duration must be 10, 15, 20, 30, or 60 seconds',
    }),
  bookingPeriod: z.enum(['day', 'week', 'month']),
  showMode: z.enum(['all_shows', 'single_show']).default('all_shows'),
  numberOfScreens: z.coerce.number().int().min(1).max(50).default(1),
});

// --- PUBLIC / CUSTOMER ROUTES ---

router.get(
  '/theatre/:theatreId/cards',
  asyncHandler(async (req, res) => {
    const theatre = await Theatre.findById(req.params.theatreId).select('name city state isActive');
    if (!theatre || !theatre.isActive) {
      throw new AppError('Theatre not found', 404, 'THEATRE_NOT_FOUND');
    }
    const cards = await TheatreAdRateCard.find({ theatreId: theatre._id, isActive: true }).sort({ createdAt: -1 });
    res.json({
      success: true,
      data: {
        theatre,
        cards,
        durations: AD_DURATIONS,
        maxMbByDuration: AD_DURATION_MAX_MB,
      },
    });
  })
);

router.post(
  '/upload-video',
  uploadVideo.single('video'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('Video file is required', 400, 'VIDEO_REQUIRED');
    }
    const durationRaw = Number(req.body.durationSeconds || 10) as AdDurationSeconds;
    const maxMb = AD_DURATION_MAX_MB[durationRaw] || 15;
    const maxBytes = maxMb * 1024 * 1024;
    if (req.file.size > maxBytes) {
      throw new AppError(
        `Video exceeds the ${maxMb} MB limit for a ${durationRaw}s advertisement`,
        400,
        'VIDEO_TOO_LARGE'
      );
    }

    const uploaded = await uploadAdVideoFile({
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      buffer: req.file.buffer,
      businessName: typeof req.body.businessName === 'string' ? req.body.businessName : undefined,
      theatreName: typeof req.body.theatreName === 'string' ? req.body.theatreName : undefined,
    });

    res.status(201).json({
      success: true,
      data: {
        videoUrl: uploaded.videoUrl,
        storage: uploaded.storage,
        videoFileName: req.file.originalname || uploaded.filename,
        videoSizeBytes: req.file.size,
      },
    });
  })
);

router.post(
  '/quote',
  asyncHandler(async (req, res) => {
    const body = quoteSchema.parse(req.body);
    const card = await TheatreAdRateCard.findOne({ _id: body.rateCardId, isActive: true });
    if (!card) {
      throw new AppError('Ad rate card not found or inactive', 404, 'RATE_CARD_NOT_FOUND');
    }
    const feeConfig = await getFeeConfig();
    const quote = calculatePartnerAdQuote(
      {
        pricePerShow10s: card.pricePerShow10s,
        showsPerDay: card.showsPerDay,
        durationPrices: card.durationPrices,
        durationSeconds: body.durationSeconds,
        bookingPeriod: body.bookingPeriod,
        showMode: body.showMode,
        numberOfScreens: body.numberOfScreens,
      },
      feeConfig
    );
    res.json({ success: true, data: { card, quote } });
  })
);

router.post(
  '/bookings',
  asyncHandler(async (req, res) => {
    const bookingSchema = quoteSchema.extend({
      theatreId: z.string().min(1),
      businessName: z.string().trim().min(2).max(120),
      contactName: z.string().trim().min(2).max(100),
      mobileNumber: z.string().trim().min(10).max(20),
      email: z.string().trim().email().optional().or(z.literal('')),
      videoUrl: z.string().min(1),
      videoFileName: z.string().min(1),
      videoSizeBytes: z.coerce.number().int().min(1),
      notes: z.string().trim().max(500).optional().or(z.literal('')),
      paymentMethod: z.enum(['online', 'cod']).default('online'),
    });

    const body = bookingSchema.parse(req.body);
    const [theatre, card] = await Promise.all([
      Theatre.findById(body.theatreId),
      TheatreAdRateCard.findOne({ _id: body.rateCardId, theatreId: body.theatreId, isActive: true }),
    ]);

    if (!theatre) throw new AppError('Theatre not found', 404, 'THEATRE_NOT_FOUND');
    if (!card) throw new AppError('Ad rate card not found', 404, 'RATE_CARD_NOT_FOUND');

    const feeConfig = await getFeeConfig();
    const quote = calculatePartnerAdQuote(
      {
        pricePerShow10s: card.pricePerShow10s,
        showsPerDay: card.showsPerDay,
        durationPrices: card.durationPrices,
        durationSeconds: body.durationSeconds,
        bookingPeriod: body.bookingPeriod,
        showMode: body.showMode,
        numberOfScreens: body.numberOfScreens,
      },
      feeConfig
    );

    const bookingRef = generateRef('AD');
    let razorpayOrderId: string | undefined;
    if (body.paymentMethod === 'online') {
      const rzp = getRazorpayInstance();
      razorpayOrderId = `order_dev_${bookingRef}`;
      if (rzp) {
        const rzpOrder = await rzp.orders.create({
          amount: Math.round(quote.fees.totalAmount * 100),
          currency: 'INR',
          receipt: bookingRef,
        });
        razorpayOrderId = rzpOrder.id;
      }
    }

    const booking = await AdBooking.create({
      bookingRef,
      theatreId: theatre._id,
      theatreNameSnapshot: theatre.name,
      rateCardId: card._id,
      rateCardTitleSnapshot: card.title,
      businessName: body.businessName,
      contactName: body.contactName,
      mobileNumber: body.mobileNumber,
      email: body.email || undefined,
      durationSeconds: body.durationSeconds,
      bookingPeriod: body.bookingPeriod,
      showMode: body.showMode,
      numberOfScreens: quote.numberOfScreens,
      totalShows: quote.totalShows,
      perShowRate: quote.perShowRate,
      baseAdPrice: quote.baseAdPrice,
      transactionFee: quote.fees.transactionFee,
      platformFee: quote.fees.platformFee,
      infrastructureFee: quote.fees.infrastructureFee,
      applicationFee: quote.fees.applicationFee,
      applicationFeeGst: quote.fees.applicationFeeGst,
      convenienceFee: quote.fees.convenienceFee,
      convenienceFeeGst: quote.fees.convenienceFeeGst,
      gstAmount: quote.fees.gstAmount,
      totalPayable: quote.fees.totalAmount,
      videoUrl: body.videoUrl,
      videoFileName: body.videoFileName,
      videoSizeBytes: body.videoSizeBytes,
      notes: body.notes,
      paymentMethod: body.paymentMethod,
      paymentStatus: 'pending',
      razorpayOrderId,
      status: body.paymentMethod === 'cod' ? 'confirmed' : 'enquiry',
    });

    res.status(201).json({
      success: true,
      data: {
        booking,
        quote,
        payment:
          body.paymentMethod === 'online'
            ? {
                razorpayOrderId,
                amount: Math.round(quote.fees.totalAmount * 100),
                currency: 'INR',
                keyId: env.razorpayKeyId || 'rzp_test_dev',
              }
            : null,
      },
    });
  })
);

router.post(
  '/bookings/:bookingId/verify-payment',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      razorpayOrderId: z.string(),
      razorpayPaymentId: z.string(),
      razorpaySignature: z.string(),
    });
    const body = schema.parse(req.body);

    const booking = await AdBooking.findById(req.params.bookingId);
    if (!booking) throw new AppError('Ad booking not found', 404, 'AD_BOOKING_NOT_FOUND');

    if (env.razorpayKeySecret && !body.razorpayPaymentId.startsWith('pay_dev_')) {
      const expected = crypto
        .createHmac('sha256', env.razorpayKeySecret)
        .update(`${body.razorpayOrderId}|${body.razorpayPaymentId}`)
        .digest('hex');
      if (expected !== body.razorpaySignature) {
        throw new AppError('Invalid Razorpay signature', 400, 'INVALID_SIGNATURE');
      }
    }

    booking.paymentStatus = 'paid';
    booking.razorpayPaymentId = body.razorpayPaymentId;
    booking.status = 'confirmed';
    await booking.save();

    res.json({ success: true, data: booking });
  })
);

router.get(
  '/bookings/:bookingId/invoice-pdf',
  asyncHandler(async (req, res) => {
    const booking = await AdBooking.findById(req.params.bookingId);
    if (!booking) throw new AppError('Ad booking not found', 404, 'AD_BOOKING_NOT_FOUND');

    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${booking.bookingRef}.pdf"`);
    doc.pipe(res);

    doc.font('Helvetica-Bold').fontSize(20).fillColor('#111111').text('IN MY SCREEN', { align: 'left' });
    doc.font('Helvetica').fontSize(10).fillColor('#555555').text('Theatre Screen Advertising Invoice');
    doc.moveDown(0.5);
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#111111').text(`BOOKING REF: ${booking.bookingRef}`);
    doc.font('Helvetica').fontSize(10).text(`Date: ${new Date(booking.createdAt).toLocaleString('en-IN')}`);
    doc.moveDown(0.6);

    doc.font('Helvetica-Bold').text(`Theatre: ${booking.theatreNameSnapshot}`);
    doc.font('Helvetica').text(`Package: ${booking.rateCardTitleSnapshot}`);
    doc.text(`Schedule: ${booking.durationSeconds}s Ad • ${booking.bookingPeriod.toUpperCase()} • ${booking.totalShows} shows (${booking.numberOfScreens} screen(s))`);
    doc.text(`Business: ${booking.businessName} (${booking.contactName} • ${booking.mobileNumber})`);
    doc.text(`Video File: ${booking.videoFileName}`);
    doc.moveDown();

    doc.moveTo(40, doc.y).lineTo(550, doc.y).stroke('#CCCCCC');
    doc.moveDown(0.6);

    doc.text(`Ad Package Price: ₹${booking.baseAdPrice.toFixed(2)}`, { align: 'right' });
    doc.text(`Convenience Fee: ₹${booking.convenienceFee.toFixed(2)}`, { align: 'right' });
    doc.text(`GST: ₹${booking.gstAmount.toFixed(2)}`, { align: 'right' });
    doc.font('Helvetica-Bold').fontSize(12).text(`Total Payable: ₹${booking.totalPayable.toFixed(2)}`, { align: 'right' });
    doc.moveDown();
    doc.font('Helvetica').fontSize(9).fillColor('#666666').text(
      `Payment Method: ${booking.paymentMethod.toUpperCase()} | Payment Status: ${booking.paymentStatus.toUpperCase()} | Status: ${booking.status.toUpperCase()}`
    );

    doc.end();
  })
);

// --- PARTNER ROUTES ---

const partnerCardSchema = z.object({
  theatreId: z.string(),
  title: z.string().min(2).max(120),
  description: z.string().max(300).optional(),
  contactPhone: z.string().trim().min(10).max(20).optional().or(z.literal('')),
  pricePerShow10s: z.number().min(1),
  showsPerDay: z.number().int().min(1).max(12).default(4),
  durationPrices: z
    .object({
      10: z.number().min(1).optional(),
      15: z.number().min(1).optional(),
      20: z.number().min(1).optional(),
      30: z.number().min(1).optional(),
      60: z.number().min(1).optional(),
    })
    .optional(),
  isActive: z.boolean().default(true),
});

router.get(
  '/partner/cards',
  authenticate,
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const theatreIds = req.auth!.theatreIds || [];
    const cards = await TheatreAdRateCard.find({ theatreId: { $in: theatreIds } }).sort({ createdAt: -1 });
    res.json({ success: true, data: cards });
  })
);

router.post(
  '/partner/cards',
  authenticate,
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const body = partnerCardSchema.parse(req.body);
    assertTheatreAccess(req.auth!, body.theatreId);
    const card = await TheatreAdRateCard.create({
      ...body,
      createdBy: req.auth!.sub,
    });
    res.status(201).json({ success: true, data: card });
  })
);

router.patch(
  '/partner/cards/:cardId',
  authenticate,
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const card = await TheatreAdRateCard.findById(req.params.cardId);
    if (!card) throw new AppError('Ad rate card not found', 404, 'RATE_CARD_NOT_FOUND');
    assertTheatreAccess(req.auth!, card.theatreId.toString());

    const body = partnerCardSchema.partial().parse(req.body);
    Object.assign(card, body);
    await card.save();
    res.json({ success: true, data: card });
  })
);

router.delete(
  '/partner/cards/:cardId',
  authenticate,
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const card = await TheatreAdRateCard.findById(req.params.cardId);
    if (!card) throw new AppError('Ad rate card not found', 404, 'RATE_CARD_NOT_FOUND');
    assertTheatreAccess(req.auth!, card.theatreId.toString());
    await card.deleteOne();
    res.json({ success: true });
  })
);

router.get(
  '/partner/bookings',
  authenticate,
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const theatreIds = req.auth!.theatreIds || [];
    const bookings = await AdBooking.find({ theatreId: { $in: theatreIds } }).sort({ createdAt: -1 }).limit(100);
    res.json({ success: true, data: bookings });
  })
);

router.get(
  '/partner/bookings/:bookingId/download',
  authenticate,
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const booking = await AdBooking.findById(req.params.bookingId);
    if (!booking) throw new AppError('Ad booking not found', 404, 'AD_BOOKING_NOT_FOUND');
    assertTheatreAccess(req.auth!, booking.theatreId.toString());

    await sendBookingVideo(booking, res);
  })
);

router.get(
  '/partner/summary',
  authenticate,
  requireActor('partner'),
  asyncHandler(async (req, res) => {
    const theatreIds = req.auth!.theatreIds || [];
    const bookings = await AdBooking.find({
      theatreId: { $in: theatreIds },
      status: { $nin: ['rejected', 'cancelled'] },
    });

    const summary = bookings.reduce(
      (acc, b) => {
        const base = Number(b.baseAdPrice || 0);
        const fees = Number((b.convenienceFee || 0) + (b.gstAmount || 0));
        const total = Number(b.totalPayable || 0);
        acc.totalBookings += 1;
        acc.partnerAdProfit += base;
        acc.platformAndGstFees += fees;
        acc.grossCollected += total;
        if (b.paymentMethod === 'cod') {
          acc.codBookings += 1;
          acc.codCollectedAtTheatre += total;
        } else if (b.paymentStatus === 'paid') {
          acc.paidOnlineBookings += 1;
          acc.onlineAdRevenue += total;
          acc.onlinePayableToPartner += base;
        }
        return acc;
      },
      {
        totalBookings: 0,
        paidOnlineBookings: 0,
        codBookings: 0,
        grossCollected: 0,
        partnerAdProfit: 0,
        platformAndGstFees: 0,
        onlineAdRevenue: 0,
        onlinePayableToPartner: 0,
        codCollectedAtTheatre: 0,
      }
    );

    res.json({
      success: true,
      data: {
        totalBookings: summary.totalBookings,
        paidOnlineBookings: summary.paidOnlineBookings,
        codBookings: summary.codBookings,
        grossCollected: Number(summary.grossCollected.toFixed(2)),
        partnerAdProfit: Number(summary.partnerAdProfit.toFixed(2)),
        platformAndGstFees: Number(summary.platformAndGstFees.toFixed(2)),
        onlineAdRevenue: Number(summary.onlineAdRevenue.toFixed(2)),
        onlinePayableToPartner: Number(summary.onlinePayableToPartner.toFixed(2)),
        codCollectedAtTheatre: Number(summary.codCollectedAtTheatre.toFixed(2)),
      },
    });
  })
);

// --- ADMIN SCREEN ADS & PAYOUT DASHBOARD ---

router.get(
  '/admin/dashboard',
  authenticate,
  requireActor('admin'),
  asyncHandler(async (_req, res) => {
    const [theatres, wallets, bookings] = await Promise.all([
      Theatre.find().select('name city state theatreCode'),
      PartnerWallet.find().select('theatreId availableBalance grossSales totalPlatformFees'),
      AdBooking.find().sort({ createdAt: -1 }).limit(200),
    ]);

    const walletMap = new Map(wallets.map((w) => [w.theatreId.toString(), w]));
    const theatreAdMap = new Map<
      string,
      {
        adBookingsCount: number;
        adGrossCollected: number;
        adAdminFeesAndGst: number;
        adOnlinePayableToTheatre: number;
        adCodCollectedAtTheatre: number;
        adPartnerTotalProfit: number;
      }
    >();

    for (const b of bookings) {
      if (b.status === 'rejected' || b.status === 'cancelled') continue;
      const tid = b.theatreId.toString();
      const cur = theatreAdMap.get(tid) || {
        adBookingsCount: 0,
        adGrossCollected: 0,
        adAdminFeesAndGst: 0,
        adOnlinePayableToTheatre: 0,
        adCodCollectedAtTheatre: 0,
        adPartnerTotalProfit: 0,
      };
      const base = Number(b.baseAdPrice || 0);
      const fees = Number((b.convenienceFee || 0) + (b.gstAmount || 0));
      const total = Number(b.totalPayable || 0);

      cur.adBookingsCount += 1;
      cur.adGrossCollected += total;
      cur.adAdminFeesAndGst += fees;
      cur.adPartnerTotalProfit += base;
      if (b.paymentMethod === 'cod') {
        cur.adCodCollectedAtTheatre += total;
      } else if (b.paymentStatus === 'paid') {
        cur.adOnlinePayableToTheatre += base;
      }
      theatreAdMap.set(tid, cur);
    }

    const theatreBreakdown = theatres.map((t) => {
      const tid = t._id.toString();
      const wallet = walletMap.get(tid);
      const ad = theatreAdMap.get(tid) || {
        adBookingsCount: 0,
        adGrossCollected: 0,
        adAdminFeesAndGst: 0,
        adOnlinePayableToTheatre: 0,
        adCodCollectedAtTheatre: 0,
        adPartnerTotalProfit: 0,
      };
      const foodPayableToTheatre = Number(Math.max(0, wallet?.availableBalance || 0).toFixed(2));
      const adPayableToTheatre = Number(ad.adOnlinePayableToTheatre.toFixed(2));
      const overallPayableToTheatre = Number((foodPayableToTheatre + adPayableToTheatre).toFixed(2));

      return {
        theatreId: tid,
        theatreName: t.name,
        theatreCode: t.theatreCode,
        city: t.city,
        foodGrossSales: Number((wallet?.grossSales || 0).toFixed(2)),
        foodPayableToTheatre,
        adBookingsCount: ad.adBookingsCount,
        adGrossCollected: Number(ad.adGrossCollected.toFixed(2)),
        adAdminFeesAndGst: Number(ad.adAdminFeesAndGst.toFixed(2)),
        adPayableToTheatre,
        adCodCollectedAtTheatre: Number(ad.adCodCollectedAtTheatre.toFixed(2)),
        overallPayableToTheatre,
      };
    });

    const totals = theatreBreakdown.reduce(
      (acc, row) => {
        acc.totalAdBookings += row.adBookingsCount;
        acc.totalAdGross += row.adGrossCollected;
        acc.totalAdAdminFees += row.adAdminFeesAndGst;
        acc.totalAdPayableToTheatres += row.adPayableToTheatre;
        acc.totalFoodPayableToTheatres += row.foodPayableToTheatre;
        acc.totalOverallPayable += row.overallPayableToTheatre;
        return acc;
      },
      {
        totalAdBookings: 0,
        totalAdGross: 0,
        totalAdAdminFees: 0,
        totalAdPayableToTheatres: 0,
        totalFoodPayableToTheatres: 0,
        totalOverallPayable: 0,
      }
    );

    res.json({
      success: true,
      data: {
        totals: {
          totalAdBookings: totals.totalAdBookings,
          totalAdGross: Number(totals.totalAdGross.toFixed(2)),
          totalAdAdminFees: Number(totals.totalAdAdminFees.toFixed(2)),
          totalAdPayableToTheatres: Number(totals.totalAdPayableToTheatres.toFixed(2)),
          totalFoodPayableToTheatres: Number(totals.totalFoodPayableToTheatres.toFixed(2)),
          totalOverallPayable: Number(totals.totalOverallPayable.toFixed(2)),
        },
        theatreBreakdown,
        bookings,
      },
    });
  })
);

router.get(
  '/admin/bookings/:bookingId/download',
  authenticate,
  requireActor('admin'),
  asyncHandler(async (req, res) => {
    const booking = await AdBooking.findById(req.params.bookingId);
    if (!booking) throw new AppError('Ad booking not found', 404, 'AD_BOOKING_NOT_FOUND');

    await sendBookingVideo(booking, res);
  })
);

export default router;
