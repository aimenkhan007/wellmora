import { rateLimit, type Store } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { config } from '../config';
import { getRedis } from '../lib/kv';

/** Redis-backed when REDIS_URL is set, so limits hold across restarts and instances. */
function store(prefix: string): Store | undefined {
  const r = getRedis();
  if (!r) return undefined;
  return new RedisStore({
    prefix: `wm:rl:${prefix}:`,
    sendCommand: (command: string, ...args: string[]) => r.call(command, ...args) as any,
  });
}

/** Login: limited per IP + email to slow password guessing. */
export const loginLimiter = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config().LOGIN_RATE_LIMIT,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `${req.ip}|${String(req.body?.email ?? '').toLowerCase()}`,
    store: store('login'),
    handler: (_req, res) =>
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Try again in a few minutes.' } }),
  });

/** General API limit per IP. Generous; it exists to blunt scripted abuse of the public demo. */
export const apiLimiter = () =>
  rateLimit({
    windowMs: 60 * 1000,
    limit: config().NODE_ENV === 'test' ? 100_000 : 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: store('api'),
    handler: (_req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } }),
  });
