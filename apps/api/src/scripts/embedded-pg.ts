/**
 * Local PostgreSQL without Docker, for machines that do not have it installed.
 * Uses the `embedded-postgres` npm package (real Postgres binaries). Dev and test only.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';

export interface LocalPg {
  url: (db: string) => string;
  createDatabase: (db: string) => Promise<void>;
  stop: () => Promise<void>;
}

export async function startLocalPg(opts: { dir: string; port: number; persistent: boolean }): Promise<LocalPg> {
  const user = 'wellmora';
  const password = 'wellmora';
  const pg = new EmbeddedPostgres({
    databaseDir: opts.dir,
    user,
    password,
    port: opts.port,
    persistent: opts.persistent,
    onLog: () => {},
  });
  if (!existsSync(opts.dir)) await pg.initialise();
  await pg.start();
  return {
    url: (db) => `postgresql://${user}:${password}@localhost:${opts.port}/${db}`,
    createDatabase: (db) => pg.createDatabase(db).catch(() => undefined), // ignore "already exists"
    stop: () => pg.stop(),
  };
}
