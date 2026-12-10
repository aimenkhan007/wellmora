import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@wellmora/shared';
import { forbidden, unauthorized } from '../lib/errors';
import { type AccessClaims, verifyAccessToken } from '../lib/tokens';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AccessClaims;
    }
  }
}

/** Reads the Bearer access token. Every non-public route sits behind this. */
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(unauthorized());
  try {
    req.user = verifyAccessToken(header.slice(7));
    next();
  } catch {
    next(unauthorized('Your session has expired'));
  }
}

/** Role gate, checked on every route: requireRole('admin', 'doctor'). */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden(`This needs one of these roles: ${roles.join(', ')}`));
    next();
  };
}

export const isStaff = (req: Request) => !!req.user && req.user.role !== 'patient';
export const isClinical = (req: Request) => req.user?.role === 'doctor' || req.user?.role === 'admin';

/** Patients may only touch their own record. Staff pass (their role gate already ran). */
export function assertPatientAccess(req: Request, patientId: string) {
  if (!req.user) throw unauthorized();
  if (req.user.role === 'patient' && req.user.patientId !== patientId) {
    throw forbidden('Patients can only see their own record');
  }
}
