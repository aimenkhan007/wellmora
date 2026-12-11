import { Router } from 'express';
import {
  CLINIC_DAY_END_HOUR,
  addDaysYmd,
  clinicDateTime,
  clinicYmd,
  formatTime,
  type DashboardTodayDTO,
} from '@wellmora/shared';
import { appointmentDTO, apptInclude } from '../lib/dto';
import { config } from '../config';
import { kv } from '../lib/kv';
import { prisma } from '../lib/prisma';
import { ACTIVE_STATUSES, clinicDayBounds } from '../lib/scheduling';
import { authenticate, requireRole } from '../middleware/auth';

const MIN = 60_000;
const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const countWord = (n: number) => words[n] ?? String(n);
const shortDr = (name: string) => `Dr. ${name.split(' ').slice(-1)[0]}`;

export async function buildDashboard(now = new Date()): Promise<DashboardTodayDTO> {
  const db = prisma();
  const ymd = clinicYmd(now);
  const { from, to } = clinicDayBounds(ymd);
  const lastWeek = clinicDayBounds(addDaysYmd(ymd, -7));

  const [appts, lastWeekCount, clinic, clinicianCount, flaggedLabs, refills, clinicians, waitlist] =
    await Promise.all([
      db.appointment.findMany({
        where: { startsAt: { gte: from, lt: to } },
        include: apptInclude,
        orderBy: { startsAt: 'asc' },
      }),
      db.appointment.count({
        where: { startsAt: { gte: lastWeek.from, lt: lastWeek.to }, status: { not: 'cancelled' } },
      }),
      db.clinic.findFirst(),
      db.clinician.count(),
      db.labResult.findMany({
        where: { flag: { in: ['high', 'critical'] }, reviewedAt: null },
        select: { collectedAt: true },
      }),
      db.refillRequest.findMany({
        where: { status: 'requested' },
        include: { prescription: true },
      }),
      db.clinician.findMany(),
      db.waitlistEntry.findMany(),
    ]);

  const active = appts.filter((a) => a.status !== 'cancelled');
  const waiting = active.filter((a) => a.status === 'checked_in');
  const waits = waiting.map((a) => (now.getTime() - (a.checkedInAt ?? now).getTime()) / MIN);
  const video = active.filter((a) => a.type === 'video');
  const startedSoFar = active.filter((a) => a.startsAt <= now).length;
  const noShows = active.filter((a) => a.status === 'no_show').length;

  // Waiting room and next up: people in the building or online first, then the next scheduled.
  const present = active.filter((a) => a.status === 'checked_in' || a.status === 'in_consult');
  const next = active
    .filter((a) => a.status === 'scheduled' && a.endsAt > now)
    .slice(0, Math.max(2, 8 - present.length));
  const queue = [...present, ...next].slice(0, 10).map((a) => {
    let waitLabel = formatTime(a.startsAt);
    if (a.status === 'in_consult')
      waitLabel =
        a.type === 'video' ? 'On video' : a.room ? `In ${a.room.toLowerCase()}` : 'In consult';
    else if (a.status === 'checked_in' && a.type === 'video' && a.patientJoinedAt)
      waitLabel = 'Online now';
    else if (a.status === 'checked_in')
      waitLabel = `${Math.max(0, Math.round((now.getTime() - (a.checkedInAt ?? now).getTime()) / MIN))} min`;
    return { ...appointmentDTO(a), waitLabel };
  });

  const videoVisits = video
    .filter((a) => ['scheduled', 'checked_in', 'in_consult'].includes(a.status))
    .map((a) => {
      const mins = Math.round((a.startsAt.getTime() - now.getTime()) / MIN);
      let label = mins > 0 ? `Starts in ${mins} min` : `Late ${-mins} min`;
      if (mins > 90) label = `Starts in ${Math.round(mins / 60)} h`;
      if (a.status === 'in_consult') label = 'In call';
      else if (a.patientJoinedAt) label = 'In waiting room';
      return { ...appointmentDTO(a), label };
    });

  // Needs attention.
  const attention: DashboardTodayDTO['attention'] = [];
  if (flaggedLabs.length) {
    const earliest = flaggedLabs.reduce(
      (m, l) => (l.collectedAt < m ? l.collectedAt : m),
      flaggedLabs[0]!.collectedAt,
    );
    const since =
      clinicYmd(earliest) === ymd
        ? earliest < clinicDateTime(ymd, 12)
          ? 'this morning'
          : 'this afternoon'
        : 'yesterday or earlier';
    attention.push({
      kind: 'labs',
      tone: 'red',
      title: `${flaggedLabs.length} lab result${flaggedLabs.length === 1 ? '' : 's'} flagged abnormal`,
      detail: `Waiting for clinician review since ${since}.`,
      href: '/labs',
    });
  }
  if (refills.length) {
    const within = refills.filter((x) => x.prescription.refillsRemaining > 0).length;
    attention.push({
      kind: 'refills',
      tone: 'amber',
      title: `${refills.length} prescription refill request${refills.length === 1 ? '' : 's'}`,
      detail:
        within === refills.length
          ? `From the patient app, ${refills.length === 1 ? 'within' : refills.length === 2 ? 'both within' : 'all within'} policy.`
          : `${within} of ${refills.length} within policy.`,
      href: '/pharmacy',
    });
  }
  // First open 30-minute gap later today for a clinician with people on the waitlist.
  const dayEnd = clinicDateTime(ymd, CLINIC_DAY_END_HOUR);
  for (const c of clinicians) {
    const wl = waitlist.filter((w) => w.clinicianId === c.id).length;
    if (!wl) continue;
    const busy = active.filter(
      (a) => a.clinicianId === c.id && (ACTIVE_STATUSES as readonly string[]).includes(a.status),
    );
    const startFrom = Math.ceil((now.getTime() + 15 * MIN) / (30 * MIN)) * 30 * MIN;
    for (
      let t = Math.max(startFrom, clinicDateTime(ymd, 8).getTime());
      t + 30 * MIN <= dayEnd.getTime();
      t += 30 * MIN
    ) {
      // only gaps between booked appointments count (not the empty end of the day)
      const hasLater = busy.some((a) => a.startsAt.getTime() >= t + 30 * MIN);
      if (!hasLater) break;
      if (!busy.some((a) => t < a.endsAt.getTime() && t + 30 * MIN > a.startsAt.getTime())) {
        attention.push({
          kind: 'gap',
          tone: 'teal',
          title: `${shortDr(c.name)} has a gap at ${formatTime(new Date(t))}`,
          detail: `${countWord(wl)} waitlisted patient${wl === 1 ? '' : 's'} can be offered the slot.`,
          href: `/schedule?clinician=${c.id}`,
        });
        break;
      }
    }
    if (attention.some((a) => a.kind === 'gap')) break;
  }

  return {
    date: ymd,
    counts: {
      appointments: active.length,
      appointmentsDeltaVsLastWeek: active.length - lastWeekCount,
      waiting: waiting.length,
      averageWaitMin: waits.length
        ? Math.round(waits.reduce((s, x) => s + x, 0) / waits.length)
        : 0,
      video: video.length,
      videoDone: video.filter((a) => a.status === 'completed').length,
      videoRemaining: video.filter((a) =>
        ['scheduled', 'checked_in', 'in_consult'].includes(a.status),
      ).length,
      noShows,
      noShowPct: startedSoFar ? Math.round((noShows / startedSoFar) * 1000) / 10 : 0,
    },
    queue,
    videoVisits,
    attention,
    clinic: {
      name: clinic?.name ?? 'Harborview Health Group',
      campus: clinic?.campus ?? 'Main campus',
      clinicians: clinicianCount,
    },
    cachedAt: now.toISOString(),
  };
}

export function dashboardRouter() {
  const r = Router();
  // Aggregate counts only, no record contents, so no reason header is needed.
  r.get('/today', authenticate, requireRole('admin', 'doctor', 'front_desk'), async (_req, res) => {
    const cacheSec = config().DASHBOARD_CACHE_SEC;
    const key = `dashboard:today:${clinicYmd()}`;
    const hit = cacheSec > 0 ? await kv().get(key) : null;
    if (hit) {
      res.setHeader('x-cache', 'hit');
      return res.type('json').send(hit);
    }
    const body = JSON.stringify(await buildDashboard());
    if (cacheSec > 0) await kv().set(key, body, cacheSec);
    res.setHeader('x-cache', cacheSec > 0 ? 'miss' : 'off');
    res.type('json').send(body);
  });
  return r;
}
