import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { DEMO_LABEL } from '@wellmora/shared';
import { config } from './config';
import type { JobQueue } from './jobs/queue';
import { errorHandler, notFoundHandler } from './lib/errors';
import { processNoShowSweep, processResetDemo } from './jobs/processors';
import { kv } from './lib/kv';
import { prisma } from './lib/prisma';
import { apiLimiter } from './middleware/rateLimit';
import { buildOpenApi } from './openapi';
import { adminRouter, auditRouter, demoRouter } from './routes/admin';
import { appointmentsRouter, slotsRouter } from './routes/appointments';
import { authRouter } from './routes/auth';
import {
  labsRouter,
  meRouter,
  prescriptionsRouter,
  refillsRouter,
  visitsRouter,
} from './routes/clinical';
import { dashboardRouter } from './routes/dashboard';
import { cliniciansRouter, messagesRouter, publicRouter } from './routes/misc';
import { patientsRouter } from './routes/patients';

export function createApp(deps: { queue: JobQueue }) {
  const app = express();
  const c = config();
  app.set('trust proxy', 1); // behind the host's proxy (Vercel, or Render with the Docker image)
  app.disable('x-powered-by');

  app.use(helmet());
  const origins = c.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(cors({ origin: origins, credentials: true }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use((_req, res, next) => {
    res.setHeader('x-demo', DEMO_LABEL);
    next();
  });

  app.get('/', (_req, res) =>
    res.json({ name: 'Wellmora API', demo: DEMO_LABEL, docs: '/openapi.json', health: '/health' }),
  );
  app.get('/health', async (_req, res) => {
    let db = 'ok';
    try {
      await prisma().$queryRaw`SELECT 1`;
    } catch {
      db = 'down';
    }
    const cache =
      kv().kind === 'redis' ? ((await kv().ping()) ? 'redis ok' : 'redis down') : 'memory';
    res
      .status(db === 'ok' ? 200 : 503)
      .json({
        status: db === 'ok' ? 'ok' : 'degraded',
        db,
        cache,
        uptimeSec: Math.round(process.uptime()),
      });
  });
  const openapi = buildOpenApi();
  app.get('/openapi.json', (_req, res) => res.json(openapi));

  // Daily maintenance for serverless hosts, where the in-process scheduler does not run (Vercel Cron).
  app.get('/cron/daily', async (req, res) => {
    // With CRON_SECRET set, Vercel sends it as a bearer token. Without it, accept Vercel's cron user agent:
    // the only effect is a demo reset, which the public demo admin account can trigger anyway.
    const allowed = c.CRON_SECRET
      ? req.get('authorization') === `Bearer ${c.CRON_SECRET}`
      : (req.get('user-agent') ?? '').startsWith('vercel-cron');
    if (!allowed) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Cron secret required' } });
      return;
    }
    const noShows = await processNoShowSweep();
    if (c.DEMO_NIGHTLY_RESET) await processResetDemo();
    res.json({ ok: true, noShows, demoReset: c.DEMO_NIGHTLY_RESET });
  });

  app.use(apiLimiter());
  app.use('/auth', authRouter());
  app.use('/demo', demoRouter());
  app.use('/public', publicRouter());
  app.use('/clinicians', cliniciansRouter());
  app.use('/appointments', appointmentsRouter(deps.queue));
  app.use('/slots', slotsRouter());
  app.use('/patients', patientsRouter());
  app.use('/visits', visitsRouter());
  app.use('/prescriptions', prescriptionsRouter());
  app.use('/refill-requests', refillsRouter());
  app.use('/labs', labsRouter());
  app.use('/messages', messagesRouter());
  app.use('/me', meRouter());
  app.use('/dashboard', dashboardRouter());
  app.use('/audit-events', auditRouter());
  app.use('/admin', adminRouter(deps.queue));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
