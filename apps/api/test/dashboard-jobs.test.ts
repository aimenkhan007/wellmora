import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDaysYmd, clinicDateTime, clinicYmd } from '@wellmora/shared';
import { resetConfig } from '../src/config';
import { processNoShowSweep, processReminder } from '../src/jobs/processors';
import { prisma } from '../src/lib/prisma';
import { EMAIL, harness, shutdown, type Harness } from './helpers';

let h: Harness;
// Seed as if it were 3:40 PM in the clinic so the day has a past, a present and a future.
const today = clinicYmd();
const now = clinicDateTime(today, 15, 40);

beforeAll(async () => {
  h = await harness({ now });
});
afterAll(async () => {
  await h.close();
  await shutdown();
});

describe('GET /dashboard/today', () => {
  it('returns the counts, queue, video visits and attention items', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const res = await h.get('/dashboard/today', token);
    expect(res.status).toBe(200);
    const d = res.body;
    expect(d.counts.appointments).toBeGreaterThan(20);
    expect(d.counts.videoDone + d.counts.videoRemaining).toBeLessThanOrEqual(d.counts.video);
    expect(d.videoVisits.length).toBe(d.counts.videoRemaining);
    expect(d.videoVisits.map((v: any) => v.patient.name)).toEqual(
      expect.arrayContaining(['Maya Thompson', 'James Bennett', 'Aisha Khan', 'Luis Prado']),
    );
    expect(d.attention.map((a: any) => a.kind)).toEqual(
      expect.arrayContaining(['labs', 'refills']),
    );
    expect(d.attention.find((a: any) => a.kind === 'labs').title).toBe(
      '5 lab results flagged abnormal',
    );
    expect(d.attention.find((a: any) => a.kind === 'refills').detail).toMatch(/both within policy/);
    expect(d.clinic).toMatchObject({ name: 'Harborview Health Group', clinicians: 4 });
  });

  it('caches for 15 seconds and is invalidated by a check-in', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const a = await h.get('/dashboard/today', token);
    const b = await h.get('/dashboard/today', token);
    expect(b.headers['x-cache']).toBe('hit');
    expect(b.body.cachedAt).toBe(a.body.cachedAt);

    const next = await prisma().appointment.findFirst({
      where: { status: 'scheduled', startsAt: { gt: new Date() } },
      orderBy: { startsAt: 'asc' },
    });
    if (next) {
      await h.patch(`/appointments/${next.id}`, token, { action: 'check_in' });
      const c = await h.get('/dashboard/today', token);
      expect(c.headers['x-cache']).toBe('miss');
    }
  });

  it('skips the cache when DASHBOARD_CACHE_SEC=0 (serverless without a shared Redis)', async () => {
    process.env.DASHBOARD_CACHE_SEC = '0';
    resetConfig();
    try {
      const token = await h.login(EMAIL.frontDesk);
      const a = await h.get('/dashboard/today', token);
      const b = await h.get('/dashboard/today', token);
      expect(a.headers['x-cache']).toBe('off');
      expect(b.headers['x-cache']).toBe('off');
    } finally {
      delete process.env.DASHBOARD_CACHE_SEC;
      resetConfig();
    }
  });

  it('is staff only', async () => {
    expect((await h.get('/dashboard/today', await h.login(EMAIL.maya))).status).toBe(403);
  });
});

describe('jobs', () => {
  it('nightly sweep marks past scheduled appointments as no-show', async () => {
    const past = await prisma().appointment.create({
      data: {
        clinicId: h.seed.clinicId,
        patientId: h.seed.patients['Grace Liu']!,
        clinicianId: h.seed.clinicians.hoffmann,
        type: 'in_person',
        startsAt: clinicDateTime(addDaysYmd(today, -1), 6, 0),
        endsAt: clinicDateTime(addDaysYmd(today, -1), 6, 30),
        reason: 'Missed',
      },
    });
    const n = await processNoShowSweep();
    expect(n).toBeGreaterThanOrEqual(1);
    expect((await prisma().appointment.findUniqueOrThrow({ where: { id: past.id } })).status).toBe(
      'no_show',
    );
  });

  it('a reminder writes the SMS text to the log and skips push without a device token', async () => {
    const appt = await prisma().appointment.findFirstOrThrow({
      where: { status: 'scheduled', startsAt: { gt: new Date() } },
      include: { clinician: true },
    });
    const out = await processReminder({
      appointmentId: appt.id,
      startsAt: appt.startsAt.toISOString(),
      offsetMin: 60,
    });
    expect(out).toBe('sent');
    const logs = await prisma().notificationLog.findMany({ where: { appointmentId: appt.id } });
    const sms = logs.find((l) => l.channel === 'sms');
    expect(sms?.status).toBe('logged');
    expect(sms?.body).toContain(appt.clinician.name);
    expect(logs.find((l) => l.channel === 'push')?.status).toBe('skipped');
  });

  it('a reminder for a moved appointment is dropped as stale', async () => {
    const appt = await prisma().appointment.findFirstOrThrow({
      where: { status: 'scheduled', startsAt: { gt: new Date() } },
    });
    expect(
      await processReminder({
        appointmentId: appt.id,
        startsAt: '2020-01-01T00:00:00.000Z',
        offsetMin: 60,
      }),
    ).toBe('stale');
  });

  it('queue health is visible to admins', async () => {
    const res = await h.get('/admin/queues', await h.login(EMAIL.admin));
    expect(res.status).toBe(200);
    expect(res.body.backend).toBe('memory');
    expect(res.body.queues.map((q: any) => q.name)).toEqual(['reminders', 'rooms', 'maintenance']);
  });
});

describe('admin reset', () => {
  it('reset-demo wipes and reseeds', async () => {
    const admin = await h.login(EMAIL.admin);
    await prisma().visitRequest.create({ data: { email: 'someone@example.com' } });
    const res = await h.post('/admin/reset-demo', admin);
    expect(res.status).toBe(200);
    expect(res.body.appointments).toBeGreaterThan(100);
    expect(await prisma().visitRequest.count()).toBe(0);
    expect(await prisma().patient.count()).toBe(40);
  });
});
