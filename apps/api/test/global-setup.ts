import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';
import { startLocalPg, type LocalPg } from '../src/scripts/embedded-pg';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pg: LocalPg | null = null;

/**
 * Uses TEST_DATABASE_URL when set (CI runs a Postgres service). Otherwise starts a throwaway
 * embedded PostgreSQL so the tests run on a machine without Docker.
 */
export async function setup(project: TestProject) {
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const dir = path.join(apiDir, '.pgdata-test');
    rmSync(dir, { recursive: true, force: true });
    pg = await startLocalPg({ dir, port: Number(process.env.TEST_PG_PORT ?? 54330), persistent: false });
    await pg.createDatabase('wellmora_test');
    url = pg.url('wellmora_test');
  }
  execSync('npx prisma migrate deploy', { cwd: apiDir, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  project.provide('databaseUrl', url);
}

export async function teardown() {
  await pg?.stop();
}
