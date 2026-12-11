// Bundles src/vercel.ts (plus the TypeScript workspace package @wellmora/shared) into dist/vercel.mjs.
// npm dependencies stay external; Vercel traces them from node_modules.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

const pkg = JSON.parse(readFileSync(here('../package.json'), 'utf8'));
const external = Object.keys(pkg.dependencies).filter((d) => !d.startsWith('@wellmora/'));

await build({
  entryPoints: [here('../src/vercel.ts')],
  outfile: here('../dist/vercel.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: [...external, '@prisma/client', '.prisma/client'],
  sourcemap: true,
  logLevel: 'info',
});
