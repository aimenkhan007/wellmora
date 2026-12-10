import { Expo } from 'expo-server-sdk';
import { formatDayShort, formatTime } from '@wellmora/shared';
import { config } from '../config';
import { kv } from '../lib/kv';
import { prisma } from '../lib/prisma';
import { seedDemo } from '../lib/seed';
import { closeRoom } from '../realtime/rooms';

export interface ReminderJob {
  appointmentId: string;
  /** ISO start time when the job was queued; if the appointment moved, the job is stale. */
  startsAt: string;
  offsetMin: number;
}

let expo: Expo | null = null;
const expoClient = () => (expo ??= new Expo({ accessToken: config().EXPO_ACCESS_TOKEN }));

/**
 * Sends one message to a patient: a push through Expo (if the app registered a token)
 * and an SMS that is written to NotificationLog instead of a real SMS provider.
 */
export async function notifyPatient(o: { patientId: string; appointmentId?: string; title: string; body: string }) {
  const db = prisma();
  const patient = await db.patient.findUnique({ where: { id: o.patientId } });
  if (!patient) return;

  // SMS: logged, never sent. This demo has no SMS provider on purpose.
  await db.notificationLog.create({
    data: {
      appointmentId: o.appointmentId,
      patientId: patient.id,
      channel: 'sms',
      to: patient.phone ?? 'no phone on file',
      body: `${o.title}: ${o.body}`,
      status: 'logged',
      detail: 'Demo: SMS text written to the log, not sent.',
    },
  });

  const token = patient.pushToken;
  if (!token || !Expo.isExpoPushToken(token)) {
    await db.notificationLog.create({
      data: { appointmentId: o.appointmentId, patientId: patient.id, channel: 'push', to: 'no device', body: o.body, status: 'skipped', detail: 'No Expo push token registered' },
    });
    return;
  }
  try {
    const [ticket] = await expoClient().sendPushNotificationsAsync([
      { to: token, sound: 'default', title: o.title, body: o.body, data: { appointmentId: o.appointmentId } },
    ]);
    await db.notificationLog.create({
      data: {
        appointmentId: o.appointmentId,
        patientId: patient.id,
        channel: 'push',
        to: token,
        body: o.body,
        status: ticket?.status === 'ok' ? 'sent' : 'failed',
        detail: ticket?.status === 'error' ? ticket.message : null,
      },
    });
  } catch (e) {
    await db.notificationLog.create({
      data: { appointmentId: o.appointmentId, patientId: patient.id, channel: 'push', to: token, body: o.body, status: 'failed', detail: (e as Error).message },
    });
  }
}

export async function processReminder(job: ReminderJob): Promise<'sent' | 'stale'> {
  const appt = await prisma().appointment.findUnique({ where: { id: job.appointmentId }, include: { clinician: true } });
  if (!appt || appt.status !== 'scheduled' || appt.startsAt.toISOString() !== job.startsAt) return 'stale';
  const when = job.offsetMin >= 24 * 60 ? `tomorrow, ${formatDayShort(appt.startsAt)}` : 'in 1 hour';
  const kind = appt.type === 'video' ? 'Video visit' : 'Visit';
  await notifyPatient({
    patientId: appt.patientId,
    appointmentId: appt.id,
    title: `${kind} reminder`,
    body: `${kind} with ${appt.clinician.name} ${when} at ${formatTime(appt.startsAt)}.${appt.type === 'video' ? ' Join the waiting room from the app.' : ''}`,
  });
  return 'sent';
}

/** Nightly: anything still "scheduled" after it ended becomes a no-show. */
export async function processNoShowSweep(now = new Date()) {
  const res = await prisma().appointment.updateMany({
    where: { status: 'scheduled', endsAt: { lt: now } },
    data: { status: 'no_show' },
  });
  await kv().delPrefix('dashboard:');
  return res.count;
}

/** Waiting rooms expire: close sockets and clear room state. Finish calls that were left open. */
export async function processRoomExpiry(appointmentId: string) {
  await closeRoom(appointmentId, 'expired');
  const appt = await prisma().appointment.findUnique({ where: { id: appointmentId } });
  if (!appt) return;
  if (appt.status === 'in_consult' && appt.callStartedAt) {
    const end = appt.callEndedAt ?? new Date();
    await prisma().appointment.update({
      where: { id: appointmentId },
      data: { status: 'completed', callEndedAt: end, callDurationSec: Math.round((end.getTime() - appt.callStartedAt.getTime()) / 1000) },
    });
  } else if (appt.status === 'checked_in' && appt.type === 'video') {
    await prisma().appointment.update({ where: { id: appointmentId }, data: { status: 'no_show' } });
  }
}

export async function processResetDemo() {
  await seedDemo(prisma());
  await kv().delPrefix('dashboard:');
}
