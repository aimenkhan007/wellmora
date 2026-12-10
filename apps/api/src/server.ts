import { createServer } from 'node:http';
import { DEMO_LABEL } from '@wellmora/shared';
import { createApp } from './app';
import { config } from './config';
import { createQueue, queueUpcomingReminders } from './jobs/queue';
import { closeKV, kv } from './lib/kv';
import { disconnectPrisma, prisma } from './lib/prisma';
import { seedDemo } from './lib/seed';
import { attachSignalling } from './realtime/signalling';

const c = config();
const queue = createQueue();
const app = createApp({ queue });
const server = createServer(app);
attachSignalling(server);

// First boot on an empty database: seed the demo so the hosted API works out of the box.
if ((await prisma().clinic.count()) === 0) {
  console.log('[seed] empty database, seeding demo data');
  await seedDemo(prisma());
}
await queueUpcomingReminders(queue).catch((e) => console.error('[jobs] could not queue reminders', e.message));

server.listen(c.PORT, () => {
  console.log(`Wellmora API on :${c.PORT} (${DEMO_LABEL}). Cache/queue: ${kv().kind}. Demo mode: ${c.DEMO_MODE}`);
});

const shutdown = async () => {
  server.close();
  await queue.close();
  await closeKV();
  await disconnectPrisma();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
