/** `pnpm --filter @wellmora/api openapi` - writes docs/openapi.json */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOpenApi } from '../openapi';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../docs/openapi.json');
writeFileSync(out, JSON.stringify(buildOpenApi(), null, 2));
console.log(`Wrote ${out}`);
