import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Role } from '@wellmora/shared';
import { config } from '../config';
import { prisma } from './prisma';

export interface AccessClaims {
  sub: string;
  role: Role;
  name: string;
  email: string;
  clinicianId: string | null;
  patientId: string | null;
}

export function signAccessToken(claims: AccessClaims): string {
  return jwt.sign(claims, config().JWT_ACCESS_SECRET, {
    expiresIn: config().ACCESS_TOKEN_TTL_SEC,
    issuer: 'wellmora-api',
    audience: 'wellmora',
  });
}

export function verifyAccessToken(token: string): AccessClaims {
  return jwt.verify(token, config().JWT_ACCESS_SECRET, {
    issuer: 'wellmora-api',
    audience: 'wellmora',
  }) as AccessClaims;
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Refresh tokens are random strings; only their hash is stored. Rotated on every use. */
export async function issueRefreshToken(userId: string): Promise<string> {
  const raw = randomBytes(48).toString('base64url');
  const days = config().REFRESH_TOKEN_DAYS;
  await prisma().refreshToken.create({
    data: { userId, tokenHash: sha256(`${config().JWT_REFRESH_SECRET}:${raw}`), expiresAt: new Date(Date.now() + days * 86400_000) },
  });
  return raw;
}

export async function consumeRefreshToken(raw: string): Promise<string | null> {
  const tokenHash = sha256(`${config().JWT_REFRESH_SECRET}:${raw}`);
  const row = await prisma().refreshToken.findUnique({ where: { tokenHash } });
  if (!row || row.revokedAt || row.expiresAt < new Date()) {
    // Reuse of a revoked token suggests theft: revoke every session for that user.
    if (row?.revokedAt) await prisma().refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return null;
  }
  await prisma().refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  return row.userId;
}

export async function revokeRefreshToken(raw: string) {
  const tokenHash = sha256(`${config().JWT_REFRESH_SECRET}:${raw}`);
  await prisma().refreshToken.updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date() } });
}
