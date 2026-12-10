import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { ACCESS_REASON_HEADER } from '@wellmora/shared';
import { createApp } from '../src/app';
import { memoryQueue } from '../src/jobs/queue';
import { closeKV, kv } from '../src/lib/kv';
import { prisma } from '../src/lib/prisma';
import { DEMO_PASSWORD, seedDemo, type SeedResult } from '../src/lib/seed';
import { attachSignalling } from '../src/realtime/signalling';

export interface Harness {
  app: ReturnType<typeof createApp>;
  queue: ReturnType<typeof memoryQueue>;
  seed: SeedResult;
  server?: Server;
  baseUrl?: string;
  login(email: string): Promise<string>;
  get(path: string, token: string, reason?: string): request.Test;
  post(path: string, token: string, body?: object): request.Test;
  patch(path: string, token: string, body?: object): request.Test;
  close(): Promise<void>;
}

export const EMAIL = {
  admin: 'admin@wellmora.demo',
  frontDesk: 'frontdesk@wellmora.demo',
  siddiqui: 'dr.siddiqui@wellmora.demo',
  raman: 'dr.raman@wellmora.demo',
  maya: 'maya@wellmora.demo',
};

/** Reseeds the database and builds an app with an in-memory queue. `listen` also starts HTTP + WebSocket. */
export async function harness(opts: { listen?: boolean; now?: Date } = {}): Promise<Harness> {
  const seed = await seedDemo(prisma(), opts.now);
  await kv().delPrefix('');
  const queue = memoryQueue();
  const app = createApp({ queue });
  const tokens = new Map<string, string>();
  let server: Server | undefined;
  let baseUrl: string | undefined;
  if (opts.listen) {
    server = createServer(app);
    attachSignalling(server);
    await new Promise<void>((r) => server!.listen(0, r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  return {
    app,
    queue,
    seed,
    server,
    baseUrl,
    async login(email) {
      const cached = tokens.get(email);
      if (cached) return cached;
      const res = await request(app).post('/auth/login').send({ email, password: DEMO_PASSWORD });
      if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
      tokens.set(email, res.body.accessToken);
      return res.body.accessToken;
    },
    get: (path, token, reason) => {
      const r = request(app).get(path).set('authorization', `Bearer ${token}`);
      return reason ? r.set(ACCESS_REASON_HEADER, reason) : r;
    },
    post: (path, token, body = {}) => request(app).post(path).set('authorization', `Bearer ${token}`).send(body),
    patch: (path, token, body = {}) => request(app).patch(path).set('authorization', `Bearer ${token}`).send(body),
    async close() {
      await queue.close();
      if (server) await new Promise<void>((r) => server!.close(() => r()));
    },
  };
}

export async function shutdown() {
  await closeKV();
}

export const auditCount = (where: { entity?: string; entityId?: string; action?: string } = {}) =>
  prisma().auditEvent.count({ where });
