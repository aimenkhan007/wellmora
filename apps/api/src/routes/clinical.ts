import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import {
  CreatePrescriptionBody,
  CreateVisitBody,
  DecideRefillBody,
  DoseBody,
  LabQuery,
  PushTokenBody,
  RefillRequestBody,
  clinicDateTime,
  clinicYmd,
  type MedicationTodayDTO,
  type RefillRequestDTO,
} from '@wellmora/shared';
import { notifyPatient } from '../jobs/processors';
import { labDTO, prescriptionDTO, visitDTO } from '../lib/dto';
import { HttpError, badRequest, notFound } from '../lib/errors';
import { kv } from '../lib/kv';
import { prisma } from '../lib/prisma';
import { assertPatientAccess, authenticate, requireRole } from '../middleware/auth';
import { audit } from '../middleware/audit';
import { q, validateBody, validateQuery } from '../middleware/validate';

const SLOT_TIME: Record<string, [number, number]> = { morning: [8, 0], midday: [12, 30], evening: [19, 0], night: [21, 30] };

// ------------------------------------------------------------------ visits
export function visitsRouter() {
  const r = Router();
  r.use(authenticate);

  // POST /visits - write notes, optionally sign. Completes the linked appointment.
  r.post(
    '/',
    requireRole('admin', 'doctor'),
    validateBody(CreateVisitBody),
    audit({ entity: 'visit', entityId: (_req, body) => body?.visit?.id }),
    async (req, res) => {
      const body = req.body as CreateVisitBody;
      const db = prisma();
      const patient = await db.patient.findUnique({ where: { id: body.patientId } });
      if (!patient) throw notFound('Patient');
      const clinicianId = req.user!.clinicianId ?? patient.primaryClinicianId;
      if (!clinicianId) throw badRequest('No clinician to attach this visit to');
      if (body.appointmentId) {
        const appt = await db.appointment.findUnique({ where: { id: body.appointmentId } });
        if (!appt || appt.patientId !== patient.id) throw badRequest('Appointment does not belong to this patient');
      }
      const visit = await db.visit.create({
        data: {
          patientId: patient.id,
          clinicianId,
          appointmentId: body.appointmentId,
          date: new Date(),
          title: body.title,
          type: body.type,
          notes: body.notes,
          signedAt: body.sign ? new Date() : null,
        },
        include: { clinician: true },
      });
      if (body.appointmentId && body.sign) {
        await db.appointment.update({ where: { id: body.appointmentId }, data: { status: 'completed' } });
        await kv().delPrefix('dashboard:');
      }
      res.status(201).json({ visit: visitDTO(visit) });
    },
  );

  r.patch('/:id/sign', requireRole('admin', 'doctor'), audit({ entity: 'visit' }), async (req, res) => {
    const v = await prisma().visit.findUnique({ where: { id: req.params.id as string } });
    if (!v) throw notFound('Visit');
    if (v.signedAt) throw new HttpError(409, 'ALREADY_SIGNED', 'This visit is already signed');
    const updated = await prisma().visit.update({ where: { id: v.id }, data: { signedAt: new Date() }, include: { clinician: true } });
    res.json({ visit: visitDTO(updated) });
  });

  return r;
}

// ------------------------------------------------------------------ prescriptions and refills
const refillInclude = { prescription: true, patient: true } as const;
const refillDTO = (x: Prisma.RefillRequestGetPayload<{ include: typeof refillInclude }>): RefillRequestDTO => ({
  id: x.id,
  status: x.status,
  note: x.note,
  createdAt: x.createdAt.toISOString(),
  prescription: { id: x.prescription.id, drug: x.prescription.drug, dose: x.prescription.dose, refillsRemaining: x.prescription.refillsRemaining },
  patient: { id: x.patient.id, name: `${x.patient.firstName} ${x.patient.lastName}`, mrn: x.patient.mrn },
});

export function prescriptionsRouter() {
  const r = Router();
  r.use(authenticate);

  r.post(
    '/',
    requireRole('admin', 'doctor'),
    validateBody(CreatePrescriptionBody),
    audit({ entity: 'prescription', entityId: (_req, body) => body?.prescription?.id }),
    async (req, res) => {
      const body = req.body as CreatePrescriptionBody;
      const patient = await prisma().patient.findUnique({ where: { id: body.patientId } });
      if (!patient) throw notFound('Patient');
      const clinicianId = req.user!.clinicianId ?? patient.primaryClinicianId;
      if (!clinicianId) throw badRequest('No prescriber for this prescription');
      const rx = await prisma().prescription.create({
        data: {
          patientId: patient.id,
          clinicianId,
          drug: body.drug,
          dose: body.dose,
          frequency: body.frequency,
          schedule: body.schedule,
          instructions: body.instructions ?? null,
          refillsRemaining: body.refills,
          startDate: new Date(),
        },
        include: { clinician: true, refillRequests: true },
      });
      res.status(201).json({ prescription: prescriptionDTO(rx) });
    },
  );

  // Patient (or staff on their behalf) asks for a refill.
  r.post(
    '/:id/refill-requests',
    requireRole('admin', 'doctor', 'front_desk', 'patient'),
    validateBody(RefillRequestBody),
    audit({ entity: 'prescription' }),
    async (req, res) => {
      const rx = await prisma().prescription.findUnique({ where: { id: req.params.id as string }, include: { refillRequests: true } });
      if (!rx) throw notFound('Prescription');
      assertPatientAccess(req, rx.patientId);
      if (!rx.active) throw new HttpError(409, 'INACTIVE', 'This prescription is no longer active');
      if (rx.refillRequests.some((x) => x.status === 'requested')) throw new HttpError(409, 'ALREADY_REQUESTED', 'A refill is already waiting for review');
      const created = await prisma().refillRequest.create({
        data: { prescriptionId: rx.id, patientId: rx.patientId, note: req.body.note ?? null },
        include: refillInclude,
      });
      await kv().delPrefix('dashboard:');
      res.status(201).json({ refillRequest: refillDTO(created) });
    },
  );

  // Patient marks a dose taken (or un-taken) for today.
  r.post('/:id/doses', requireRole('patient'), validateBody(DoseBody), async (req, res) => {
    const rx = await prisma().prescription.findUnique({ where: { id: req.params.id as string } });
    if (!rx) throw notFound('Prescription');
    assertPatientAccess(req, rx.patientId);
    const day = clinicYmd();
    const key = { prescriptionId_day_slot: { prescriptionId: rx.id, day, slot: req.body.slot } };
    if (req.body.taken) {
      await prisma().doseLog.upsert({ where: key, create: { prescriptionId: rx.id, patientId: rx.patientId, day, slot: req.body.slot }, update: {} });
    } else {
      await prisma().doseLog.deleteMany({ where: { prescriptionId: rx.id, day, slot: req.body.slot } });
    }
    res.json({ ok: true });
  });

  return r;
}

export function refillsRouter() {
  const r = Router();
  r.use(authenticate);

  r.get('/', requireRole('admin', 'doctor'), audit({ entity: 'prescription', action: 'search', requireReason: false, entityId: () => 'refill-queue' }), async (req, res) => {
    const status = (req.query.status as string) || 'requested';
    const rows = await prisma().refillRequest.findMany({
      where: { status: status as any },
      include: refillInclude,
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    res.json({ refillRequests: rows.map(refillDTO) });
  });

  r.patch('/:id', requireRole('admin', 'doctor'), validateBody(DecideRefillBody), audit({ entity: 'prescription', entityId: (_req, body) => body?.refillRequest?.prescription?.id }), async (req, res) => {
    const x = await prisma().refillRequest.findUnique({ where: { id: req.params.id as string }, include: refillInclude });
    if (!x) throw notFound('Refill request');
    if (x.status !== 'requested') throw new HttpError(409, 'ALREADY_DECIDED', 'This request was already decided');
    if (req.body.decision === 'approved' && x.prescription.refillsRemaining < 1) {
      throw new HttpError(409, 'NO_REFILLS', 'No refills remain. Write a new prescription instead.');
    }
    const updated = await prisma().$transaction(async (tx) => {
      if (req.body.decision === 'approved') {
        await tx.prescription.update({ where: { id: x.prescriptionId }, data: { refillsRemaining: { decrement: 1 } } });
      }
      return tx.refillRequest.update({
        where: { id: x.id },
        data: { status: req.body.decision, decidedAt: new Date(), decidedById: req.user!.sub },
        include: refillInclude,
      });
    });
    await kv().delPrefix('dashboard:');
    await notifyPatient({
      patientId: x.patientId,
      title: req.body.decision === 'approved' ? 'Refill approved' : 'Refill not approved',
      body:
        req.body.decision === 'approved'
          ? `${x.prescription.drug} ${x.prescription.dose} is ready for pickup.`
          : `Your care team needs to talk to you about ${x.prescription.drug}. Check your messages.`,
    });
    res.json({ refillRequest: refillDTO(updated) });
  });

  return r;
}

// ------------------------------------------------------------------ labs
export function labsRouter() {
  const r = Router();
  r.use(authenticate);

  // Review queue: GET /labs?flag=abnormal&reviewed=false
  r.get('/', requireRole('admin', 'doctor'), validateQuery(LabQuery), audit({ entity: 'lab_result', action: 'search', requireReason: false, entityId: () => 'review-queue' }), async (_req, res) => {
    const query = q(res, LabQuery);
    const where: Prisma.LabResultWhereInput = {};
    if (query.flag === 'abnormal') where.flag = { in: ['high', 'critical'] };
    else if (query.flag) where.flag = query.flag;
    if (query.reviewed === 'false') where.reviewedAt = null;
    if (query.reviewed === 'true') where.reviewedAt = { not: null };
    const rows = await prisma().labResult.findMany({ where, include: { patient: true }, orderBy: [{ flag: 'desc' }, { collectedAt: 'desc' }], take: 200 });
    res.json({ labs: rows.map(labDTO) });
  });

  r.patch('/:id/review', requireRole('admin', 'doctor'), audit({ entity: 'lab_result' }), async (req, res) => {
    const lab = await prisma().labResult.findUnique({ where: { id: req.params.id as string } });
    if (!lab) throw notFound('Lab result');
    const updated = await prisma().labResult.update({
      where: { id: lab.id },
      data: { reviewedAt: new Date(), reviewedById: req.user!.sub },
      include: { patient: true },
    });
    await kv().delPrefix('dashboard:');
    res.json({ lab: labDTO(updated) });
  });

  return r;
}

// ------------------------------------------------------------------ the signed-in patient
export function meRouter() {
  const r = Router();
  r.use(authenticate);

  r.post('/push-token', requireRole('patient'), validateBody(PushTokenBody), async (req, res) => {
    await prisma().patient.update({ where: { id: req.user!.patientId! }, data: { pushToken: req.body.token } });
    res.json({ ok: true });
  });

  // Today's doses for the Home screen.
  r.get('/medications-today', requireRole('patient'), audit({ entity: 'prescription', requireReason: false, entityId: (req) => req.user!.patientId! }), async (req, res) => {
    const patientId = req.user!.patientId!;
    const day = clinicYmd();
    const [rxs, logs] = await Promise.all([
      prisma().prescription.findMany({ where: { patientId, active: true } }),
      prisma().doseLog.findMany({ where: { patientId, day } }),
    ]);
    const items: MedicationTodayDTO[] = [];
    for (const rx of rxs) {
      for (const slot of rx.schedule) {
        const [h, m] = SLOT_TIME[slot] ?? [9, 0];
        const log = logs.find((l) => l.prescriptionId === rx.id && l.slot === slot);
        items.push({
          prescriptionId: rx.id,
          drug: rx.drug,
          dose: rx.dose,
          slot,
          dueAt: clinicDateTime(day, h, m).toISOString(),
          takenAt: log ? log.takenAt.toISOString() : null,
        });
      }
    }
    items.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    res.json({ day, medications: items });
  });

  return r;
}
