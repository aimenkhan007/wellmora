import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Optional. Without it the API uses an in-memory queue and cache (single instance, dev only). */
  REDIS_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().default(15 * 60),
  REFRESH_TOKEN_DAYS: z.coerce.number().default(7),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3001,http://localhost:8081,http://localhost:4321'),
  COOKIE_SECURE: bool,
  LOGIN_RATE_LIMIT: z.coerce.number().default(20),
  /** Seconds the Today dashboard is cached. 0 turns it off (serverless: each instance has its own memory cache). */
  DASHBOARD_CACHE_SEC: z.coerce.number().int().min(0).default(15),
  /** Demo mode relaxes the video join window to the whole clinic day so the demo works at any hour. */
  DEMO_MODE: bool,
  DEMO_NIGHTLY_RESET: bool,
  RUN_JOBS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  STUN_URLS: z.string().default('stun:stun.l.google.com:19302'),
  TURN_URL: z.string().optional(),
  TURN_USERNAME: z.string().optional(),
  TURN_CREDENTIAL: z.string().optional(),
  PUBLIC_WS_URL: z.string().optional(),
  /** Serverless hosts (Vercel) cannot keep WebSockets open: video joins return a simulated, on-device call. */
  VIDEO_PREVIEW: bool,
  /** Vercel Cron sends "Authorization: Bearer <CRON_SECRET>" to /cron/daily. */
  CRON_SECRET: z.string().optional(),
  EXPO_ACCESS_TOKEN: z.string().optional(),
});

export type Config = z.infer<typeof Env>;

let cached: Config | null = null;

export function config(): Config {
  if (!cached) {
    const parsed = Env.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Invalid environment:\n${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}

/** Test helper: re-read process.env on next access. */
export function resetConfig() {
  cached = null;
}

export function iceServers() {
  const c = config();
  const servers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    {
      urls: c.STUN_URLS.split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
  ];
  // A TURN relay is needed for reliable production calls behind strict NATs. Configure by env.
  if (c.TURN_URL) {
    servers.push({ urls: c.TURN_URL, username: c.TURN_USERNAME, credential: c.TURN_CREDENTIAL });
  }
  return servers;
}
