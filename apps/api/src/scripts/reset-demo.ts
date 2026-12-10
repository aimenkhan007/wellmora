/** `pnpm reset-demo` - wipes every table and reseeds the fictional demo clinic. */
import { disconnectPrisma, prisma } from '../lib/prisma';
import { closeKV, kv } from '../lib/kv';
import { seedDemo } from '../lib/seed';

const result = await seedDemo(prisma());
await kv().delPrefix('dashboard:');
console.log(`Demo reset: ${result.appointments} appointments seeded.`);
await closeKV();
await disconnectPrisma();
