import request from 'supertest';
import crypto from 'crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from '../src/config/env';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import {
  User,
  Theatre,
  TheatreScreen,
  TheatreSeat,
  SeatQRCode,
  ShowSession,
  Partner,
  PartnerWallet,
  FoodCategory,
  FoodProduct,
  Inventory,
  PlatformFee,
} from '../src/models';
import { hashPassword } from '../src/utils/crypto';

let mongoServer: MongoMemoryServer;
const app = createApp();

let adminToken = '';
let partnerToken = '';
let otherPartnerToken = '';
let customerToken = '';

let theatreId = '';
let otherTheatreId = '';
let screenId = '';
let showId = '';
let productId = '';
let firstQrId = '';
let firstQrUrl = '';
let seatOrderingSessionId = '';

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  const admin = await User.create({
    email: 'admin@test.com',
    passwordHash: await hashPassword('Admin@123'),
    fullName: 'Test Admin',
    role: 'super_admin',
    isMobileVerified: true,
  });

  const adminLogin = await request(app).post('/api/v1/auth/admin/login').send({
    email: 'admin@test.com',
    password: 'Admin@123',
  });
  adminToken = adminLogin.body.data.token;

  const custRes = await request(app).post('/api/v1/auth/customer/google').send({
    idToken: 'dev',
    email: 'cust@test.com',
    fullName: 'Test Customer',
  });
  customerToken = custRes.body.data.token;

  // Create Theatre 1 & Theatre 2
  const t1 = await request(app)
    .post('/api/v1/admin/theatres')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      theatreCode: 'T001',
      name: 'IN MY CINEMAS',
      ownerName: 'Owner 1',
      contactNumber: '9999988888',
      email: 't1@test.com',
      address: 'MG Road',
      city: 'Bengaluru',
      state: 'KA',
      postalCode: '560001',
      codEnabled: true,
    });
  theatreId = t1.body.data._id;

  const t2 = await Theatre.create({
    theatreCode: 'T002',
    name: 'OTHER CINEMA',
    ownerName: 'Owner 2',
    contactNumber: '8888877777',
    email: 't2@test.com',
    address: 'Brigade Road',
    city: 'Bengaluru',
    state: 'KA',
    postalCode: '560002',
    createdBy: admin._id,
  });
  otherTheatreId = t2._id.toString();
  await PartnerWallet.create({ theatreId: t2._id });

  // Create Partner 1 (for Theatre 1) and Partner 2 (for Theatre 2)
  await Partner.create({
    name: 'Partner 1',
    email: 'p1@test.com',
    phone: '9876543210',
    passwordHash: await hashPassword('Pass@123'),
    assignedTheatres: [theatreId],
  });
  await Partner.create({
    name: 'Partner 2',
    email: 'p2@test.com',
    phone: '9876543211',
    passwordHash: await hashPassword('Pass@123'),
    assignedTheatres: [otherTheatreId],
  });

  const p1Login = await request(app).post('/api/v1/auth/partner/login').send({
    email: 'p1@test.com',
    password: 'Pass@123',
  });
  partnerToken = p1Login.body.data.token;

  const p2Login = await request(app).post('/api/v1/auth/partner/login').send({
    email: 'p2@test.com',
    password: 'Pass@123',
  });
  otherPartnerToken = p2Login.body.data.token;

  // Create Screen & Bulk Seats (Rows A-B, 5 seats/row = 10 seats)
  const scrRes = await request(app)
    .post(`/api/v1/admin/theatres/${theatreId}/screens`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Screen 1', screenNumber: 1 });
  screenId = scrRes.body.data._id;

  const seatsRes = await request(app)
    .post(`/api/v1/admin/screens/${screenId}/seats/bulk`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ startRow: 'A', endRow: 'B', seatsPerRow: 5, defaultSeatType: 'Regular' });
  expect(seatsRes.status).toBe(201);
  expect(seatsRes.body.data.totalCapacity).toBe(10);

  // Create Active Show Session
  const now = new Date();
  const show = await ShowSession.create({
    theatreId,
    screenId,
    movieTitle: 'Inception IMAX',
    showTimeLabel: '6:30 PM',
    startTime: new Date(now.getTime() - 10 * 60 * 1000),
    endTime: new Date(now.getTime() + 3 * 60 * 60 * 1000),
    orderingCutoffTime: new Date(now.getTime() + 2 * 60 * 60 * 1000),
    isOrderingAllowed: true,
    status: 'active',
  });
  showId = show._id.toString();

  // Create Category & Product
  const cat = await FoodCategory.create({ theatreId, name: 'Popcorn', slug: 'popcorn' });
  const prod = await FoodProduct.create({
    theatreId,
    categoryId: cat._id,
    name: 'Salted Popcorn',
    price: 200,
    taxPercent: 0,
    isAvailable: true,
  });
  productId = prod._id.toString();
  await Inventory.create({ productId: prod._id, theatreId, stockQuantity: 50, trackInventory: true });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('IN MY SCREEN — Core QR, Security, Order & Finance Flows', () => {
  test('1. Permissions: Customer cannot generate QR codes', async () => {
    const res = await request(app)
      .post('/api/v1/admin/qr/generate-bulk')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ theatreId, screenId });
    expect(res.status).toBe(403);
  });

  test('2. Bulk QR generation creates 10 unique QRs and is idempotent on re-run', async () => {
    const first = await request(app)
      .post('/api/v1/admin/qr/generate-bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ theatreId, screenId, mode: 'missing_only' });

    expect(first.status).toBe(201);
    expect(first.body.data.totalSeats).toBe(10);
    expect(first.body.data.newQrGenerated).toBe(10);
    expect(first.body.data.existingActiveQr).toBe(0);

    firstQrId = first.body.data.qrCodes[0]._id;
    firstQrUrl = first.body.data.qrCodes[0].qrUrl;

    // Re-running must NOT create duplicates
    const second = await request(app)
      .post('/api/v1/admin/qr/generate-bulk')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ theatreId, screenId, mode: 'missing_only' });

    expect(second.status).toBe(201);
    expect(second.body.data.newQrGenerated).toBe(0);
    expect(second.body.data.existingActiveQr).toBe(10);
  });

  test('3. QR Download (PNG, SVG, ZIP) & Printable PDF Labels work', async () => {
    const pngRes = await request(app)
      .get(`/api/v1/admin/qr/download?qrId=${firstQrId}&format=png`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers['content-type']).toContain('image/png');

    const pdfRes = await request(app)
      .post('/api/v1/admin/qr/print-pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ theatreId, screenId, template: 'a4_grid', labelsPerPage: 8 });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
  });

  test('4. Customer QR validation resolves exact seat and rejects invalid tokens', async () => {
    const bad = await request(app)
      .post('/api/v1/qr/validate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ qrContent: 'https://inmyscreen.app/seat/invalid-fake-token-123456' });
    expect(bad.status).toBe(404);

    const good = await request(app)
      .post('/api/v1/qr/validate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ qrContent: firstQrUrl });
    expect(good.status).toBe(200);
    expect(good.body.data.verified).toBe(true);
    expect(good.body.data.theatre.name).toBe('IN MY CINEMAS');
    expect(good.body.data.seat.seatCode).toBe('A1');

    const sessRes = await request(app)
      .post('/api/v1/qr/create-seat-session')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ qrId: good.body.data.qrId });
    expect(sessRes.status).toBe(201);
    seatOrderingSessionId = sessRes.body.data._id;
  });

  test('5. Order placement, ₹1 platform fee accounting, and idempotency', async () => {
    const idemKey = 'order-idem-001';
    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        seatOrderingSessionId,
        paymentMethod: 'online',
        idempotencyKey: idemKey,
        items: [{ productId, quantity: 2 }],
      });
    expect(orderRes.status).toBe(201);
    const order = orderRes.body.data.order;
    expect(order.subtotal).toBe(400);
    expect(order.transactionFee).toBe(28);
    expect(order.platformFee).toBe(4);
    expect(order.infrastructureFee).toBe(6);
    expect(order.applicationFee).toBe(4);
    expect(order.convenienceFee).toBe(42);
    expect(order.gstAmount).toBe(8.28);
    expect(order.totalAmount).toBe(450.28);
    expect(order.seatCodeSnapshot).toBe('A1');

    // Duplicate checkout with same idempotencyKey returns existing order
    const dupRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        seatOrderingSessionId,
        paymentMethod: 'online',
        idempotencyKey: idemKey,
        items: [{ productId, quantity: 2 }],
      });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.data.duplicate).toBe(true);

    // Create & verify payment -> records ₹1 platform fee once
    const payCreate = await request(app)
      .post('/api/v1/payments/create')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ orderId: order._id });
    expect(payCreate.status).toBe(201);

    const rzpOrderId = payCreate.body.data.razorpayOrderId;
    const rzpPaymentId = 'pay_test_123';
    const rzpSig = env.razorpayKeySecret
      ? crypto.createHmac('sha256', env.razorpayKeySecret).update(`${rzpOrderId}|${rzpPaymentId}`).digest('hex')
      : 'sig_test_123';

    const payVerify = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        orderId: order._id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: rzpSig,
      });
    expect(payVerify.status).toBe(200);
    expect(payVerify.body.data.order.paymentStatus).toBe('paid');

    const fees = await PlatformFee.find({ orderId: order._id });
    expect(fees.length).toBe(1);
    expect(fees[0].amount).toBe(50.28);

    // Cross-theatre access check: Partner 2 cannot view or update Partner 1's order
    const crossRes = await request(app)
      .patch(`/api/v1/partner/orders/${order._id}/status`)
      .set('Authorization', `Bearer ${otherPartnerToken}`)
      .send({ status: 'accepted' });
    expect(crossRes.status).toBe(403);

    // Partner 1 can accept order
    const acceptRes = await request(app)
      .patch(`/api/v1/partner/orders/${order._id}/status`)
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ status: 'accepted', etaMinutes: 10 });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.status).toBe('accepted');
  });

  test('6. Revoked QR immediately fails validation; Regenerated QR works', async () => {
    const regenRes = await request(app)
      .post(`/api/v1/admin/qr/${firstQrId}/regenerate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Compromised sticker' });
    expect(regenRes.status).toBe(201);
    expect(regenRes.body.data.qrVersion).toBe(2);

    // Old QR URL must fail immediately
    const oldScan = await request(app)
      .post('/api/v1/qr/validate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ qrContent: firstQrUrl });
    expect(oldScan.status).toBe(403);

    // New QR URL must succeed
    const newScan = await request(app)
      .post('/api/v1/qr/validate')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ qrContent: regenRes.body.data.qrUrl });
    expect(newScan.status).toBe(200);
    expect(newScan.body.data.seat.seatCode).toBe('A1');
  });

  test('7. Customer Website Google Lens flow: unauthenticated QR validate -> menu -> cart -> mobile OTP -> order -> invoice', async () => {
    const qrs = await SeatQRCode.find({ theatreId, status: 'active' });
    const rawToken = qrs[1].qrUrl.split('/seat/').pop()!;

    // 1. Unauthenticated QR validation
    const valRes = await request(app).post('/api/v1/qr/validate').send({ secureToken: rawToken });
    expect(valRes.status).toBe(200);
    expect(valRes.body.data.verified).toBe(true);
    expect(valRes.body.data.theatre.id).toBe(theatreId);

    // 2. Unauthenticated Menu Browse
    const menuRes = await request(app).get(`/api/v1/menu/theatre/${theatreId}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.data.products.length).toBeGreaterThan(0);

    // 3. Server-side Cart Validation
    const cartVal = await request(app)
      .post('/api/v1/menu/validate-cart')
      .send({ theatreId, items: [{ productId, quantity: 1 }] });
    expect(cartVal.status).toBe(200);
    expect(cartVal.body.data.platformFee).toBe(2);
    expect(cartVal.body.data.convenienceFee).toBe(24);
    expect(cartVal.body.data.gstAmount).toBe(4.68);
    expect(cartVal.body.data.totalAmount).toBe(228.68);

    // 4. Mobile OTP Auth at Checkout
    const otpSend = await request(app)
      .post('/api/v1/auth/customer/mobile-send-otp')
      .send({ fullName: 'Web Guest', mobileNumber: '9123456789' });
    expect(otpSend.status).toBe(200);
    const devOtp = otpSend.body.data.devOtp;

    const otpVerify = await request(app)
      .post('/api/v1/auth/customer/mobile-verify-otp')
      .send({ mobileNumber: '9123456789', otp: devOtp });
    expect(otpVerify.status).toBe(200);
    const webToken = otpVerify.body.data.token;

    // 5. Create seat session & place COD order
    const sess = await request(app)
      .post('/api/v1/qr/create-seat-session')
      .set('Authorization', `Bearer ${webToken}`)
      .send({ qrId: valRes.body.data.qrId });
    expect(sess.status).toBe(201);

    const ord = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${webToken}`)
      .send({
        seatOrderingSessionId: sess.body.data._id,
        paymentMethod: 'cod',
        items: [{ productId, quantity: 1 }],
      });
    expect(ord.status).toBe(201);

    // 6. Digital Invoice
    const inv = await request(app)
      .get(`/api/v1/orders/${ord.body.data.order._id}/invoice`)
      .set('Authorization', `Bearer ${webToken}`);
    expect(inv.status).toBe(200);
    expect(inv.body.data.invoice.invoiceNumber).toContain('INV-');
  });

  test('8. Super Admin Partner Creation, Temp Password, First-Login Change, Partner QR Gen & Isolation', async () => {
    // 1. Admin creates partner with auto-generated credentials & admin_approval QR policy
    const createRes = await request(app)
      .post('/api/v1/admin/partners')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'New Theatre Partner',
        businessName: 'New Cinema Group',
        email: 'newpartner@test.com',
        phone: '9888877777',
        qrGenerationPolicy: 'admin_approval',
        assignedTheatres: [otherTheatreId],
      });
    expect(createRes.status).toBe(201);
    const creds = createRes.body.data.credentials;
    expect(creds.partnerCode).toContain('PRT-');
    expect(creds.temporaryPassword).toBeTruthy();

    // 2. Partner logs in with username & temporary password -> mustChangePassword = true
    const loginRes = await request(app).post('/api/v1/auth/partner/login').send({
      email: creds.username,
      password: creds.temporaryPassword,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.mustChangePassword).toBe(true);
    const newPartnerToken = loginRes.body.data.token;

    // 3. Partner changes password
    const chgRes = await request(app)
      .post('/api/v1/auth/partner/change-password')
      .set('Authorization', `Bearer ${newPartnerToken}`)
      .send({ newPassword: 'NewStrongPassword@123' });
    expect(chgRes.status).toBe(200);

    // 4. Partner cannot access Theatre 1 (not assigned)
    const crossScreen = await request(app)
      .post(`/api/v1/partner/theatres/${theatreId}/screens`)
      .set('Authorization', `Bearer ${newPartnerToken}`)
      .send({ name: 'Unauthorized Screen', screenNumber: 9 });
    expect(crossScreen.status).toBe(403);

    // 5. Partner creates screen & bulk seats in assigned Theatre 2
    const scrRes = await request(app)
      .post(`/api/v1/partner/theatres/${otherTheatreId}/screens`)
      .set('Authorization', `Bearer ${newPartnerToken}`)
      .send({ name: 'Partner Screen 1', screenNumber: 1 });
    expect(scrRes.status).toBe(201);
    const pScreenId = scrRes.body.data._id;

    const seatsRes = await request(app)
      .post(`/api/v1/partner/screens/${pScreenId}/seats/bulk`)
      .set('Authorization', `Bearer ${newPartnerToken}`)
      .send({ startRow: 'A', endRow: 'A', seatsPerRow: 3 });
    expect(seatsRes.status).toBe(201);
    expect(seatsRes.body.data.totalCapacity).toBe(3);

    // 6. Partner generates QR codes under admin_approval policy -> pending_approval
    const qrGenRes = await request(app)
      .post('/api/v1/partner/qr/generate-bulk')
      .set('Authorization', `Bearer ${newPartnerToken}`)
      .send({ theatreId: otherTheatreId, screenId: pScreenId });
    expect(qrGenRes.status).toBe(201);
    expect(qrGenRes.body.data.newQrGenerated).toBe(3);
    const pendingQr = qrGenRes.body.data.qrCodes[0];
    expect(pendingQr.approvalStatus).toBe('pending_approval');

    // Pending QR cannot be scanned by customer until Admin approves
    const preApproveScan = await request(app)
      .post('/api/v1/qr/validate')
      .send({ qrContent: pendingQr.qrUrl });
    expect(preApproveScan.status).toBe(403);

    // Admin approves QR
    const approveRes = await request(app)
      .post(`/api/v1/admin/qr/${pendingQr._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('active');

    // Admin Business Monitoring endpoint returns real metrics
    const monRes = await request(app)
      .get('/api/v1/admin/business-monitoring?range=30d')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(monRes.status).toBe(200);
    expect(monRes.body.data.totalPartners).toBeGreaterThanOrEqual(3);
  });

  test('9. End-to-End Partner Exact Seat Count -> QR Image -> Product Image Upload -> Customer Menu Visibility', async () => {
    // 1. Partner creates a new screen & exact 17 seats (e.g. 6 per row -> A1..A6, B1..B6, C1..C5)
    const scrRes = await request(app)
      .post(`/api/v1/partner/theatres/${theatreId}/screens`)
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ name: 'Partner Exact Screen', screenNumber: 7 });
    expect(scrRes.status).toBe(201);
    const exactScreenId = scrRes.body.data._id;

    const seatsRes = await request(app)
      .post(`/api/v1/partner/screens/${exactScreenId}/seats/bulk`)
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ totalSeats: 17, seatsPerRow: 6, defaultSeatType: 'Premium' });
    expect(seatsRes.status).toBe(201);
    expect(seatsRes.body.data.totalCapacity).toBe(17);

    // 2. Partner generates QR codes for all 17 seats
    const qrRes = await request(app)
      .post('/api/v1/partner/qr/generate-bulk')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ theatreId, screenId: exactScreenId, mode: 'missing_only' });
    expect(qrRes.status).toBe(201);
    expect(qrRes.body.data.totalSeats).toBe(17);
    expect(qrRes.body.data.newQrGenerated).toBe(17);
    expect(qrRes.body.data.pendingQr).toBe(0);

    // Verify partner QR image endpoint returns PNG
    const sampleQrId = qrRes.body.data.qrCodes[0]._id;
    const imgRes = await request(app)
      .get(`/api/v1/partner/qr/${sampleQrId}/image?format=png`)
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers['content-type']).toContain('image/png');

    // 3. Partner uploads a real PNG image for a new food product
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );
    const uploadRes = await request(app)
      .post('/api/v1/partner/menu/upload-image')
      .set('Authorization', `Bearer ${partnerToken}`)
      .attach('image', tinyPng, 'popcorn.png');
    expect(uploadRes.status).toBe(201);
    const uploadedImageUrl = uploadRes.body.data.imageUrl;
    expect(uploadedImageUrl).toContain('/uploads/products/');

    // Verify static /uploads serves the uploaded image
    const staticRes = await request(app).get(uploadedImageUrl);
    expect(staticRes.status).toBe(200);

    // 4. Partner creates category & product with uploaded image
    const catRes = await request(app)
      .post('/api/v1/partner/menu/categories')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ theatreId, name: 'Gourmet Tubs' });
    expect(catRes.status).toBe(201);

    const prodRes = await request(app)
      .post('/api/v1/partner/menu/products')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({
        theatreId,
        categoryId: catRes.body.data._id,
        name: 'Truffle Butter Popcorn',
        description: 'Freshly popped truffle butter popcorn',
        imageUrl: uploadedImageUrl,
        price: 350,
        prepTimeMinutes: 6,
        stockQuantity: 40,
        isVeg: true,
      });
    expect(prodRes.status).toBe(201);

    // 5. Customer fetches menu and sees the new product with its uploaded imageUrl
    const custMenuRes = await request(app).get(`/api/v1/menu/theatre/${theatreId}`);
    expect(custMenuRes.status).toBe(200);
    const createdProd = custMenuRes.body.data.products.find(
      (p: { name: string }) => p.name === 'Truffle Butter Popcorn'
    );
    expect(createdProd).toBeTruthy();
    expect(createdProd.imageUrl).toBe(uploadedImageUrl);
    expect(createdProd.price).toBe(350);
    expect(createdProd.inStock).toBe(true);
  });

  test('10. Admin Add Partner with Theatre Name auto-creates Theatre -> Partner adds Screen -> Seats -> QR', async () => {
    const createRes = await request(app)
      .post('/api/v1/admin/partners')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Kasi Owner',
        theatreName: 'Kasi Cinemas',
        email: 'kasi@test.com',
        phone: '9777766666',
        city: 'Chennai',
        partnerType: 'both',
      });
    expect(createRes.status).toBe(201);
    const { credentials, partner } = createRes.body.data;
    expect(partner.assignedTheatres.length).toBe(1);
    expect(partner.assignedTheatres[0].name).toBe('Kasi Cinemas');
    const kasiTheatreId = partner.assignedTheatres[0]._id;

    const loginRes = await request(app).post('/api/v1/auth/partner/login').send({
      email: credentials.email,
      password: credentials.temporaryPassword,
    });
    expect(loginRes.status).toBe(200);
    const kasiToken = loginRes.body.data.token;

    const scrRes = await request(app)
      .post(`/api/v1/partner/theatres/${kasiTheatreId}/screens`)
      .set('Authorization', `Bearer ${kasiToken}`)
      .send({ name: 'Demo Screen 1', screenNumber: 1 });
    expect(scrRes.status).toBe(201);

    const seatsRes = await request(app)
      .post(`/api/v1/partner/screens/${scrRes.body.data._id}/seats/bulk`)
      .set('Authorization', `Bearer ${kasiToken}`)
      .send({ totalSeats: 12, seatsPerRow: 4 });
    expect(seatsRes.status).toBe(201);
    expect(seatsRes.body.data.totalCapacity).toBe(12);

    const qrRes = await request(app)
      .post('/api/v1/partner/qr/generate-bulk')
      .set('Authorization', `Bearer ${kasiToken}`)
      .send({ theatreId: kasiTheatreId, screenId: scrRes.body.data._id });
    expect(qrRes.status).toBe(201);
    expect(qrRes.body.data.newQrGenerated).toBe(12);
  });

  test('11. Direct Landing (/) Quick-Checkout + Demo Seat (IN MY CINEMAS) -> Menu -> Cart without disturbing QR flow', async () => {
    const quickRes = await request(app)
      .post('/api/v1/auth/customer/quick-checkout')
      .send({ fullName: 'Walkin Guest', mobileNumber: '9000011111' });
    expect(quickRes.status).toBe(200);
    const guestToken = quickRes.body.data.token;

    const demoRes = await request(app).get('/api/v1/qr/demo-seat');
    expect(demoRes.status).toBe(200);
    expect(demoRes.body.data.theatre.name).toBe('IN MY CINEMAS');
    expect(demoRes.body.data.isDemoEntry).toBe(true);

    const menuRes = await request(app).get(`/api/v1/menu/theatre/${demoRes.body.data.theatre.id}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.data.products.length).toBeGreaterThan(0);

    const sessRes = await request(app)
      .post('/api/v1/qr/create-seat-session')
      .set('Authorization', `Bearer ${guestToken}`)
      .send({ qrId: demoRes.body.data.qrId });
    expect(sessRes.status).toBe(201);
  });

  test('12. Admin Theatre Profile Analytics (today/3d/7d/30d, COD/Online profit, products sold) & Settlement Payout Deduction', async () => {
    const todayRes = await request(app)
      .get(`/api/v1/admin/theatres/${theatreId}/profile?range=today`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(todayRes.status).toBe(200);
    const prof = todayRes.body.data;
    expect(prof.theatre._id).toBe(theatreId);
    expect(prof.analytics.totalOrders).toBeGreaterThanOrEqual(1);
    expect(prof.analytics.onlineOrdersCount).toBeGreaterThanOrEqual(1);
    expect(prof.analytics.onlinePlatformProfit).toBeGreaterThanOrEqual(1);
    expect(prof.analytics.totalPlatformProfit).toBeGreaterThanOrEqual(1);
    expect(prof.productsSold.length).toBeGreaterThanOrEqual(1);

    for (const r of ['3d', '7d', '30d']) {
      const rRes = await request(app)
        .get(`/api/v1/admin/theatres/${theatreId}/profile?range=${r}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(rRes.status).toBe(200);
      expect(rRes.body.data.range.label).toBe(r);
    }

    const beforeBalance = Number(prof.wallet.availableBalance);
    expect(beforeBalance).toBeGreaterThanOrEqual(100);

    const settleRes = await request(app)
      .post(`/api/v1/admin/theatres/${theatreId}/settlements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 100, utrNumber: 'UTR_TEST_001', note: 'Weekly test payout' });
    expect(settleRes.status).toBe(201);
    expect(settleRes.body.data.wallet.availableBalance).toBe(Number((beforeBalance - 100).toFixed(2)));
    expect(settleRes.body.data.wallet.totalSettled).toBeGreaterThanOrEqual(100);

    const afterRes = await request(app)
      .get(`/api/v1/admin/theatres/${theatreId}/profile?range=today`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterRes.status).toBe(200);
    expect(afterRes.body.data.settlements.length).toBeGreaterThanOrEqual(1);
    expect(afterRes.body.data.settlements[0].utrNumber).toBe('UTR_TEST_001');
  });

  test('13. Partner Dashboard date filters (3d, 7d, 30d, custom date range)', async () => {
    for (const r of ['3d', '7d', '30d']) {
      const res = await request(app)
        .get(`/api/v1/partner/dashboard?range=${r}`)
        .set('Authorization', `Bearer ${partnerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.range.label).toBe(r);
      expect(res.body.data.filteredOrdersCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.grossSales).toBeGreaterThan(0);
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const customRes = await request(app)
      .get(`/api/v1/partner/dashboard?range=custom&from=${todayStr}&to=${todayStr}`)
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(customRes.status).toBe(200);
    expect(customRes.body.data.range.label).toBe('custom');
    expect(customRes.body.data.grossSales).toBeGreaterThan(0);

    // Past date range with no orders should return 0 sales
    const emptyRes = await request(app)
      .get('/api/v1/partner/dashboard?range=custom&from=2020-01-01&to=2020-01-02')
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data.filteredOrdersCount).toBe(0);
    expect(emptyRes.body.data.grossSales).toBe(0);
  });

  test('14. Customer Profile SOS alert -> Partner SOS Alerts section with seat, name, and phone', async () => {
    const sosRes = await request(app)
      .post('/api/v1/customer/sos')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        theatreId,
        theatreName: 'Test Cinema',
        screenName: 'Screen 1',
        seatCode: 'A1',
      });
    expect(sosRes.status).toBe(201);
    const alertId = sosRes.body.data._id;
    expect(sosRes.body.data.seatCode).toBe('A1');
    expect(sosRes.body.data.status).toBe('active');
    expect(sosRes.body.data.customerName).toBeTruthy();
    expect(sosRes.body.data.customerPhone).toBeTruthy();

    const listRes = await request(app)
      .get('/api/v1/partner/sos-alerts')
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(listRes.status).toBe(200);
    const found = listRes.body.data.find((a: { _id: string }) => a._id === alertId);
    expect(found).toBeTruthy();
    expect(found.seatCode).toBe('A1');

    const ackRes = await request(app)
      .patch(`/api/v1/partner/sos-alerts/${alertId}`)
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ status: 'acknowledged' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.status).toBe('acknowledged');

    const resRes = await request(app)
      .patch(`/api/v1/partner/sos-alerts/${alertId}`)
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ status: 'resolved' });
    expect(resRes.status).toBe(200);
    expect(resRes.body.data.status).toBe('resolved');
  });

  test('15. Partner creates Staff ID & password -> Staff logs in -> FIFO order accept & stage progression', async () => {
    const createStaffRes = await request(app)
      .post('/api/v1/partner/staff')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({
        theatreId,
        staffCode: 'STF101',
        name: 'Delivery Ravi',
        email: 'ravi.staff@theatre.com',
        phone: '9888877777',
        password: 'StaffPassword123',
        staffRole: 'delivery',
      });
    expect(createStaffRes.status).toBe(201);
    expect(createStaffRes.body.data.staffCode).toBe('STF101');

    const staffLoginRes = await request(app).post('/api/v1/auth/partner/login').send({
      email: 'STF101',
      password: 'StaffPassword123',
    });
    expect(staffLoginRes.status).toBe(200);
    expect(staffLoginRes.body.data.actorType).toBe('staff');
    expect(staffLoginRes.body.data.staff.staffCode).toBe('STF101');
    const staffToken = staffLoginRes.body.data.token;

    const queueRes = await request(app)
      .get('/api/v1/partner/orders?sort=asc')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.data.length).toBeGreaterThanOrEqual(1);
    const firstOrderId = queueRes.body.data[0]._id;

    for (const nextStatus of ['preparing', 'ready', 'out_for_delivery', 'delivered']) {
      const stRes = await request(app)
        .patch(`/api/v1/partner/orders/${firstOrderId}/status`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ status: nextStatus });
      expect(stRes.status).toBe(200);
      expect(stRes.body.data.status).toBe(nextStatus);
    }
  });
});
