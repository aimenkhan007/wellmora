import { Router } from 'express';
import { SendMessageBody, VisitRequestBody, type MessageDTO, type PublicClinicianDTO } from '@wellmora/shared';
import type { Message } from '@prisma/client';
import { clinicianDTO } from '../lib/dto';
import { badRequest, notFound } from '../lib/errors';
import { kv } from '../lib/kv';
import { prisma } from '../lib/prisma';
import { nextOpening } from '../lib/scheduling';
import { assertPatientAccess, authenticate, requireRole } from '../middleware/auth';
import { audit } from '../middleware/audit';
import { validateBody } from '../middleware/validate';
import { notifyPatient } from '../jobs/processors';

const messageDTO = (m: Message): MessageDTO => ({
  id: m.id,
  body: m.body,
  fromPatient: m.fromPatient,
  senderName: m.senderName,
  createdAt: m.createdAt.toISOString(),
});

export function messagesRouter() {
  const r = Router();
  r.use(authenticate);

  r.get('/', requireRole('admin', 'doctor', 'front_desk', 'patient'), audit({ entity: 'message', requireReason: false, entityId: (req) => (req.user!.patientId ?? String(req.query.patientId ?? '')) }), async (req, res) => {
    const patientId = req.user!.role === 'patient' ? req.user!.patientId! : String(req.query.patientId ?? '');
    if (!patientId) throw badRequest('patientId is required');
    assertPatientAccess(req, patientId);
    const rows = await prisma().message.findMany({ where: { patientId }, orderBy: { createdAt: 'asc' }, take: 200 });
    if (req.user!.role === 'patient') {
      await prisma().message.updateMany({ where: { patientId, fromPatient: false, readAt: null }, data: { readAt: new Date() } });
    }
    res.json({ messages: rows.map(messageDTO) });
  });

  r.post('/', requireRole('admin', 'doctor', 'front_desk', 'patient'), validateBody(SendMessageBody), audit({ entity: 'message', entityId: (_req, body) => body?.message?.id }), async (req, res) => {
    const fromPatient = req.user!.role === 'patient';
    const patientId = fromPatient ? req.user!.patientId! : req.body.patientId;
    if (!patientId) throw badRequest('patientId is required');
    assertPatientAccess(req, patientId);
    const patient = await prisma().patient.findUnique({ where: { id: patientId } });
    if (!patient) throw notFound('Patient');
    const m = await prisma().message.create({
      data: { patientId, fromPatient, body: req.body.body, senderUserId: req.user!.sub, senderName: req.user!.name },
    });
    if (!fromPatient) await notifyPatient({ patientId, title: `Message from ${req.user!.name}`, body: 'You have a new message from your care team.' });
    res.status(201).json({ message: messageDTO(m) });
  });

  return r;
}

export function cliniciansRouter() {
  const r = Router();
  r.get('/', authenticate, async (_req, res) => {
    const rows = await prisma().clinician.findMany({ orderBy: { createdAt: 'asc' } });
    res.json({ clinicians: rows.map(clinicianDTO) });
  });
  return r;
}

/** Unauthenticated endpoints used by the marketing site. No patient data. */
export function publicRouter() {
  const r = Router();

  r.get('/clinicians', async (_req, res) => {
    const cached = await kv().get('public:clinicians');
    if (cached) return res.type('json').send(cached);
    const rows = await prisma().clinician.findMany({ orderBy: { createdAt: 'asc' } });
    const out: PublicClinicianDTO[] = [];
    for (const c of rows) {
      const next = await nextOpening(c.id);
      out.push({ ...clinicianDTO(c), nextVideoOpening: next, nextInPersonOpening: next });
    }
    const body = JSON.stringify({ clinicians: out, demo: true });
    await kv().set('public:clinicians', body, 60);
    res.type('json').send(body);
  });

  // "Request a visit" form on the website. Stores the email only; no appointment is made.
  r.post('/visit-requests', validateBody(VisitRequestBody), async (req, res) => {
    await prisma().visitRequest.create({ data: { email: req.body.email } });
    res.status(201).json({ ok: true, message: 'Thanks. This is a portfolio demo, so no real appointment is made.' });
  });

  return r;
}
