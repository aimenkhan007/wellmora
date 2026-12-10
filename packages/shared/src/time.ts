import { CLINIC_TZ } from './constants';

/** Formatting helpers that always render in the clinic's time zone. */

const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: CLINIC_TZ, ...opts });

const timeFmt = fmt({ hour: 'numeric', minute: '2-digit' });
const dayFmt = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
const shortDayFmt = fmt({ weekday: 'short', month: 'short', day: 'numeric' });
const dateFmt = fmt({ month: 'short', day: 'numeric', year: 'numeric' });
const ymdFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: CLINIC_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const toDate = (d: string | Date) => (typeof d === 'string' ? new Date(d) : d);

/** "4:30 PM" */
export const formatTime = (d: string | Date) => timeFmt.format(toDate(d));
/** "Tuesday, December 8" */
export const formatDayLong = (d: string | Date) => dayFmt.format(toDate(d));
/** "Tue, Dec 8" */
export const formatDayShort = (d: string | Date) => shortDayFmt.format(toDate(d));
/** "Dec 1, 2026" */
export const formatDate = (d: string | Date) => dateFmt.format(toDate(d));
/** "2026-12-08" in the clinic time zone */
export const clinicYmd = (d: string | Date = new Date()) => ymdFmt.format(toDate(d));

/** Minutes past midnight in clinic time, used to place blocks on the schedule grid. */
export function clinicMinutesOfDay(d: string | Date): number {
  const parts = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(toDate(d));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

/** Offset (minutes) of the clinic zone from UTC at a given instant. */
export function clinicOffsetMinutes(at: Date = new Date()): number {
  const parts = fmt({
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Build a UTC Date from a clinic-local date (YYYY-MM-DD) and hour/minute. DST-safe. */
export function clinicDateTime(ymd: string, hour: number, minute = 0): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hour, minute));
  const offset = clinicOffsetMinutes(guess);
  const result = new Date(guess.getTime() - offset * 60000);
  // Re-check across a DST boundary.
  const offset2 = clinicOffsetMinutes(result);
  return offset2 === offset ? result : new Date(guess.getTime() - offset2 * 60000);
}

/** Add whole days to a YYYY-MM-DD string. */
export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday for a YYYY-MM-DD string. */
export function weekdayOfYmd(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Monday of the week containing ymd. */
export function mondayOf(ymd: string): string {
  const wd = weekdayOfYmd(ymd);
  return addDaysYmd(ymd, wd === 0 ? -6 : 1 - wd);
}

export const initialsOf = (name: string) =>
  name
    .replace(/^Dr\.\s*/, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

export function ageFromDob(dob: string | Date, at: Date = new Date()): number {
  const b = toDate(dob);
  let age = at.getUTCFullYear() - b.getUTCFullYear();
  const m = at.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < b.getUTCDate())) age--;
  return age;
}
