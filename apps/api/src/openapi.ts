import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  AppointmentQuery,
  AuditQuery,
  CreateAppointmentBody,
  CreatePrescriptionBody,
  CreateVisitBody,
  DecideRefillBody,
  DoseBody,
  LabQuery,
  LoginBody,
  PatientSearchQuery,
  PushTokenBody,
  RefillRequestBody,
  RegisterBody,
  SendMessageBody,
  SlotsQuery,
  UpdateAppointmentBody,
  VisitRequestBody,
} from '@wellmora/shared';

// Adds .openapi() to the Zod prototype, so schemas already created in @wellmora/shared get it too.
extendZodWithOpenApi(z);

/** Builds the OpenAPI document from the same Zod schemas the API validates with. */
export function buildOpenApi() {
  const reg = new OpenAPIRegistry();
  const bearer = reg.registerComponent('securitySchemes', 'bearer', { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' });
  const sec = [{ [bearer.name]: [] }];
  const reason = z.object({ 'x-access-reason': z.string().describe('Required for staff reads of patient records') });
  const idParam = z.object({ id: z.string() });
  const ok = { 200: { description: 'OK' } };

  type M = 'get' | 'post' | 'patch';
  const add = (method: M, path: string, summary: string, opts: { body?: z.ZodTypeAny; query?: z.AnyZodObject; auth?: boolean; reason?: boolean; roles?: string; params?: boolean } = {}) =>
    reg.registerPath({
      method,
      path,
      summary,
      description: opts.roles ? `Roles: ${opts.roles}` : undefined,
      security: opts.auth === false ? [] : sec,
      request: {
        ...(opts.body ? { body: { content: { 'application/json': { schema: opts.body } } } } : {}),
        ...(opts.query ? { query: opts.query } : {}),
        ...(opts.reason ? { headers: reason } : {}),
        ...(opts.params || path.includes('{id}') ? { params: idParam } : {}),
      },
      responses: ok,
    });

  add('get', '/health', 'Health check', { auth: false });
  add('post', '/auth/login', 'Sign in (rate limited)', { body: LoginBody, auth: false });
  add('post', '/auth/register', 'Register a patient account', { body: RegisterBody, auth: false });
  add('post', '/auth/refresh', 'Rotate refresh token (cookie or body for mobile)', { auth: false });
  add('post', '/auth/logout', 'Sign out', { auth: false });
  add('get', '/auth/me', 'Current user');
  add('get', '/appointments', 'List appointments (patients see only their own)', { query: AppointmentQuery, roles: 'all' });
  add('post', '/appointments', 'Book. Overlaps for a clinician are rejected with 409', { body: CreateAppointmentBody, roles: 'all' });
  add('get', '/appointments/{id}', 'Get one appointment');
  add('patch', '/appointments/{id}', 'Reschedule, check in, start consult, complete, no-show or cancel', { body: UpdateAppointmentBody });
  add('post', '/appointments/{id}/join', 'Get a short-lived video room token', { roles: 'admin, doctor, patient' });
  add('get', '/slots', 'Open slots for a clinician on a date', { query: SlotsQuery });
  add('get', '/clinicians', 'List clinicians');
  add('get', '/patients', 'Search patients by name or MRN', { query: PatientSearchQuery, roles: 'admin, doctor, front_desk' });
  add('get', '/patients/{id}', 'Patient record with vitals, visits, medicines, labs', { reason: true });
  add('get', '/patients/{id}/visits', 'Visit notes (not front desk)', { reason: true, roles: 'admin, doctor, patient (self)' });
  add('get', '/patients/{id}/prescriptions', 'Medicines', { reason: true, roles: 'admin, doctor, patient (self)' });
  add('get', '/patients/{id}/labs', 'Lab results', { reason: true, roles: 'admin, doctor, patient (self)' });
  add('get', '/patients/{id}/documents', 'Documents', { reason: true });
  add('get', '/patients/{id}/appointments', 'Appointments for a patient');
  add('post', '/patients/{id}/vitals', 'Add a vitals reading');
  add('post', '/visits', 'Write visit notes and optionally sign', { body: CreateVisitBody, roles: 'admin, doctor' });
  add('patch', '/visits/{id}/sign', 'Sign a visit', { roles: 'admin, doctor' });
  add('post', '/prescriptions', 'Prescribe', { body: CreatePrescriptionBody, roles: 'admin, doctor' });
  add('post', '/prescriptions/{id}/refill-requests', 'Request a refill', { body: RefillRequestBody });
  add('post', '/prescriptions/{id}/doses', 'Mark a dose taken today', { body: DoseBody, roles: 'patient' });
  add('get', '/refill-requests', 'Refill queue', { roles: 'admin, doctor' });
  add('patch', '/refill-requests/{id}', 'Approve or deny a refill', { body: DecideRefillBody, roles: 'admin, doctor' });
  add('get', '/labs', 'Lab review queue', { query: LabQuery, roles: 'admin, doctor' });
  add('patch', '/labs/{id}/review', 'Mark a lab result reviewed', { roles: 'admin, doctor' });
  add('get', '/messages', 'Message thread');
  add('post', '/messages', 'Send a message', { body: SendMessageBody });
  add('get', '/me/medications-today', "Today's doses", { roles: 'patient' });
  add('post', '/me/push-token', 'Register an Expo push token', { body: PushTokenBody, roles: 'patient' });
  add('get', '/dashboard/today', 'Counts and queues for the staff Today screen (cached 15 s)', { roles: 'admin, doctor, front_desk' });
  add('get', '/audit-events', 'Audit log', { query: AuditQuery, roles: 'admin' });
  add('get', '/admin/queues', 'Queue health', { roles: 'admin' });
  add('get', '/admin/notifications', 'SMS and push log', { roles: 'admin' });
  add('post', '/admin/reset-demo', 'Wipe and reseed the demo', { roles: 'admin' });
  add('get', '/demo/accounts', 'Seeded demo logins', { auth: false });
  add('get', '/public/clinicians', 'Clinicians with next openings (website)', { auth: false });
  add('post', '/public/visit-requests', 'Website request form (stores email only)', { body: VisitRequestBody, auth: false });

  return new OpenApiGeneratorV3(reg.definitions).generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Wellmora API',
      version: '0.1.0',
      description:
        'Demo clinic, fictional brand. Privacy-minded design: role-based access, audit log, encryption in transit and at rest. WebRTC signalling: WebSocket at /ws/signal?token=<room token>.',
    },
    servers: [{ url: '/' }],
  });
}
