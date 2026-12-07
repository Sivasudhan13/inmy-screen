import { Router } from 'express';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { User, Partner, PartnerStaff, AuditLog } from '../models';
import { asyncHandler, AppError } from '../utils/errors';
import {
  signAccessToken,
  verifyPassword,
  generateOtp,
  hashOtp,
} from '../utils/crypto';
import { authenticate } from '../middleware/auth';
import { authLimiter } from '../middleware/rateLimit';
import { env } from '../config/env';

const router = Router();
const googleClient = new OAuth2Client(env.googleClientId || undefined);

router.post(
  '/customer/google',
  authLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      idToken: z.string().min(1),
      email: z.string().email().optional(),
      fullName: z.string().optional(),
      googleId: z.string().optional(),
      avatarUrl: z.string().optional(),
    });
    const body = schema.parse(req.body);

    let email = body.email;
    let fullName = body.fullName;
    let googleId = body.googleId;
    let avatarUrl = body.avatarUrl;

    if (env.googleClientId) {
      const ticket = await googleClient.verifyIdToken({
        idToken: body.idToken,
        audience: env.googleClientId,
      });
      const payload = ticket.getPayload();
      if (!payload || !payload.email) {
        throw new AppError('Invalid Google ID token', 401, 'INVALID_GOOGLE_TOKEN');
      }
      email = payload.email;
      fullName = payload.name || email.split('@')[0];
      googleId = payload.sub;
      avatarUrl = payload.picture;
    } else if (env.nodeEnv === 'production') {
      throw new AppError('Google OAuth client ID is not configured', 500, 'OAUTH_NOT_CONFIGURED');
    } else {
      // Development mode when GOOGLE_CLIENT_ID is not yet configured
      if (!email) {
        throw new AppError('Email is required in development Google sign-in mode', 400, 'EMAIL_REQUIRED');
      }
      fullName = fullName || email.split('@')[0];
      googleId = googleId || `dev-google-${email}`;
    }

    let user = await User.findOne({ $or: [{ googleId }, { email: email!.toLowerCase() }] });
    if (!user) {
      user = await User.create({
        email: email!.toLowerCase(),
        fullName: fullName!,
        googleId,
        avatarUrl,
        role: 'customer',
        isMobileVerified: false,
        lastLoginAt: new Date(),
      });
    } else {
      user.googleId = googleId || user.googleId;
      user.avatarUrl = avatarUrl || user.avatarUrl;
      user.lastLoginAt = new Date();
      await user.save();
    }

    const token = signAccessToken({
      sub: user._id.toString(),
      actorType: 'customer',
      role: user.role,
    });

    res.json({
      success: true,
      data: {
        token,
        requiresOnboarding: !user.isMobileVerified || !user.mobileNumber,
        user: {
          id: user._id,
          email: user.email,
          fullName: user.fullName,
          mobileNumber: user.mobileNumber,
          isMobileVerified: user.isMobileVerified,
          avatarUrl: user.avatarUrl,
        },
      },
    });
  })
);

router.post(
  '/customer/send-otp',
  authenticate,
  authLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      fullName: z.string().min(2).max(100),
      mobileNumber: z.string().min(10).max(15),
    });
    const { fullName, mobileNumber } = schema.parse(req.body);

    const user = await User.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');

    const otp = generateOtp();
    user.fullName = fullName;
    user.mobileNumber = mobileNumber;
    user.otpCodeHash = hashOtp(otp);
    user.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    // In production, integrate SMS gateway (Twilio/MSG91). Return masked info; include devOtp only in non-production.
    res.json({
      success: true,
      data: {
        message: 'OTP sent to mobile number',
        ...(env.nodeEnv !== 'production' ? { devOtp: otp } : {}),
      },
    });
  })
);

router.post(
  '/customer/verify-otp',
  authenticate,
  authLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      otp: z.string().length(6),
    });
    const { otp } = schema.parse(req.body);

    const user = await User.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');

    if (!user.otpCodeHash || !user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      throw new AppError('OTP has expired. Please request a new one.', 400, 'OTP_EXPIRED');
    }

    if (hashOtp(otp) !== user.otpCodeHash) {
      throw new AppError('Invalid OTP code', 400, 'INVALID_OTP');
    }

    user.isMobileVerified = true;
    user.otpCodeHash = undefined;
    user.otpExpiresAt = undefined;
    await user.save();

    res.json({
      success: true,
      data: {
        user: {
          id: user._id,
          email: user.email,
          fullName: user.fullName,
          mobileNumber: user.mobileNumber,
          isMobileVerified: user.isMobileVerified,
        },
      },
    });
  })
);

router.post(
  '/customer/mobile-send-otp',
  authLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      fullName: z.string().min(2).max(100),
      mobileNumber: z.string().min(10).max(15),
    });
    const { fullName, mobileNumber } = schema.parse(req.body);
    const cleanPhone = mobileNumber.replace(/\s+/g, '');

    let user = await User.findOne({ mobileNumber: cleanPhone, role: 'customer' });
    if (!user) {
      user = await User.create({
        email: `${cleanPhone.replace(/[^0-9]/g, '')}@mobile.inmyscreen.local`,
        fullName,
        mobileNumber: cleanPhone,
        role: 'customer',
        isMobileVerified: false,
      });
    } else {
      user.fullName = fullName;
    }

    const otp = generateOtp();
    user.otpCodeHash = hashOtp(otp);
    user.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    res.json({
      success: true,
      data: {
        message: 'OTP sent to mobile number',
        ...(env.nodeEnv !== 'production' ? { devOtp: otp } : {}),
      },
    });
  })
);

router.post(
  '/customer/mobile-verify-otp',
  authLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      mobileNumber: z.string().min(10).max(15),
      otp: z.string().length(6),
    });
    const { mobileNumber, otp } = schema.parse(req.body);
    const cleanPhone = mobileNumber.replace(/\s+/g, '');

    const user = await User.findOne({ mobileNumber: cleanPhone, role: 'customer' });
    if (!user) throw new AppError('Customer not found', 404, 'USER_NOT_FOUND');

    if (!user.otpCodeHash || !user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      throw new AppError('OTP has expired. Please request a new one.', 400, 'OTP_EXPIRED');
    }
    if (hashOtp(otp) !== user.otpCodeHash) {
      throw new AppError('Invalid OTP code', 400, 'INVALID_OTP');
    }

    user.isMobileVerified = true;
    user.otpCodeHash = undefined;
    user.otpExpiresAt = undefined;
    user.lastLoginAt = new Date();
    await user.save();

    const token = signAccessToken({
      sub: user._id.toString(),
      actorType: 'customer',
      role: user.role,
    });

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user._id,
          email: user.email,
          fullName: user.fullName,
          mobileNumber: user.mobileNumber,
          isMobileVerified: user.isMobileVerified,
        },
      },
    });
  })
);

router.post(
  '/customer/quick-checkout',
  authLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      fullName: z.string().min(2).max(100),
      mobileNumber: z.string().min(10).max(15),
    });
    const { fullName, mobileNumber } = schema.parse(req.body);
    const cleanPhone = mobileNumber.replace(/\s+/g, '');

    let user = await User.findOne({ mobileNumber: cleanPhone, role: 'customer' });
    if (!user) {
      user = await User.create({
        email: `${cleanPhone.replace(/[^0-9]/g, '')}@mobile.inmyscreen.local`,
        fullName: fullName.trim(),
        mobileNumber: cleanPhone,
        role: 'customer',
        isMobileVerified: true,
        lastLoginAt: new Date(),
      });
    } else {
      user.fullName = fullName.trim();
      user.lastLoginAt = new Date();
      await user.save();
    }

    const token = signAccessToken({
      sub: user._id.toString(),
      actorType: 'customer',
      role: user.role,
    });

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user._id,
          email: user.email,
          fullName: user.fullName,
          mobileNumber: user.mobileNumber,
          isMobileVerified: user.isMobileVerified,
        },
      },
    });
  })
);

router.post(
  '/admin/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(6),
    });
    const { email, password } = schema.parse(req.body);

    const adminUser = await User.findOne({
      email: email.toLowerCase(),
      role: { $in: ['admin', 'super_admin'] },
      isActive: true,
    });
    if (!adminUser || !adminUser.passwordHash) {
      throw new AppError('Invalid admin credentials', 401, 'INVALID_CREDENTIALS');
    }

    const valid = await verifyPassword(password, adminUser.passwordHash);
    if (!valid) {
      throw new AppError('Invalid admin credentials', 401, 'INVALID_CREDENTIALS');
    }

    adminUser.lastLoginAt = new Date();
    await adminUser.save();

    await AuditLog.create({
      actorType: 'admin',
      actorId: adminUser._id,
      action: 'ADMIN_LOGIN',
      entityType: 'User',
      entityId: adminUser._id,
      ipAddress: req.ip,
    });

    const token = signAccessToken({
      sub: adminUser._id.toString(),
      actorType: 'admin',
      role: adminUser.role,
    });

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: adminUser._id,
          email: adminUser.email,
          fullName: adminUser.fullName,
          role: adminUser.role,
        },
      },
    });
  })
);

router.post(
  '/partner/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      email: z.string().min(3),
      password: z.string().min(6),
    });
    const { email, password } = schema.parse(req.body);
    const identifier = email.trim().toLowerCase();

    const partner = await Partner.findOne({
      $or: [{ email: identifier }, { username: identifier }],
    }).populate('assignedTheatres', 'name theatreCode city');
    if (partner) {
      if (partner.status !== 'active') {
        throw new AppError('Partner account is suspended or inactive', 403, 'PARTNER_SUSPENDED');
      }
      const valid = await verifyPassword(password, partner.passwordHash);
      if (!valid) throw new AppError('Invalid partner credentials', 401, 'INVALID_CREDENTIALS');

      partner.lastLoginAt = new Date();
      await partner.save();

      await AuditLog.create({
        actorType: 'partner',
        actorId: partner._id,
        action: 'PARTNER_LOGIN',
        entityType: 'Partner',
        entityId: partner._id,
        ipAddress: req.ip,
      });

      const theatreIds = partner.assignedTheatres.map((t: unknown) =>
        typeof t === 'object' && t !== null && '_id' in t ? String((t as { _id: unknown })._id) : String(t)
      );

      const token = signAccessToken({
        sub: partner._id.toString(),
        actorType: 'partner',
        role: 'partner',
        theatreIds,
        partnerId: partner._id.toString(),
      });

      return res.json({
        success: true,
        data: {
          token,
          actorType: 'partner',
          mustChangePassword: partner.mustChangePassword,
          partner: {
            id: partner._id,
            partnerCode: partner.partnerCode,
            username: partner.username,
            name: partner.name,
            businessName: partner.businessName,
            email: partner.email,
            phone: partner.phone,
            qrGenerationPolicy: partner.qrGenerationPolicy,
            mustChangePassword: partner.mustChangePassword,
            permissions: partner.permissions,
            assignedTheatres: partner.assignedTheatres,
          },
        },
      });
    }

    const staff = await PartnerStaff.findOne({
      $or: [{ email: identifier }, { staffCode: identifier.toUpperCase() }],
      isActive: true,
    });
    if (!staff) throw new AppError('Invalid partner or staff credentials', 401, 'INVALID_CREDENTIALS');

    const validStaff = await verifyPassword(password, staff.passwordHash);
    if (!validStaff) throw new AppError('Invalid partner or staff credentials', 401, 'INVALID_CREDENTIALS');

    const token = signAccessToken({
      sub: staff._id.toString(),
      actorType: 'staff',
      role: staff.staffRole,
      theatreIds: [staff.theatreId.toString()],
      partnerId: staff.partnerId.toString(),
    });

    res.json({
      success: true,
      data: {
        token,
        actorType: 'staff',
        staff: {
          id: staff._id,
          staffCode: staff.staffCode,
          name: staff.name,
          email: staff.email,
          staffRole: staff.staffRole,
          theatreId: staff.theatreId,
          permittedModules: staff.permittedModules,
        },
      },
    });
  })
);

router.post(
  '/partner/change-password',
  authenticate,
  asyncHandler(async (req, res) => {
    if (req.auth!.actorType !== 'partner') {
      throw new AppError('Only partners can change partner password here', 403, 'FORBIDDEN');
    }
    const schema = z.object({
      currentPassword: z.string().min(1).optional(),
      newPassword: z.string().min(6),
    });
    const { currentPassword, newPassword } = schema.parse(req.body);

    const partner = await Partner.findById(req.auth!.sub);
    if (!partner) throw new AppError('Partner not found', 404, 'PARTNER_NOT_FOUND');

    if (!partner.mustChangePassword && currentPassword) {
      const ok = await verifyPassword(currentPassword, partner.passwordHash);
      if (!ok) throw new AppError('Current password is incorrect', 400, 'INVALID_PASSWORD');
    }

    const { hashPassword } = await import('../utils/crypto');
    partner.passwordHash = await hashPassword(newPassword);
    partner.mustChangePassword = false;
    await partner.save();

    await AuditLog.create({
      actorType: 'partner',
      actorId: partner._id,
      action: 'PARTNER_PASSWORD_CHANGED',
      entityType: 'Partner',
      entityId: partner._id,
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Password updated successfully' });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    if (req.auth!.actorType === 'partner') {
      const partner = await Partner.findById(req.auth!.sub)
        .select('-passwordHash')
        .populate('assignedTheatres', 'name theatreCode city codEnabled');
      return res.json({ success: true, data: { actorType: 'partner', user: partner } });
    }
    if (req.auth!.actorType === 'staff') {
      const staff = await PartnerStaff.findById(req.auth!.sub).select('-passwordHash');
      return res.json({ success: true, data: { actorType: 'staff', user: staff } });
    }
    const user = await User.findById(req.auth!.sub).select('-passwordHash -otpCodeHash');
    res.json({ success: true, data: { actorType: req.auth!.actorType, user } });
  })
);

router.post(
  '/fcm-token',
  authenticate,
  asyncHandler(async (req, res) => {
    const schema = z.object({ token: z.string().min(10) });
    const { token } = schema.parse(req.body);
    if (req.auth!.actorType === 'customer') {
      await User.findByIdAndUpdate(req.auth!.sub, { $addToSet: { fcmTokens: token } });
    }
    res.json({ success: true, message: 'FCM token registered' });
  })
);

export default router;
