import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDaysYmd, clinicYmd, weekdayOfYmd } from '@wellmora/shared';
import { prisma } from '../src/lib/prisma';
import { EMAIL, harness, shutdown, type Harness } from './helpers';

let h: Harness;
let raman: string;
let siddiqui: string;
let futureDay: string;

/** A weekday at least 3 days out, so every slot is safely in the future. */
function futureWeekday() {
  let d = addDaysYmd(clinicYmd(), 3);
  while ([0, 6].includes(weekdayOfYmd(d))) d = addDaysYmd(d, 1);
  return d;
}

async function openSlot(clinicianId: string, token: string, skip = 0) {
  const res = await h.get(`/slots?clinicianId=${clinicianId}&date=${futureDay}`, token);
  expect(res.status).toBe(200);
  expect(res.body.slots.length).toBeGreaterThan(skip);
  return res.body.slots[skip].startsAt as string;
}

beforeAll(async () => {
  h = await harness();
  raman = h.seed.clinicians.raman;
  siddiqui = h.seed.clinicians.siddiqui;
  futureDay = futureWeekday();
});
afterAll(async () => {
  await h.close();
  await shutdown();
});

describe('booking', () => {
  it('front desk books an appointment and reminders are queued at 24 h and 1 h', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const startsAt = await openSlot(raman, token);
    const res = await h.post('/appointments', token, {
      patientId: h.seed.patients['Grace Liu'],
      clinicianId: raman,
      type: 'in_person',
      startsAt,
      reason: 'ECG review',
    });
    expect(res.status).toBe(201);
    expect(res.body.appointment).toMatchObject({ status: 'scheduled', type: 'in_person', reason: 'ECG review' });
    const ids = h.queue.jobs().map((j) => j.id);
    expect(ids).toContain(`reminder-${res.body.appointment.id}-1440`);
    expect(ids).toContain(`reminder-${res.body.appointment.id}-60`);

    // The slot is no longer offered.
    const slots = await h.get(`/slots?clinicianId=${raman}&date=${futureDay}`, token);
    expect(slots.body.slots.map((s: any) => s.startsAt)).not.toContain(startsAt);
  });

  it('rejects a double booking for the same clinician', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const startsAt = await openSlot(siddiqui, token);
    const body = { clinicianId: siddiqui, type: 'video', startsAt, reason: 'Medication review' };
    const first = await h.post('/appointments', token, { ...body, patientId: h.seed.patients['Hassan Qureshi'] });
    expect(first.status).toBe(201);
    const second = await h.post('/appointments', token, { ...body, patientId: h.seed.patients['Luis Prado'] });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('DOUBLE_BOOKED');

    // Partial overlap (starts 15 minutes in) is also rejected.
    const offset = new Date(new Date(startsAt).getTime() + 15 * 60_000).toISOString();
    const partial = await h.post('/appointments', token, { ...body, startsAt: offset, patientId: h.seed.patients['Luis Prado'] });
    expect(partial.status).toBe(409);
  });

  it('two simultaneous bookings for one slot: exactly one wins', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const startsAt = await openSlot(raman, token, 2);
    const mk = (patient: string) =>
      h.post('/appointments', token, { clinicianId: raman, type: 'in_person', startsAt, reason: 'Race test', patientId: h.seed.patients[patient] });
    const results = await Promise.all([mk('Elena Petrova'), mk('James Bennett'), mk('Sam Whitfield')]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409]);
    const count = await prisma().appointment.count({ where: { clinicianId: raman, startsAt: new Date(startsAt), status: 'scheduled' } });
    expect(count).toBe(1);
  });

  it('rejects rescheduling into an occupied slot', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const a = await openSlot(raman, token, 3);
    const b = await openSlot(raman, token, 4);
    const one = await h.post('/appointments', token, { clinicianId: raman, type: 'in_person', startsAt: a, reason: 'A', patientId: h.seed.patients['Nora Calloway'] ?? h.seed.patients['Grace Liu'] });
    const two = await h.post('/appointments', token, { clinicianId: raman, type: 'in_person', startsAt: b, reason: 'B', patientId: h.seed.patients['Daniel Okoye'] });
    expect(one.status).toBe(201);
    expect(two.status).toBe(201);
    const clash = await h.patch(`/appointments/${two.body.appointment.id}`, token, { action: 'reschedule', startsAt: a });
    expect(clash.status).toBe(409);
    const later = await openSlot(raman, token, 6);
    const ok = await h.patch(`/appointments/${two.body.appointment.id}`, token, { action: 'reschedule', startsAt: later });
    expect(ok.status).toBe(200);
    expect(ok.body.appointment.startsAt).toBe(later);
    // Rescheduling notifies the patient: SMS text is logged, not sent.
    const sms = await prisma().notificationLog.findFirst({ where: { appointmentId: two.body.appointment.id, channel: 'sms' } });
    expect(sms?.body).toMatch(/Appointment moved/);
    expect(sms?.status).toBe('logged');
  });

  it('a patient books for themselves only', async () => {
    const token = await h.login(EMAIL.maya);
    const startsAt = await openSlot(siddiqui, token, 3);
    const res = await h.post('/appointments', token, {
      patientId: h.seed.patients['Daniel Okoye'], // ignored: patients always book for themselves
      clinicianId: siddiqui,
      type: 'video',
      startsAt,
      reason: 'Follow-up',
    });
    expect(res.status).toBe(201);
    expect(res.body.appointment.patient.name).toBe('Maya Thompson');
  });

  it('filters by date, clinician and type', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const res = await h.get(`/appointments?date=${futureDay}&clinicianId=${raman}&type=in_person`, token);
    expect(res.status).toBe(200);
    expect(res.body.appointments.length).toBeGreaterThan(0);
    for (const a of res.body.appointments) {
      expect(a.clinician.id).toBe(raman);
      expect(a.type).toBe('in_person');
      expect(clinicYmd(a.startsAt)).toBe(futureDay);
    }
  });
});

describe('status changes and roles', () => {
  it('front desk checks in and cancels; cannot complete', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const startsAt = await openSlot(siddiqui, token, 5);
    const created = await h.post('/appointments', token, { clinicianId: siddiqui, type: 'in_person', startsAt, reason: 'BP', patientId: h.seed.patients['Hassan Qureshi'] });
    const id = created.body.appointment.id;
    const checkIn = await h.patch(`/appointments/${id}`, token, { action: 'check_in' });
    expect(checkIn.status).toBe(200);
    expect(checkIn.body.appointment.status).toBe('checked_in');
    expect(checkIn.body.appointment.checkedInAt).toBeTruthy();
    expect((await h.patch(`/appointments/${id}`, token, { action: 'complete' })).status).toBe(403);
    const doctor = await h.login(EMAIL.siddiqui);
    expect((await h.patch(`/appointments/${id}`, doctor, { action: 'complete' })).body.appointment.status).toBe('completed');
    // Completed appointments cannot be cancelled.
    expect((await h.patch(`/appointments/${id}`, token, { action: 'cancel' })).status).toBe(409);
  });

  it('a patient cannot check themselves in', async () => {
    const token = await h.login(EMAIL.maya);
    const mine = await h.get('/appointments', token);
    const upcoming = mine.body.appointments.find((a: any) => a.status === 'scheduled');
    expect(upcoming).toBeTruthy();
    expect((await h.patch(`/appointments/${upcoming.id}`, token, { action: 'check_in' })).status).toBe(403);
  });

  it('a cancelled slot can be booked again', async () => {
    const token = await h.login(EMAIL.frontDesk);
    const startsAt = await openSlot(raman, token, 0);
    const a = await h.post('/appointments', token, { clinicianId: raman, type: 'video', startsAt, reason: 'x', patientId: h.seed.patients['Grace Liu'] });
    await h.patch(`/appointments/${a.body.appointment.id}`, token, { action: 'cancel' });
    const b = await h.post('/appointments', token, { clinicianId: raman, type: 'video', startsAt, reason: 'y', patientId: h.seed.patients['Sam Whitfield'] });
    expect(b.status).toBe(201);
    expect(h.queue.jobs().some((j) => j.id.startsWith(`reminder-${a.body.appointment.id}`))).toBe(false);
  });
});
