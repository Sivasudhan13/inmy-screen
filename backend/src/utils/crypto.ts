import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export interface JwtPayload {
  sub: string;
  actorType: 'customer' | 'admin' | 'partner' | 'staff';
  role: string;
  theatreIds?: string[];
  partnerId?: string;
}

export function generateSecureQrToken(): string {
  // 32 bytes = 256 bits of cryptographic entropy, URL-safe base64
  return crypto.randomBytes(32).toString('base64url');
}

export function hashQrToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', env.qrTokenHmacSecret)
    .update(rawToken.trim())
    .digest('hex');
}

export function extractTokenFromQrInput(qrInput: string): string {
  const trimmed = qrInput.trim();
  // Support full URL like https://inmyscreen.app/seat/{token} or raw token
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      const parts = parsed.pathname.split('/').filter(Boolean);
      const seatIdx = parts.indexOf('seat');
      if (seatIdx !== -1 && parts[seatIdx + 1]) {
        return parts[seatIdx + 1];
      }
      return parts[parts.length - 1] || '';
    }
  } catch {
    // Fallback to raw string check
  }
  if (trimmed.includes('/seat/')) {
    const seg = trimmed.split('/seat/').pop() || '';
    return seg.split('?')[0].split('#')[0].trim();
  }
  return trimmed;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function generateOtp(): string {
  return crypto.randomInt(100000, 999999).toString();
}

export function hashOtp(otp: string): string {
  return crypto.createHash('sha256').update(otp).digest('hex');
}

export function signAccessToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] });
}

export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, env.jwtSecret) as JwtPayload;
}

export function generateRef(prefix: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${ts}-${rnd}`;
}
