import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, JwtPayload } from '../utils/crypto';
import { AppError } from '../utils/errors';
import { Partner, IPartnerPermissions } from '../models';

declare global {
  namespace Express {
    interface Request {
      auth?: JwtPayload;
    }
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError('Authentication token required', 401, 'UNAUTHORIZED');
  }
  const token = header.slice(7).trim();
  try {
    req.auth = verifyAccessToken(token);
    next();
  } catch {
    throw new AppError('Invalid or expired authentication token', 401, 'INVALID_TOKEN');
  }
}

export function optionalAuthenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    try {
      req.auth = verifyAccessToken(token);
    } catch {
      // Ignore invalid optional token
    }
  }
  next();
}

export function requireActor(...allowedActors: JwtPayload['actorType'][]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }
    if (!allowedActors.includes(req.auth.actorType)) {
      throw new AppError('Forbidden: insufficient privileges', 403, 'FORBIDDEN');
    }
    next();
  };
}

export function requirePartnerPermission(permissionKey: keyof IPartnerPermissions) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      }
      if (req.auth.actorType === 'admin') {
        return next();
      }
      if (req.auth.actorType !== 'partner' && req.auth.actorType !== 'staff') {
        return next(new AppError('Forbidden', 403, 'FORBIDDEN'));
      }
      const partnerId = req.auth.actorType === 'partner' ? req.auth.sub : req.auth.partnerId;
      if (!partnerId) {
        return next(new AppError('Partner context missing', 403, 'FORBIDDEN'));
      }
      const partner = await Partner.findById(partnerId);
      if (!partner || partner.status !== 'active') {
        return next(new AppError('Partner account is inactive or suspended', 403, 'PARTNER_SUSPENDED'));
      }
      if (partner.permissions[permissionKey] === false) {
        return next(new AppError(`Missing partner permission: ${permissionKey}`, 403, 'PERMISSION_DENIED'));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function assertTheatreAccess(auth: JwtPayload, theatreId: string): void {
  if (auth.actorType === 'admin') return;
  if (!auth.theatreIds || !auth.theatreIds.includes(theatreId.toString())) {
    throw new AppError('Cross-theatre access denied', 403, 'CROSS_THEATRE_FORBIDDEN');
  }
}
