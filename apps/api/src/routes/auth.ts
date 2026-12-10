import { Router, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import type { User } from '@prisma/client';
import { LoginBody, RefreshBody, RegisterBody, type AuthUser } from '@wellmora/shared';
import { config } from '../config';
import { conflict, unauthorized } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { consumeRefreshToken, issueRefreshToken, revokeRefreshToken, signAccessToken } from '../lib/tokens';
import { authenticate } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { loginLimiter } from '../middleware/rateLimit';
import { validateBody } from '../middleware/validate';

const COOKIE = 'wm_refresh';
// Compared against when the email is unknown, so both cases take the same time.
let dummyHash: string | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hashSync('no-such-user-password', 10));

type UserWithLinks = User & { clinician: { id: string } | null; patient: { id: string } | null };

const toAuthUser = (u: UserWithLinks): AuthUser => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  clinicianId: u.clinician?.id ?? null,
  patientId: u.patient?.id ?? null,
});

/** Mobile clients cannot rely on cookies, so they ask for the refresh token in the body and keep it in secure storage. */
const wantsBodyToken = (req: Request) => req.header('x-client') === 'mobile';

async function sendSession(req: Request, res: Response, user: UserWithLinks, status = 200) {
  const authUser = toAuthUser(user);
  const accessToken = signAccessToken({
    sub: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    clinicianId: authUser.clinicianId,
    patientId: authUser.patientId,
  });
  const refreshToken = await issueRefreshToken(user.id);
  res.cookie(COOKIE, refreshToken, {
    httpOnly: true,
    secure: config().COOKIE_SECURE,
    sameSite: config().COOKIE_SECURE ? 'none' : 'lax',
    path: '/',
    maxAge: config().REFRESH_TOKEN_DAYS * 86400_000,
  });
  res.status(status).json({
    accessToken,
    expiresIn: config().ACCESS_TOKEN_TTL_SEC,
    user: authUser,
    ...(wantsBodyToken(req) ? { refreshToken } : {}),
  });
}

const withLinks = { clinician: { select: { id: true } }, patient: { select: { id: true } } } as const;

export function authRouter() {
  const r = Router();
  const limiter = loginLimiter();

  r.post('/login', validateBody(LoginBody), limiter, async (req, res) => {
    const { email, password } = req.body as LoginBody;
    const user = await prisma().user.findUnique({ where: { email: email.toLowerCase() }, include: withLinks });
    const ok = await bcrypt.compare(password, user?.passwordHash ?? getDummyHash());
    if (!user || !ok) throw unauthorized('Email or password is not right');
    await writeAudit({ userId: user.id, action: 'login', entity: 'user', entityId: user.id, ip: req.ip });
    await sendSession(req, res, user);
  });

  // Patients can register themselves. Staff accounts are seeded.
  r.post('/register', validateBody(RegisterBody), limiter, async (req, res) => {
    const body = req.body as RegisterBody;
    const email = body.email.toLowerCase();
    if (await prisma().user.findUnique({ where: { email } })) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
    const clinic = await prisma().clinic.findFirstOrThrow();
    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await prisma().$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { clinicId: clinic.id, email, passwordHash, role: 'patient', name: `${body.firstName} ${body.lastName}` },
      });
      let mrn: string;
      do mrn = String(50000 + Math.floor(Math.random() * 49999));
      while (await tx.patient.findUnique({ where: { mrn } }));
      await tx.patient.create({
        data: {
          clinicId: clinic.id,
          userId: u.id,
          mrn,
          firstName: body.firstName,
          lastName: body.lastName,
          dob: new Date(`${body.dob}T00:00:00Z`),
          sex: 'Not stated',
          phone: body.phone ?? null,
          email,
        },
      });
      return tx.user.findUniqueOrThrow({ where: { id: u.id }, include: withLinks });
    });
    await writeAudit({ userId: user.id, action: 'create', entity: 'patient', entityId: user.patient!.id, ip: req.ip });
    await sendSession(req, res, user, 201);
  });

  r.post('/refresh', validateBody(RefreshBody), async (req, res) => {
    const raw: string | undefined = req.body.refreshToken ?? req.cookies?.[COOKIE];
    if (!raw) throw unauthorized('No session');
    const userId = await consumeRefreshToken(raw);
    if (!userId) throw unauthorized('Session expired. Sign in again.');
    const user = await prisma().user.findUnique({ where: { id: userId }, include: withLinks });
    if (!user) throw unauthorized();
    await sendSession(req, res, user);
  });

  r.post('/logout', validateBody(RefreshBody), async (req, res) => {
    const raw: string | undefined = req.body.refreshToken ?? req.cookies?.[COOKIE];
    if (raw) await revokeRefreshToken(raw);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  r.get('/me', authenticate, async (req, res) => {
    const user = await prisma().user.findUnique({ where: { id: req.user!.sub }, include: withLinks });
    if (!user) throw unauthorized();
    res.json({ user: toAuthUser(user) });
  });

  return r;
}
