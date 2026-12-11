/**
 * Defaults for the Vercel deployment, applied before anything reads the config. Only DATABASE_URL has to be
 * set in the Vercel project; everything here can be overridden there.
 */
import { createHmac } from 'node:crypto';

const env = process.env;
const defaults: Record<string, string> = {
  NODE_ENV: 'production',
  RUN_JOBS: 'false', // no in-process scheduler on serverless; Vercel Cron calls /cron/daily
  VIDEO_PREVIEW: 'true', // no WebSocket signalling on serverless; calls are simulated on the device
  DEMO_MODE: 'true',
  DEMO_NIGHTLY_RESET: 'true',
  COOKIE_SECURE: 'true',
  // Staff logins arrive through Vercel's proxy and can share egress addresses, so allow more attempts.
  LOGIN_RATE_LIMIT: '100',
  // A booking clears the dashboard cache only in the instance that handled it, so other instances would show
  // a stale Today page. Without a shared Redis, skip the cache.
  DASHBOARD_CACHE_SEC: env.REDIS_URL ? '15' : '0',
  // The staff app calls the API through its own /api proxy; these are the browser-facing front ends.
  CORS_ORIGINS:
    'https://wellmora-site.vercel.app,https://wellmora-app.vercel.app,https://wellmora-staff.vercel.app',
};
for (const [k, v] of Object.entries(defaults)) env[k] ??= v;

// Login secrets: if none are set, derive stable ones from the database URL (itself a secret), so every
// serverless instance signs and checks tokens with the same keys.
const derive = (label: string) =>
  createHmac('sha256', env.DATABASE_URL ?? '')
    .update(`wellmora:${label}`)
    .digest('hex');
env.JWT_ACCESS_SECRET ||= derive('jwt-access');
env.JWT_REFRESH_SECRET ||= derive('jwt-refresh');
