import { Router, type Request } from 'express';
import type { AppointmentStatus, Prisma } from '@prisma/client';
import {
  AppointmentQuery,
  CreateAppointmentBody,
  JOIN_EARLY_MINUTES,
  SlotsQuery,
  UpdateAppointmentBody,
  clinicYmd,
  formatDayShort,
  formatTime,
  type JoinResponseDTO,
} from '@wellmora/shared';
import { config, iceServers } from '../config';
import type { JobQueue } from '../jobs/queue';
import { notifyPatient } from '../jobs/processors';
import { appointmentDTO, apptInclude } from '../lib/dto';
import { HttpError, badRequest, forbidden, notFound } from '../lib/errors';
import { kv } from '../lib/kv';
import { prisma } from '../lib/prisma';
import { assertNoOverlap, clinicDayBounds, openSlots, withClinicianLock } from '../lib/scheduling';
import { createRoomToken } from '../realtime/rooms';
import { assertPatientAccess, authenticate, requireRole } from '../middleware/auth';
import { audit } from '../middleware/audit';
import { q, validateBody, validateQuery } from '../middleware/validate';

const MIN = 60_000;
const invalidateDashboard = () => kv().delPrefix('dashboard:');

/** Allowed status transitions per action, and who may perform them. */
const TRANSITIONS: Record<string, { from: AppointmentStatus[]; roles: string[] }> = {
  check_in: { from: ['scheduled'], roles: ['admin', 'front_desk', 'doctor'] },
  start_consult: { from: ['scheduled', 'checked_in'], roles: ['admin', 'doctor'] },
  complete: { from: ['checked_in', 'in_consult'], roles: ['admin', 'doctor'] },
  no_show: { from: ['scheduled', 'checked_in'], roles: ['admin', 'front_desk', 'doctor'] },
  cancel: { from: ['scheduled', 'checked_in'], roles: ['admin', 'front_desk', 'doctor', 'patient'] },
  reschedule: { from: ['scheduled', 'checked_in'], roles: ['admin', 'front_desk', 'doctor', 'patient'] },
};

async function loadAppointment(req: Request) {
  const appt = await prisma().appointment.findUnique({ where: { id: req.params.id as string }, include: apptInclude });
  if (!appt) throw notFound('Appointment');
  assertPatientAccess(req, appt.patientId);
  return appt;
}

export function appointmentsRouter(queue: JobQueue) {
  const r = Router();
  r.use(authenticate);

  // GET /appointments?date=YYYY-MM-DD&clinicianId=&type=&status=  (patients only ever see their own)
  r.get(
    '/',
    requireRole('admin', 'doctor', 'front_desk', 'patient'),
    validateQuery(AppointmentQuery),
    audit({ entity: 'appointment', action: 'search', requireReason: false, entityId: (req) => (req.user?.role === 'patient' ? req.user.patientId! : 'list') }),
    async (req, res) => {
      const query = q(res, AppointmentQuery);
      const where: Prisma.AppointmentWhereInput = {};
      if (query.date) {
        const { from, to } = clinicDayBounds(query.date);
        where.startsAt = { gte: from, lt: to };
      } else if (query.from || query.to) {
        where.startsAt = { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lt: new Date(query.to) } : {}) };
      }
      if (query.clinicianId) where.clinicianId = query.clinicianId;
      if (query.type) where.type = query.type;
      if (query.status) where.status = query.status;
      if (query.patientId) where.patientId = query.patientId;
      if (req.user!.role === 'patient') where.patientId = req.user!.patientId!;
      const rows = await prisma().appointment.findMany({ where, include: apptInclude, orderBy: { startsAt: 'asc' }, take: 1000 });
      res.json({ appointments: rows.map(appointmentDTO) });
    },
  );

  r.get('/:id', requireRole('admin', 'doctor', 'front_desk', 'patient'), audit({ entity: 'appointment', requireReason: false }), async (req, res) => {
    res.json({ appointment: appointmentDTO(await loadAppointment(req)) });
  });

  // POST /appointments  - book. Overlaps are rejected inside a locked transaction.
  r.post(
    '/',
    requireRole('admin', 'doctor', 'front_desk', 'patient'),
    validateBody(CreateAppointmentBody),
    audit({ entity: 'appointment', entityId: (_req, body) => body?.appointment?.id }),
    async (req, res) => {
      const body = req.body as CreateAppointmentBody;
      const patientId = req.user!.role === 'patient' ? req.user!.patientId! : body.patientId;
      if (!patientId) throw badRequest('patientId is required');
      const startsAt = new Date(body.startsAt);
      const endsAt = new Date(startsAt.getTime() + body.durationMin * MIN);
      if (startsAt.getTime() < Date.now() - 5 * MIN) throw badRequest('Appointments must be in the future');

      const patient = await prisma().patient.findUnique({ where: { id: patientId } });
      if (!patient) throw notFound('Patient');

      const created = await withClinicianLock(body.clinicianId, async (tx) => {
        await assertNoOverlap(tx, { clinicianId: body.clinicianId, patientId, startsAt, endsAt });
        return tx.appointment.create({
          data: {
            clinicId: patient.clinicId,
            patientId,
            clinicianId: body.clinicianId,
            type: body.type,
            startsAt,
            endsAt,
            reason: body.reason,
            notes: body.notes ?? null,
          },
          include: apptInclude,
        });
      });
      await queue.scheduleReminders(created);
      await invalidateDashboard();
      res.status(201).json({ appointment: appointmentDTO(created) });
    },
  );

  // PATCH /appointments/:id  - reschedule, check in, start consult, complete, no-show, cancel
  r.patch(
    '/:id',
    requireRole('admin', 'doctor', 'front_desk', 'patient'),
    validateBody(UpdateAppointmentBody),
    audit({ entity: 'appointment' }),
    async (req, res) => {
      const body = req.body as UpdateAppointmentBody;
      const appt = await loadAppointment(req);
      const rule = TRANSITIONS[body.action]!;
      if (!rule.roles.includes(req.user!.role)) throw forbidden(`Your role cannot ${body.action.replace('_', ' ')} appointments`);
      if (!rule.from.includes(appt.status)) {
        throw new HttpError(409, 'INVALID_STATUS', `Cannot ${body.action.replace('_', ' ')} an appointment that is ${appt.status.replace('_', ' ')}`);
      }
      const now = new Date();
      let updated;
      switch (body.action) {
        case 'reschedule': {
          const startsAt = new Date(body.startsAt);
          if (startsAt.getTime() < Date.now() - 5 * MIN) throw badRequest('Pick a time in the future');
          const duration = body.durationMin ?? Math.round((appt.endsAt.getTime() - appt.startsAt.getTime()) / MIN);
          const endsAt = new Date(startsAt.getTime() + duration * MIN);
          const clinicianId = body.clinicianId ?? appt.clinicianId;
          updated = await withClinicianLock(clinicianId, async (tx) => {
            await assertNoOverlap(tx, { clinicianId, patientId: appt.patientId, startsAt, endsAt, excludeId: appt.id });
            return tx.appointment.update({
              where: { id: appt.id },
              data: { startsAt, endsAt, clinicianId, status: 'scheduled', checkedInAt: null },
              include: apptInclude,
            });
          });
          await queue.cancelReminders(appt.id);
          await queue.scheduleReminders(updated);
          await notifyPatient({
            patientId: appt.patientId,
            appointmentId: appt.id,
            title: 'Appointment moved',
            body: `Your visit with ${updated.clinician.name} is now ${formatDayShort(startsAt)} at ${formatTime(startsAt)}.`,
          });
          break;
        }
        case 'check_in':
          updated = await prisma().appointment.update({
            where: { id: appt.id },
            data: { status: 'checked_in', checkedInAt: now, room: body.room ?? appt.room },
            include: apptInclude,
          });
          break;
        case 'start_consult':
          updated = await prisma().appointment.update({
            where: { id: appt.id },
            data: { status: 'in_consult', checkedInAt: appt.checkedInAt ?? now, room: body.room ?? appt.room },
            include: apptInclude,
          });
          break;
        case 'complete':
          updated = await prisma().appointment.update({ where: { id: appt.id }, data: { status: 'completed' }, include: apptInclude });
          break;
        case 'no_show':
          updated = await prisma().appointment.update({ where: { id: appt.id }, data: { status: 'no_show' }, include: apptInclude });
          await queue.cancelReminders(appt.id);
          break;
        case 'cancel':
          updated = await prisma().appointment.update({ where: { id: appt.id }, data: { status: 'cancelled' }, include: apptInclude });
          await queue.cancelReminders(appt.id);
          if (req.user!.role !== 'patient') {
            await notifyPatient({
              patientId: appt.patientId,
              appointmentId: appt.id,
              title: 'Appointment cancelled',
              body: `Your visit on ${formatDayShort(appt.startsAt)} at ${formatTime(appt.startsAt)} was cancelled. Book a new time in the app.`,
            });
          }
          break;
      }
      await invalidateDashboard();
      res.json({ appointment: appointmentDTO(updated!) });
    },
  );

  // POST /appointments/:id/join  - short-lived video room token
  r.post('/:id/join', requireRole('admin', 'doctor', 'patient'), audit({ entity: 'video_room', action: 'create' }), async (req, res) => {
    const appt = await loadAppointment(req);
    if (appt.type !== 'video') throw badRequest('This is not a video visit');
    if (['cancelled', 'completed', 'no_show'].includes(appt.status)) {
      throw new HttpError(409, 'ROOM_CLOSED', `This visit is ${appt.status.replace('_', ' ')}`);
    }
    if (req.user!.role === 'doctor' && req.user!.clinicianId !== appt.clinicianId) throw forbidden('Only the booked clinician can join this visit');

    const now = Date.now();
    const opensAt = appt.startsAt.getTime() - JOIN_EARLY_MINUTES * MIN;
    const closesAt = appt.endsAt.getTime() + 60 * MIN;
    const sameClinicDay = clinicYmd(appt.startsAt) === clinicYmd(new Date());
    const demoOpen = config().DEMO_MODE && sameClinicDay;
    if (now < opensAt && !demoOpen) {
      throw new HttpError(403, 'TOO_EARLY', `The waiting room opens ${JOIN_EARLY_MINUTES} minutes before the visit, at ${formatTime(new Date(opensAt))}`);
    }
    if (now > closesAt) throw new HttpError(409, 'ROOM_CLOSED', 'This visit has ended');

    const role = req.user!.role === 'patient' ? 'patient' : 'clinician';
    const ttlSec = Math.min(3 * 3600, Math.max(60, Math.round((Math.max(closesAt, now + 30 * MIN) - now) / 1000)));
    const token = await createRoomToken({ appointmentId: appt.id, userId: req.user!.sub, role, name: req.user!.name }, ttlSec);
    await queue.scheduleRoomExpiry(appt.id, new Date(appt.endsAt.getTime() + 30 * MIN));

    const proto = req.protocol === 'https' || req.header('x-forwarded-proto') === 'https' ? 'wss' : 'ws';
    const wsUrl = config().PUBLIC_WS_URL ?? `${proto}://${req.get('host')}/ws/signal`;
    const peer = role === 'patient' ? appt.clinician : null;
    const body: JoinResponseDTO = {
      token,
      appointmentId: appt.id,
      role,
      wsUrl: config().VIDEO_PREVIEW ? '' : wsUrl,
      ...(config().VIDEO_PREVIEW ? { preview: true } : {}),
      iceServers: iceServers(),
      expiresAt: new Date(now + ttlSec * 1000).toISOString(),
      peerName: peer ? peer.name : `${appt.patient.firstName} ${appt.patient.lastName}`,
      peerDetail: peer ? peer.specialty : `MRN ${appt.patient.mrn} · ${appt.reason}`,
    };
    res.json(body);
  });

  return r;
}

export function slotsRouter() {
  const r = Router();
  r.get('/', authenticate, requireRole('admin', 'doctor', 'front_desk', 'patient'), validateQuery(SlotsQuery), async (_req, res) => {
    const query = q(res, SlotsQuery);
    res.json({ slots: await openSlots(query.clinicianId, query.date, query.durationMin) });
  });
  return r;
}
