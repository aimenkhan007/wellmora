import type { Prisma } from '@prisma/client';
import {
  CLINIC_DAY_END_HOUR,
  CLINIC_DAY_START_HOUR,
  SLOT_MINUTES,
  type SlotDTO,
  addDaysYmd,
  clinicDateTime,
  clinicYmd,
  weekdayOfYmd,
} from '@wellmora/shared';
import { conflict } from './errors';
import { prisma } from './prisma';

/** Statuses that hold a clinician's time. Cancelled and no-show slots are free again. */
export const ACTIVE_STATUSES = ['scheduled', 'checked_in', 'in_consult', 'completed'] as const;

/**
 * Throws 409 if the clinician (or patient) already has an overlapping appointment.
 * Must run inside the booking transaction, after the clinician row lock.
 */
export async function assertNoOverlap(
  tx: Prisma.TransactionClient,
  o: { clinicianId: string; patientId: string; startsAt: Date; endsAt: Date; excludeId?: string },
) {
  const overlap = {
    status: { in: [...ACTIVE_STATUSES] },
    startsAt: { lt: o.endsAt },
    endsAt: { gt: o.startsAt },
    ...(o.excludeId ? { id: { not: o.excludeId } } : {}),
  };
  const clash = await tx.appointment.findFirst({ where: { clinicianId: o.clinicianId, ...overlap } });
  if (clash) throw conflict('DOUBLE_BOOKED', 'That clinician already has an appointment at this time');
  const patientClash = await tx.appointment.findFirst({ where: { patientId: o.patientId, ...overlap } });
  if (patientClash) throw conflict('PATIENT_BUSY', 'This patient already has an appointment at this time');
}

/**
 * Runs `fn` in a transaction that holds a row lock on the clinician, so two bookings
 * for the same clinician are serialised and the overlap check cannot race.
 */
export async function withClinicianLock<T>(clinicianId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma().$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Clinician" WHERE id = ${clinicianId} FOR UPDATE`;
      if (!locked.length) throw conflict('UNKNOWN_CLINICIAN', 'Clinician not found');
      return fn(tx);
    },
    { timeout: 10_000 },
  );
}

/** Open slots for a clinician on a clinic-local date. */
export async function openSlots(clinicianId: string, ymd: string, durationMin = SLOT_MINUTES, now = new Date()): Promise<SlotDTO[]> {
  if ([0, 6].includes(weekdayOfYmd(ymd))) return [];
  const dayStart = clinicDateTime(ymd, CLINIC_DAY_START_HOUR);
  const dayEnd = clinicDateTime(ymd, CLINIC_DAY_END_HOUR);
  const taken = await prisma().appointment.findMany({
    where: { clinicianId, status: { in: [...ACTIVE_STATUSES] }, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } },
    select: { startsAt: true, endsAt: true },
  });
  const earliest = now.getTime() + 15 * 60_000; // no booking less than 15 minutes ahead
  const slots: SlotDTO[] = [];
  for (let t = dayStart.getTime(); t + durationMin * 60_000 <= dayEnd.getTime(); t += SLOT_MINUTES * 60_000) {
    const s = t;
    const e = t + durationMin * 60_000;
    if (s < earliest) continue;
    if (taken.some((a) => s < a.endsAt.getTime() && e > a.startsAt.getTime())) continue;
    slots.push({ startsAt: new Date(s).toISOString(), endsAt: new Date(e).toISOString() });
  }
  return slots;
}

/** First open slot in the next `days` days, or null. */
export async function nextOpening(clinicianId: string, days = 14, now = new Date()): Promise<string | null> {
  const today = clinicYmd(now);
  for (let i = 0; i < days; i++) {
    const slots = await openSlots(clinicianId, addDaysYmd(today, i), SLOT_MINUTES, now);
    if (slots.length) return slots[0]!.startsAt;
  }
  return null;
}

/** UTC bounds of a clinic-local day. */
export function clinicDayBounds(ymd: string) {
  return { from: clinicDateTime(ymd, 0), to: clinicDateTime(addDaysYmd(ymd, 1), 0) };
}
