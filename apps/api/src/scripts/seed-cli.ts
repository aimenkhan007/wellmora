import { disconnectPrisma, prisma } from '../lib/prisma';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, seedDemo } from '../lib/seed';

const result = await seedDemo(prisma());
console.log(`Seeded ${Object.keys(result.patients).length} fictional patients, 4 clinicians, ${result.appointments} appointments.`);
console.log(`Demo logins (password "${DEMO_PASSWORD}"):`);
for (const a of DEMO_ACCOUNTS) console.log(`  ${a.label.padEnd(11)} ${a.email}`);
await disconnectPrisma();
