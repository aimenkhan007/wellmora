import { Router, type Request } from 'express';
import type { Prisma } from '@prisma/client';
import { PatientSearchQuery, type PatientRecordDTO } from '@wellmora/shared';
import { z } from 'zod';
import {
  appointmentDTO,
  apptInclude,
  documentDTO,
  labDTO,
  patientDTO,
  prescriptionDTO,
  visitDTO,
  vitalsSummary,
} from '../lib/dto';
import { notFound } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { assertPatientAccess, authenticate, isClinical, requireRole } from '../middleware/auth';
import { audit } from '../middleware/audit';
import { q, validateBody, validateQuery } from '../middleware/validate';

const ALL = ['admin', 'doctor', 'front_desk', 'patient'] as const;
/** Front desk works with demographics and schedules, not clinical notes, medicines or results. */
const CLINICAL_OR_SELF = ['admin', 'doctor', 'patient'] as const;

async function loadPatient(req: Request) {
  const id = req.params.id as string;
  assertPatientAccess(req, id);
  const p = await prisma().patient.findUnique({ where: { id }, include: { primaryClinician: true } });
  if (!p) throw notFound('Patient');
  return p;
}

const VitalBody = z
  .object({
    systolic: z.number().int().min(50).max(260).optional(),
    diastolic: z.number().int().min(30).max(160).optional(),
    heartRate: z.number().int().min(20).max(250).optional(),
    weightKg: z.number().min(1).max(400).optional(),
    glucose: z.number().int().min(20).max(800).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Send at least one reading');

export function patientsRouter() {
  const r = Router();
  r.use(authenticate);

  // Global patient search by name or MRN (staff).
  r.get(
    '/',
    requireRole('admin', 'doctor', 'front_desk'),
    validateQuery(PatientSearchQuery),
    audit({ entity: 'patient', action: 'search', requireReason: false, entityId: () => 'search' }),
    async (_req, res) => {
      const { q: term, limit } = q(res, PatientSearchQuery);
      const where: Prisma.PatientWhereInput = term
        ? {
            OR: [
              { mrn: { contains: term } },
              { firstName: { contains: term, mode: 'insensitive' } },
              { lastName: { contains: term, mode: 'insensitive' } },
              ...(term.includes(' ')
                ? [{ AND: [{ firstName: { contains: term.split(' ')[0], mode: 'insensitive' as const } }, { lastName: { contains: term.split(' ').slice(1).join(' '), mode: 'insensitive' as const } }] }]
                : []),
            ],
          }
        : {};
      const rows = await prisma().patient.findMany({
        where,
        include: { primaryClinician: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        take: limit,
      });
      res.json({ patients: rows.map(patientDTO) });
    },
  );

  // Full record. Staff must send a reason; every read is audited.
  r.get('/:id', audit({ entity: 'patient' }), requireRole(...ALL), async (req, res) => {
    const p = await loadPatient(req);
    const clinical = isClinical(req) || req.user!.patientId === p.id;
    const db = prisma();
    const [vitals, documents, upcoming] = await Promise.all([
      db.vital.findMany({ where: { patientId: p.id }, orderBy: { recordedAt: 'desc' }, take: 20 }),
      db.document.findMany({ where: { patientId: p.id }, orderBy: { createdAt: 'desc' } }),
      db.appointment.findMany({
        where: { patientId: p.id, startsAt: { gte: new Date(Date.now() - 12 * 3600_000) }, status: { in: ['scheduled', 'checked_in', 'in_consult'] } },
        include: apptInclude,
        orderBy: { startsAt: 'asc' },
        take: 10,
      }),
    ]);
    const record: PatientRecordDTO = {
      patient: patientDTO(p),
      vitals: vitalsSummary(vitals),
      documents: documents.map(documentDTO),
      upcoming: upcoming.map(appointmentDTO),
      restricted: clinical ? [] : ['visits', 'medications', 'labs'],
    };
    if (clinical) {
      const [visits, prescriptions, labs] = await Promise.all([
        db.visit.findMany({ where: { patientId: p.id }, include: { clinician: true }, orderBy: { date: 'desc' } }),
        db.prescription.findMany({ where: { patientId: p.id }, include: { clinician: true, refillRequests: true }, orderBy: [{ active: 'desc' }, { startDate: 'desc' }] }),
        db.labResult.findMany({ where: { patientId: p.id }, orderBy: { collectedAt: 'desc' } }),
      ]);
      record.visits = visits.map(visitDTO);
      record.prescriptions = prescriptions.map(prescriptionDTO);
      record.labs = labs.map(labDTO);
    }
    res.json(record);
  });

  r.get('/:id/visits', audit({ entity: 'visit' }), requireRole(...CLINICAL_OR_SELF), async (req, res) => {
    const p = await loadPatient(req);
    const rows = await prisma().visit.findMany({ where: { patientId: p.id }, include: { clinician: true }, orderBy: { date: 'desc' } });
    res.json({ visits: rows.map(visitDTO) });
  });

  r.get('/:id/prescriptions', audit({ entity: 'prescription' }), requireRole(...CLINICAL_OR_SELF), async (req, res) => {
    const p = await loadPatient(req);
    const rows = await prisma().prescription.findMany({
      where: { patientId: p.id },
      include: { clinician: true, refillRequests: true },
      orderBy: [{ active: 'desc' }, { startDate: 'desc' }],
    });
    res.json({ prescriptions: rows.map(prescriptionDTO) });
  });

  r.get('/:id/labs', audit({ entity: 'lab_result' }), requireRole(...CLINICAL_OR_SELF), async (req, res) => {
    const p = await loadPatient(req);
    const rows = await prisma().labResult.findMany({ where: { patientId: p.id }, orderBy: { collectedAt: 'desc' } });
    res.json({ labs: rows.map(labDTO) });
  });

  r.get('/:id/documents', audit({ entity: 'document' }), requireRole(...ALL), async (req, res) => {
    const p = await loadPatient(req);
    const rows = await prisma().document.findMany({ where: { patientId: p.id }, orderBy: { createdAt: 'desc' } });
    res.json({ documents: rows.map(documentDTO) });
  });

  r.get('/:id/appointments', audit({ entity: 'appointment', action: 'search', requireReason: false }), requireRole(...ALL), async (req, res) => {
    const p = await loadPatient(req);
    const rows = await prisma().appointment.findMany({ where: { patientId: p.id }, include: apptInclude, orderBy: { startsAt: 'desc' }, take: 100 });
    res.json({ appointments: rows.map(appointmentDTO) });
  });

  // Readings from the patient app (e.g. home glucose) or the clinic.
  r.post('/:id/vitals', requireRole('admin', 'doctor', 'front_desk', 'patient'), validateBody(VitalBody), audit({ entity: 'vital', entityId: (req) => req.params.id as string }), async (req, res) => {
    const p = await loadPatient(req);
    const v = await prisma().vital.create({
      data: { patientId: p.id, recordedAt: new Date(), source: req.user!.role === 'patient' ? 'patient_app' : 'clinic', ...req.body },
    });
    res.status(201).json({ vital: v });
  });

  return r;
}
