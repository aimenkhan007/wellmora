import { Router } from 'express';
import { AuditQuery, type AuditEventDTO } from '@wellmora/shared';
import { type JobQueue, queueUpcomingReminders } from '../jobs/queue';
import { kv } from '../lib/kv';
import { prisma } from '../lib/prisma';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, seedDemo } from '../lib/seed';
import { liveRooms } from '../realtime/rooms';
import { authenticate, requireRole } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { q, validateQuery } from '../middleware/validate';

export function adminRouter(queue: JobQueue) {
  const r = Router();
  r.use(authenticate, requireRole('admin'));

  r.get('/queues', async (_req, res) => {
    res.json({ ...(await queue.health()), liveVideoRooms: liveRooms.size, cache: kv().kind });
  });

  // One-click demo reset: wipe and reseed, then queue reminders again.
  r.post('/reset-demo', async (req, res) => {
    const result = await seedDemo(prisma());
    await kv().delPrefix('dashboard:');
    await kv().del('public:clinicians');
    const reminders = await queueUpcomingReminders(queue);
    const admin = await prisma().user.findUnique({ where: { email: 'admin@wellmora.demo' } });
    await writeAudit({ userId: admin?.id, action: 'reset', entity: 'demo', entityId: result.clinicId, ip: req.ip });
    res.json({ ok: true, appointments: result.appointments, remindersQueued: reminders, note: 'You were signed out because all sessions were reset.' });
  });

  // SMS and push log (SMS text is written here instead of being sent).
  r.get('/notifications', async (_req, res) => {
    const rows = await prisma().notificationLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    res.json({ notifications: rows });
  });

  return r;
}

export function auditRouter() {
  const r = Router();
  r.get('/', authenticate, requireRole('admin'), validateQuery(AuditQuery), async (_req, res) => {
    const query = q(res, AuditQuery);
    const rows = await prisma().auditEvent.findMany({
      where: {
        ...(query.entity ? { entity: query.entity } : {}),
        ...(query.userId ? { userId: query.userId } : {}),
        ...(query.entityId ? { entityId: query.entityId } : {}),
      },
      include: { user: { select: { id: true, name: true, role: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, query.limit);
    const events: AuditEventDTO[] = page.map((e) => ({
      id: e.id,
      createdAt: e.createdAt.toISOString(),
      action: e.action,
      entity: e.entity,
      entityId: e.entityId,
      reason: e.reason,
      ip: e.ip,
      user: e.user,
    }));
    res.json({ events, nextCursor: rows.length > query.limit ? page[page.length - 1]!.id : null });
  });
  return r;
}

/** Public list of seeded demo accounts for the demo login page. These are fictional and reset nightly. */
export function demoRouter() {
  const r = Router();
  r.get('/accounts', (_req, res) => {
    res.json({ password: DEMO_PASSWORD, accounts: DEMO_ACCOUNTS.map(({ email, name, role, label }) => ({ email, name, role, label })) });
  });
  return r;
}
