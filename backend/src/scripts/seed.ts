import { connectDatabase, disconnectDatabase } from '../config/db';
import {
  User,
  Theatre,
  TheatreScreen,
  TheatreSeat,
  ShowSession,
  Partner,
  PartnerWallet,
  FoodCategory,
  FoodProduct,
  Inventory,
  ProductVariant,
  ProductAddon,
} from '../models';
import { hashPassword } from '../utils/crypto';
import { generateSeatQRCodesBulk } from '../services/qrService';

async function seed() {
  await connectDatabase();
  console.log('[Seed] Connected to MongoDB');

  // 1. Admin User
  let admin = await User.findOne({ email: 'admin@inmyscreen.com' });
  if (!admin) {
    admin = await User.create({
      email: 'admin@inmyscreen.com',
      passwordHash: await hashPassword('Admin@123'),
      fullName: 'IN MY SCREEN Super Admin',
      mobileNumber: '9999999999',
      isMobileVerified: true,
      role: 'super_admin',
    });
    console.log('[Seed] Created Super Admin: admin@inmyscreen.com / Admin@123');
  }

  // 2. Demo Customer
  let customer = await User.findOne({ email: 'customer@inmyscreen.com' });
  if (!customer) {
    customer = await User.create({
      email: 'customer@inmyscreen.com',
      fullName: 'Aarav Sharma',
      mobileNumber: '9876543210',
      isMobileVerified: true,
      googleId: 'dev-google-customer@inmyscreen.com',
      role: 'customer',
    });
  }

  // 3. Theatre: IN MY CINEMAS
  let theatre = await Theatre.findOne({ theatreCode: 'IMC001' });
  if (!theatre) {
    theatre = await Theatre.create({
      theatreCode: 'IMC001',
      name: 'IN MY CINEMAS',
      ownerName: 'Vikram Malhotra',
      contactNumber: '+91 98450 12345',
      email: 'contact@inmycinemas.com',
      address: '42 MG Road, Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560038',
      codEnabled: true,
      operatingStatus: 'active',
      createdBy: admin._id,
    });
    await PartnerWallet.create({ theatreId: theatre._id });
    console.log('[Seed] Created Theatre: IN MY CINEMAS');
  }

  // 4. Screens & Seats
  let screen1 = await TheatreScreen.findOne({ theatreId: theatre._id, screenNumber: 1 });
  if (!screen1) {
    screen1 = await TheatreScreen.create({
      theatreId: theatre._id,
      name: 'Screen 1 - IMAX',
      screenNumber: 1,
      rowsCount: 3,
      columnsCount: 10,
      aisleAfterColumns: [5],
      capacity: 30,
    });

    const rows = ['A', 'B', 'C'];
    const seatsToInsert = [];
    for (let r = 0; r < rows.length; r++) {
      for (let c = 1; c <= 10; c++) {
        seatsToInsert.push({
          theatreId: theatre._id,
          screenId: screen1._id,
          rowLabel: rows[r],
          seatNumber: c,
          seatCode: `${rows[r]}${c}`,
          gridRow: r + 1,
          gridCol: c,
          seatType: r === 2 ? 'Recliner' : r === 1 ? 'Premium' : 'Regular',
          isAisleGap: false,
          isAvailable: true,
          isActive: true,
        });
      }
    }
    await TheatreSeat.insertMany(seatsToInsert);
    await generateSeatQRCodesBulk({
      theatreId: theatre._id.toString(),
      screenId: screen1._id.toString(),
      adminId: admin._id.toString(),
    });
    console.log('[Seed] Created Screen 1 with 30 seats & individual QR codes');
  }

  // 5. Active Show Session
  const existingShow = await ShowSession.findOne({ screenId: screen1._id, status: 'active' });
  if (!existingShow) {
    const now = new Date();
    await ShowSession.create({
      theatreId: theatre._id,
      screenId: screen1._id,
      movieTitle: 'Interstellar: IMAX Re-Release',
      language: 'English',
      showTimeLabel: '6:30 PM',
      startTime: new Date(now.getTime() - 30 * 60 * 1000),
      endTime: new Date(now.getTime() + 4 * 60 * 60 * 1000),
      orderingCutoffTime: new Date(now.getTime() + 3.5 * 60 * 60 * 1000),
      isOrderingAllowed: true,
      status: 'active',
    });
  }

  // 6. Partner Account
  let partner = await Partner.findOne({ email: 'partner@inmyscreen.com' });
  const fullPartnerPerms = {
    canManageTheatres: true,
    canManageScreens: true,
    canManageSeats: true,
    canViewQR: true,
    canGenerateQR: true,
    canDownloadQR: true,
    canPrintQR: true,
    canActivateQR: true,
    canSuspendQR: true,
    canRevokeQR: true,
    canRegenerateQR: true,
    canViewQRAnalytics: true,
    canViewCustomerPhone: true,
    canManageMenu: true,
    canManageOrders: true,
    canViewFinance: true,
  };
  if (!partner) {
    partner = await Partner.create({
      partnerCode: 'PRT-DEMO01',
      username: 'inmycinemas',
      name: 'IN MY CINEMAS Canteen Partner',
      businessName: 'IN MY CINEMAS',
      email: 'partner@inmyscreen.com',
      phone: '9845012345',
      passwordHash: await hashPassword('Partner@123'),
      assignedTheatres: [theatre._id],
      qrGenerationPolicy: 'direct',
      permissions: fullPartnerPerms,
      createdBy: admin._id,
    });
    console.log('[Seed] Created Partner: partner@inmyscreen.com / Partner@123');
  } else {
    partner.permissions = fullPartnerPerms;
    await partner.save();
  }

  // 7. Food Categories & Products
  const catCount = await FoodCategory.countDocuments({ theatreId: theatre._id });
  if (catCount === 0) {
    const categories = await FoodCategory.insertMany([
      { theatreId: theatre._id, name: 'Popcorn', slug: 'popcorn', sortOrder: 1 },
      { theatreId: theatre._id, name: 'Beverages', slug: 'beverages', sortOrder: 2 },
      { theatreId: theatre._id, name: 'Snacks', slug: 'snacks', sortOrder: 3 },
      { theatreId: theatre._id, name: 'Combos', slug: 'combos', sortOrder: 4 },
      { theatreId: theatre._id, name: 'Pizza & Burgers', slug: 'pizza-burgers', sortOrder: 5 },
    ]);

    const products = await FoodProduct.insertMany([
      {
        theatreId: theatre._id,
        categoryId: categories[0]._id,
        name: 'Caramel Gourmet Popcorn',
        description: 'Freshly popped crunchy caramel coated theatre popcorn.',
        price: 260,
        prepTimeMinutes: 5,
        isVeg: true,
      },
      {
        theatreId: theatre._id,
        categoryId: categories[0]._id,
        name: 'Classic Butter Salted Popcorn',
        description: 'Warm golden butter popcorn.',
        price: 220,
        prepTimeMinutes: 4,
        isVeg: true,
      },
      {
        theatreId: theatre._id,
        categoryId: categories[1]._id,
        name: 'Chilled Pepsi / Cola (500ml)',
        description: 'Served ice-cold with straw.',
        price: 140,
        prepTimeMinutes: 2,
        isVeg: true,
      },
      {
        theatreId: theatre._id,
        categoryId: categories[2]._id,
        name: 'Loaded Cheese Nachos',
        description: 'Crispy corn nachos with warm cheddar dip & jalapenos.',
        price: 240,
        prepTimeMinutes: 7,
        isVeg: true,
      },
      {
        theatreId: theatre._id,
        categoryId: categories[3]._id,
        name: 'Blockbuster Couple Combo',
        description: '1 Large Butter Popcorn + 2 Cold Beverages + 1 Nachos.',
        price: 540,
        discountPercent: 10,
        prepTimeMinutes: 8,
        isVeg: true,
      },
      {
        theatreId: theatre._id,
        categoryId: categories[4]._id,
        name: 'Margherita Artisan Pizza (8")',
        description: 'Stone-baked mozzarella & basil pizza.',
        price: 320,
        prepTimeMinutes: 12,
        isVeg: true,
      },
    ]);

    await Inventory.insertMany(
      products.map((p) => ({
        productId: p._id,
        theatreId: theatre._id,
        stockQuantity: 100,
        trackInventory: true,
      }))
    );

    await ProductVariant.insertMany([
      { productId: products[0]._id, theatreId: theatre._id, name: 'Regular', priceDelta: 0, isDefault: true },
      { productId: products[0]._id, theatreId: theatre._id, name: 'Large Tub', priceDelta: 90, isDefault: false },
    ]);

    await ProductAddon.insertMany([
      { productId: products[3]._id, theatreId: theatre._id, name: 'Extra Jalapenos & Salsa', price: 45 },
      { productId: products[0]._id, theatreId: theatre._id, name: 'Extra Butter Drizzle', price: 30 },
    ]);

    console.log('[Seed] Created 5 categories and 6 menu items');
  }

  await disconnectDatabase();
  console.log('[Seed] Completed successfully!');
}

seed().catch((err) => {
  console.error('[Seed] Failed:', err);
  process.exit(1);
});
