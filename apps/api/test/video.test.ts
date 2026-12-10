import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerSignal } from '@wellmora/shared';
import { prisma } from '../src/lib/prisma';
import { EMAIL, harness, shutdown, type Harness } from './helpers';

let h: Harness;
const MIN = 60_000;

/** Minimal signalling client that buffers messages so tests can await a given type. */
function client(url: string) {
  const ws = new WebSocket(url);
  const inbox: ServerSignal[] = [];
  const waiters: Array<{ type: string; resolve: (m: ServerSignal) => void }> = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString()) as ServerSignal;
    const i = waiters.findIndex((w) => w.type === msg.type);
    if (i >= 0) waiters.splice(i, 1)[0]!.resolve(msg);
    else inbox.push(msg);
  });
  return {
    ws,
    open: () => new Promise<void>((resolve, reject) => (ws.once('open', () => resolve()), ws.once('error', reject))),
    send: (m: object) => ws.send(JSON.stringify(m)),
    next<T extends ServerSignal['type']>(type: T, timeout = 5000): Promise<Extract<ServerSignal, { type: T }>> {
      const i = inbox.findIndex((m) => m.type === type);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0] as any);
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`timed out waiting for ${type}; inbox: ${JSON.stringify(inbox)}`)), timeout);
        waiters.push({ type, resolve: (m) => (clearTimeout(t), resolve(m as any)) });
      });
    },
    closed: () => new Promise<number>((r) => (ws.readyState === ws.CLOSED ? r(ws.readyState) : ws.once('close', (code) => r(code)))),
  };
}

async function videoAppointment(startOffsetMin: number) {
  const start = new Date(Date.now() + startOffsetMin * MIN);
  return prisma().appointment.create({
    data: {
      clinicId: h.seed.clinicId,
      patientId: h.seed.patients['Maya Thompson']!,
      clinicianId: h.seed.clinicians.siddiqui,
      type: 'video',
      startsAt: start,
      endsAt: new Date(start.getTime() + 20 * MIN),
      reason: 'Test video visit',
    },
  });
}

beforeAll(async () => {
  h = await harness({ listen: true });
});
afterAll(async () => {
  await h.close();
  await shutdown();
});

describe('video join tokens', () => {
  it('opens 10 minutes before the start, not earlier', async () => {
    const appt = await videoAppointment(120);
    const res = await h.post(`/appointments/${appt.id}/join`, await h.login(EMAIL.maya));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TOO_EARLY');
    await prisma().appointment.delete({ where: { id: appt.id } });
  });

  it('only the patient, the booked clinician or an admin can join', async () => {
    const appt = await videoAppointment(5);
    expect((await h.post(`/appointments/${appt.id}/join`, await h.login(EMAIL.frontDesk))).status).toBe(403);
    expect((await h.post(`/appointments/${appt.id}/join`, await h.login(EMAIL.raman))).status).toBe(403);
    const ok = await h.post(`/appointments/${appt.id}/join`, await h.login(EMAIL.siddiqui));
    expect(ok.status).toBe(200);
    expect(ok.body.iceServers[0].urls[0]).toMatch(/^stun:/);
    await prisma().appointment.update({ where: { id: appt.id }, data: { status: 'cancelled' } });
  });

  it('rejects a socket with a bad token', async () => {
    const c = client(`${h.baseUrl!.replace('http', 'ws')}/ws/signal?token=nope`);
    expect((await c.next('error')).code).toBe('BAD_TOKEN');
    expect(await c.closed()).toBe(4401);
  });
});

describe('two clients complete a video visit', () => {
  it('waiting room, admit, offer/answer/ICE relay, status and duration', async () => {
    const appt = await videoAppointment(5);
    const wsBase = `${h.baseUrl!.replace('http', 'ws')}/ws/signal`;
    const pj = await h.post(`/appointments/${appt.id}/join`, await h.login(EMAIL.maya));
    const cj = await h.post(`/appointments/${appt.id}/join`, await h.login(EMAIL.siddiqui));
    expect(pj.status).toBe(200);
    expect(cj.status).toBe(200);
    expect(pj.body.role).toBe('patient');
    expect(pj.body.peerName).toBe('Dr. Omar Siddiqui');

    // Patient enters the waiting room.
    const patient = client(`${wsBase}?token=${pj.body.token}`);
    await patient.open();
    expect(await patient.next('welcome')).toMatchObject({ role: 'patient', admitted: false, peerPresent: false });
    // Give the server a moment to write the join.
    await new Promise((r) => setTimeout(r, 100));
    let row = await prisma().appointment.findUniqueOrThrow({ where: { id: appt.id } });
    expect(row.status).toBe('checked_in');
    expect(row.patientJoinedAt).toBeTruthy();

    // Relaying before admission is refused.
    patient.send({ type: 'offer', sdp: { type: 'offer', sdp: 'v=0 early' } });
    expect((await patient.next('error')).code).toBe('NOT_ADMITTED');

    // Clinician joins and sees the patient waiting.
    const doctor = client(`${wsBase}?token=${cj.body.token}`);
    await doctor.open();
    expect(await doctor.next('welcome')).toMatchObject({ role: 'clinician', peerPresent: true });
    expect(await doctor.next('waiting')).toMatchObject({ patientWaiting: true, patientName: 'Maya Thompson' });

    // Admit -> both get "ready"; the clinician is the initiator.
    doctor.send({ type: 'admit' });
    await patient.next('admitted');
    expect(await doctor.next('ready')).toEqual({ type: 'ready', initiator: true });
    expect(await patient.next('ready')).toEqual({ type: 'ready', initiator: false });

    // Offer -> answer -> ICE both ways.
    doctor.send({ type: 'offer', sdp: { type: 'offer', sdp: 'v=0 doctor-offer' } });
    expect((await patient.next('offer')).sdp.sdp).toBe('v=0 doctor-offer');
    patient.send({ type: 'answer', sdp: { type: 'answer', sdp: 'v=0 patient-answer' } });
    expect((await doctor.next('answer')).sdp.sdp).toBe('v=0 patient-answer');
    doctor.send({ type: 'ice', candidate: { candidate: 'candidate:1 1 udp 2122260223 10.0.0.1 54400 typ host', sdpMid: '0', sdpMLineIndex: 0 } });
    expect((await patient.next('ice')).candidate.candidate).toContain('typ host');
    patient.send({ type: 'ice', candidate: { candidate: 'candidate:2 1 udp 2122260223 10.0.0.2 54401 typ host', sdpMid: '0', sdpMLineIndex: 0 } });
    expect((await doctor.next('ice')).candidate.candidate).toContain('10.0.0.2');

    // Shared note reaches both sides.
    doctor.send({ type: 'note', text: 'Your A1c came down to 6.4 %.' });
    expect(await patient.next('note')).toMatchObject({ text: 'Your A1c came down to 6.4 %.', from: 'Dr. Omar Siddiqui' });

    row = await prisma().appointment.findUniqueOrThrow({ where: { id: appt.id } });
    expect(row.status).toBe('in_consult');
    expect(row.callStartedAt).toBeTruthy();

    // A patient cannot end the visit; the clinician can.
    patient.send({ type: 'end' });
    expect((await patient.next('error')).code).toBe('FORBIDDEN');
    await new Promise((r) => setTimeout(r, 1100));
    doctor.send({ type: 'end' });
    const ended = await patient.next('ended');
    expect(ended.durationSec).toBeGreaterThanOrEqual(1);
    await Promise.all([patient.closed(), doctor.closed()]);

    row = await prisma().appointment.findUniqueOrThrow({ where: { id: appt.id } });
    expect(row.status).toBe('completed');
    expect(row.callEndedAt).toBeTruthy();
    expect(row.callDurationSec).toBeGreaterThanOrEqual(1);
  });

  it('a patient who leaves the waiting room before admission goes back to scheduled', async () => {
    const appt = await videoAppointment(6);
    const pj = await h.post(`/appointments/${appt.id}/join`, await h.login(EMAIL.maya));
    const patient = client(`${h.baseUrl!.replace('http', 'ws')}/ws/signal?token=${pj.body.token}`);
    await patient.open();
    await patient.next('welcome');
    patient.send({ type: 'leave' });
    await patient.closed();
    await new Promise((r) => setTimeout(r, 150));
    const row = await prisma().appointment.findUniqueOrThrow({ where: { id: appt.id } });
    expect(row.status).toBe('scheduled');
  });
});
