import { z } from 'zod';
import {
  AppointmentStatusSchema,
  AppointmentTypeSchema,
  LabFlagSchema,
  RoleSchema,
} from './enums';

const id = z.string().min(1).max(64);
const isoDateTime = z.string().datetime({ offset: true });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

// ---------- auth ----------
export const LoginBody = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});
export type LoginBody = z.infer<typeof LoginBody>;

export const RegisterBody = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8, 'Use at least 8 characters').max(200),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  dob: isoDate,
  phone: z.string().trim().max(40).optional(),
});
export type RegisterBody = z.infer<typeof RegisterBody>;

export const RefreshBody = z.object({ refreshToken: z.string().min(10).max(500).optional() });

export const AuthUser = z.object({
  id,
  email: z.string(),
  name: z.string(),
  role: RoleSchema,
  clinicianId: z.string().nullable(),
  patientId: z.string().nullable(),
});
export type AuthUser = z.infer<typeof AuthUser>;

// ---------- appointments ----------
export const AppointmentQuery = z.object({
  date: isoDate.optional(),
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
  clinicianId: id.optional(),
  patientId: id.optional(),
  type: AppointmentTypeSchema.optional(),
  status: AppointmentStatusSchema.optional(),
});
export type AppointmentQuery = z.infer<typeof AppointmentQuery>;

export const CreateAppointmentBody = z.object({
  patientId: id.optional(), // patients book for themselves; staff must send it
  clinicianId: id,
  type: AppointmentTypeSchema,
  startsAt: isoDateTime,
  durationMin: z.number().int().min(10).max(120).default(30),
  reason: z.string().trim().min(1).max(200),
  notes: z.string().trim().max(1000).optional(),
});
export type CreateAppointmentBody = z.infer<typeof CreateAppointmentBody>;

export const UpdateAppointmentBody = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('reschedule'),
    startsAt: isoDateTime,
    clinicianId: id.optional(),
    durationMin: z.number().int().min(10).max(120).optional(),
  }),
  z.object({ action: z.literal('check_in'), room: z.string().max(40).optional() }),
  z.object({ action: z.literal('start_consult'), room: z.string().max(40).optional() }),
  z.object({ action: z.literal('complete') }),
  z.object({ action: z.literal('no_show') }),
  z.object({ action: z.literal('cancel'), reason: z.string().max(200).optional() }),
]);
export type UpdateAppointmentBody = z.infer<typeof UpdateAppointmentBody>;

export const SlotsQuery = z.object({
  clinicianId: id,
  date: isoDate,
  type: AppointmentTypeSchema.optional(),
  durationMin: z.coerce.number().int().min(10).max(120).default(30),
});

// ---------- patients ----------
export const PatientSearchQuery = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const CreateVisitBody = z.object({
  patientId: id,
  appointmentId: id.optional(),
  title: z.string().trim().min(1).max(120),
  type: AppointmentTypeSchema,
  notes: z.string().trim().min(1).max(5000),
  sign: z.boolean().default(false),
});
export type CreateVisitBody = z.infer<typeof CreateVisitBody>;

export const CreatePrescriptionBody = z.object({
  patientId: id,
  drug: z.string().trim().min(1).max(120),
  dose: z.string().trim().min(1).max(60),
  frequency: z.string().trim().min(1).max(120),
  schedule: z.array(z.enum(['morning', 'midday', 'evening', 'night'])).min(1).max(4),
  instructions: z.string().trim().max(500).optional(),
  refills: z.number().int().min(0).max(12).default(0),
});
export type CreatePrescriptionBody = z.infer<typeof CreatePrescriptionBody>;

export const RefillRequestBody = z.object({ note: z.string().trim().max(500).optional() });
export const DecideRefillBody = z.object({
  decision: z.enum(['approved', 'denied']),
  note: z.string().trim().max(500).optional(),
});

export const DoseBody = z.object({
  slot: z.enum(['morning', 'midday', 'evening', 'night']),
  taken: z.boolean().default(true),
});

export const LabQuery = z.object({
  flag: z.enum(['abnormal', 'normal', 'high', 'critical']).optional(),
  reviewed: z.enum(['true', 'false']).optional(),
});

export const SendMessageBody = z.object({
  patientId: id.optional(), // staff must send it; patients write to their own thread
  body: z.string().trim().min(1).max(2000),
});

export const PushTokenBody = z.object({ token: z.string().min(10).max(300) });

export const AuditQuery = z.object({
  entity: z.string().max(40).optional(),
  userId: id.optional(),
  entityId: id.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: id.optional(),
});

export const VisitRequestBody = z.object({ email: z.string().email().max(200) });

export const LabFlagValue = LabFlagSchema;
