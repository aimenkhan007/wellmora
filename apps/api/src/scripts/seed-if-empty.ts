/** Vercel build step: seed the fictional demo clinic when the database has no clinic yet. */
import { disconnectPrisma, prisma } from '../lib/prisma';
import { seedDemo } from '../lib/seed';

if ((await prisma().clinic.count()) === 0) {
  const result = await seedDemo(prisma());
  console.log(`[seed] empty database: seeded ${result.appointments} appointments`);
} else {
  console.log('[seed] database already has demo data');
}
await disconnectPrisma();
