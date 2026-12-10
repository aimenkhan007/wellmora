import { Queue, Worker, type JobsOptions } from 'bullmq';
import { Cron } from 'croner';
import { CLINIC_TZ, REMINDER_OFFSETS_MIN } from '@wellmora/shared';
import { config } from '../config';
import { getRedis } from '../lib/kv';
import { prisma } from '../lib/prisma';
import {
  type ReminderJob,
  processNoShowSweep,
  processReminder,
  processResetDemo,
  processRoomExpiry,
} from './processors';

export interface QueueHealth {
  backend: 'bullmq' | 'memory';
  queues: Array<{ name: string; waiting: number; delayed: number; active: number; completed: number; failed: number }>;
  repeatable: Array<{ name: string; pattern: string; next: string | null }>;
}

export interface JobQueue {
  scheduleReminders(appt: { id: string; startsAt: Date }): Promise<number>;
  cancelReminders(appointmentId: string): Promise<void>;
  scheduleRoomExpiry(appointmentId: string, at: Date): Promise<void>;
  health(): Promise<QueueHealth>;
  close(): Promise<void>;
}

const NO_SHOW_CRON = '0 2 * * *'; // 2:00 AM clinic time
const RESET_CRON = '0 4 * * *'; // 4:00 AM clinic time, only when DEMO_NIGHTLY_RESET=true

const reminderTimes = (startsAt: Date, now = Date.now()) =>
  REMINDER_OFFSETS_MIN.map((offsetMin) => ({ offsetMin, at: startsAt.getTime() - offsetMin * 60_000 })).filter(
    (r) => r.at > now - 60_000,
  );

// ---------------------------------------------------------------- BullMQ
function bullQueue(): JobQueue {
  const connection = getRedis()!;
  const reminders = new Queue('reminders', { connection });
  const maintenance = new Queue('maintenance', { connection });
  const rooms = new Queue('rooms', { connection });
  const opts: JobsOptions = { removeOnComplete: 500, removeOnFail: 500, attempts: 3, backoff: { type: 'exponential', delay: 5000 } };
  const workers: Worker[] = [];

  if (config().RUN_JOBS) {
    workers.push(
      new Worker<ReminderJob>('reminders', async (job) => processReminder(job.data), { connection }),
      new Worker('rooms', async (job) => processRoomExpiry(job.data.appointmentId), { connection }),
      new Worker(
        'maintenance',
        async (job) => {
          if (job.name === 'no-show-sweep') return processNoShowSweep();
          if (job.name === 'reset-demo') return processResetDemo();
        },
        { connection },
      ),
    );
    for (const w of workers) w.on('failed', (job, err) => console.error(`[jobs] ${job?.name} failed:`, err.message));
    void maintenance.upsertJobScheduler('no-show-sweep', { pattern: NO_SHOW_CRON, tz: CLINIC_TZ }, { name: 'no-show-sweep' });
    if (config().DEMO_NIGHTLY_RESET) {
      void maintenance.upsertJobScheduler('reset-demo', { pattern: RESET_CRON, tz: CLINIC_TZ }, { name: 'reset-demo' });
    } else {
      void maintenance.removeJobScheduler('reset-demo').catch(() => undefined);
    }
  }

  const counts = async (q: Queue) => {
    const c = await q.getJobCounts('waiting', 'delayed', 'active', 'completed', 'failed');
    return { name: q.name, waiting: c.waiting ?? 0, delayed: c.delayed ?? 0, active: c.active ?? 0, completed: c.completed ?? 0, failed: c.failed ?? 0 };
  };

  return {
    async scheduleReminders(appt) {
      const times = reminderTimes(appt.startsAt);
      for (const r of times) {
        const jobId = `reminder-${appt.id}-${r.offsetMin}`;
        await reminders.remove(jobId).catch(() => undefined);
        await reminders.add(
          'reminder',
          { appointmentId: appt.id, startsAt: appt.startsAt.toISOString(), offsetMin: r.offsetMin },
          { ...opts, jobId, delay: Math.max(0, r.at - Date.now()) },
        );
      }
      return times.length;
    },
    async cancelReminders(appointmentId) {
      for (const offset of REMINDER_OFFSETS_MIN) await reminders.remove(`reminder-${appointmentId}-${offset}`).catch(() => undefined);
    },
    async scheduleRoomExpiry(appointmentId, at) {
      const jobId = `room-${appointmentId}`;
      await rooms.remove(jobId).catch(() => undefined);
      await rooms.add('expire-room', { appointmentId }, { ...opts, jobId, delay: Math.max(0, at.getTime() - Date.now()) });
    },
    async health() {
      const schedulers = await maintenance.getJobSchedulers();
      return {
        backend: 'bullmq',
        queues: await Promise.all([reminders, rooms, maintenance].map(counts)),
        repeatable: schedulers.map((s) => ({ name: s.name, pattern: s.pattern ?? '', next: s.next ? new Date(s.next).toISOString() : null })),
      };
    },
    async close() {
      await Promise.all(workers.map((w) => w.close()));
      await Promise.all([reminders.close(), maintenance.close(), rooms.close()]);
    },
  };
}

// ---------------------------------------------------------------- in-memory (dev and tests)
interface MemJob {
  id: string;
  queue: string;
  runAt: number;
  run: () => Promise<unknown>;
}

export function memoryQueue(opts: { autoRun?: boolean } = {}): JobQueue & { runDue(now?: number): Promise<number>; jobs(): MemJob[] } {
  const jobs = new Map<string, MemJob>();
  const stats: Record<string, { completed: number; failed: number }> = {};
  const crons: Cron[] = [];
  const bump = (q: string, k: 'completed' | 'failed') => {
    stats[q] ??= { completed: 0, failed: 0 };
    stats[q][k]++;
  };

  async function runDue(now = Date.now()) {
    const due = [...jobs.values()].filter((j) => j.runAt <= now);
    for (const j of due) {
      jobs.delete(j.id);
      try {
        await j.run();
        bump(j.queue, 'completed');
      } catch (e) {
        bump(j.queue, 'failed');
        console.error(`[jobs] ${j.id} failed:`, (e as Error).message);
      }
    }
    return due.length;
  }

  let timer: NodeJS.Timeout | null = null;
  if (opts.autoRun && config().RUN_JOBS) {
    timer = setInterval(() => void runDue(), 15_000);
    timer.unref();
    crons.push(new Cron(NO_SHOW_CRON, { timezone: CLINIC_TZ }, () => void processNoShowSweep()));
    if (config().DEMO_NIGHTLY_RESET) crons.push(new Cron(RESET_CRON, { timezone: CLINIC_TZ }, () => void processResetDemo()));
  }

  return {
    runDue,
    jobs: () => [...jobs.values()],
    async scheduleReminders(appt) {
      const times = reminderTimes(appt.startsAt);
      for (const r of times) {
        const id = `reminder-${appt.id}-${r.offsetMin}`;
        const data: ReminderJob = { appointmentId: appt.id, startsAt: appt.startsAt.toISOString(), offsetMin: r.offsetMin };
        jobs.set(id, { id, queue: 'reminders', runAt: r.at, run: () => processReminder(data) });
      }
      return times.length;
    },
    async cancelReminders(appointmentId) {
      for (const offset of REMINDER_OFFSETS_MIN) jobs.delete(`reminder-${appointmentId}-${offset}`);
    },
    async scheduleRoomExpiry(appointmentId, at) {
      const id = `room-${appointmentId}`;
      jobs.set(id, { id, queue: 'rooms', runAt: at.getTime(), run: () => processRoomExpiry(appointmentId) });
    },
    async health() {
      const names = ['reminders', 'rooms', 'maintenance'];
      return {
        backend: 'memory',
        queues: names.map((name) => ({
          name,
          waiting: 0,
          delayed: [...jobs.values()].filter((j) => j.queue === name).length,
          active: 0,
          completed: stats[name]?.completed ?? 0,
          failed: stats[name]?.failed ?? 0,
        })),
        repeatable: [
          { name: 'no-show-sweep', pattern: NO_SHOW_CRON, next: crons[0]?.nextRun()?.toISOString() ?? null },
          ...(config().DEMO_NIGHTLY_RESET ? [{ name: 'reset-demo', pattern: RESET_CRON, next: crons[1]?.nextRun()?.toISOString() ?? null }] : []),
        ],
      };
    },
    async close() {
      if (timer) clearInterval(timer);
      crons.forEach((c) => c.stop());
      jobs.clear();
    },
  };
}

export function createQueue(): JobQueue {
  return getRedis() ? bullQueue() : memoryQueue({ autoRun: true });
}

/** After a seed or reset: queue reminders for the next 48 hours of scheduled visits. */
export async function queueUpcomingReminders(queue: JobQueue, hours = 48) {
  const now = new Date();
  const upcoming = await prisma().appointment.findMany({
    where: { status: 'scheduled', startsAt: { gt: now, lt: new Date(now.getTime() + hours * 3600_000) } },
    select: { id: true, startsAt: true },
  });
  let n = 0;
  for (const a of upcoming) n += await queue.scheduleReminders(a);
  return n;
}
