/**
 * Tiny client helpers for the islands. Deliberately does not import @wellmora/shared, so the
 * browser bundle stays small (the shared package also carries Zod schemas).
 */
import type { SiteClinician } from '../data/site';

const TZ = 'America/New_York';
const time = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** "Today 4:30 PM" or "Thu 10:30 AM", in the clinic's time zone. */
export function openingLabel(iso: string | null | undefined) {
  if (!iso) return 'None in the next 2 weeks';
  const d = new Date(iso);
  const isToday = ymd.format(d) === ymd.format(new Date());
  return `${isToday ? 'Today' : day.format(d)} ${time.format(d)}`;
}

export function isToday(iso: string) {
  return ymd.format(new Date(iso)) === ymd.format(new Date());
}
export const formatClock = (iso: string) => time.format(new Date(iso));

let cache: Promise<SiteClinician[] | null> | null = null;
/** Live clinicians with next openings from the demo API. Null if the API is asleep or unreachable. */
export function fetchClinicians(apiUrl: string): Promise<SiteClinician[] | null> {
  cache ??= fetch(`${apiUrl}/public/clinicians`, { signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((b) => (b?.clinicians as SiteClinician[]) ?? null)
    .catch(() => null);
  return cache;
}
