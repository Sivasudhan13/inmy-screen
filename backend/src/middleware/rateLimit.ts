import rateLimit from 'express-rate-limit';

export const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 1500, // Supports 500+ concurrent interval users
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later.' },
  },
});

export const qrValidationLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 600, // Supports 500+ QR scans/min during theatre interval rush
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'QR_RATE_LIMITED',
      message: 'Too many QR scan attempts. Please wait a moment and try again.',
    },
  },
});

export const authLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 600, // Supports 500+ logins/min across shared theatre Wi-Fi/NAT
  keyGenerator: (req) => {
    const id = String(req.body?.mobileNumber || req.body?.email || '').trim().toLowerCase();
    return id ? `${req.ip}:${id}` : String(req.ip);
  },
  standardHeaders: true,
  legacyHeaders: false,
});
