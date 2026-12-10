/**
 * `pnpm dev:db` - runs a local PostgreSQL on port 54329 with data in apps/api/.pgdata.
 * Use this when Docker is not available; otherwise `docker compose up db redis`.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalPg } from './embedded-pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../../.pgdata');
const port = Number(process.env.LOCAL_PG_PORT ?? 54329);

const pg = await startLocalPg({ dir, port, persistent: true });
await pg.createDatabase('wellmora');
console.log(`Local PostgreSQL running. DATABASE_URL=${pg.url('wellmora')}`);
console.log('Press Ctrl+C to stop.');

const shutdown = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
setInterval(() => {}, 1 << 30);
