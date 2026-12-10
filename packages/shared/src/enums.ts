import { z } from 'zod';

export const ROLES = ['admin', 'doctor', 'front_desk', 'patient'] as const;
export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;
export const STAFF_ROLES = ['admin', 'doctor', 'front_desk'] as const satisfies readonly Role[];
export const CLINICAL_ROLES = ['admin', 'doctor'] as const satisfies readonly Role[];

export const APPOINTMENT_TYPES = ['in_person', 'video'] as const;
export const AppointmentTypeSchema = z.enum(APPOINTMENT_TYPES);
export type AppointmentType = z.infer<typeof AppointmentTypeSchema>;

export const APPOINTMENT_STATUSES = [
  'scheduled',
  'checked_in',
  'in_consult',
  'completed',
  'no_show',
  'cancelled',
] as const;
export const AppointmentStatusSchema = z.enum(APPOINTMENT_STATUSES);
export type AppointmentStatus = z.infer<typeof AppointmentStatusSchema>;

export const LAB_FLAGS = ['normal', 'high', 'critical'] as const;
export const LabFlagSchema = z.enum(LAB_FLAGS);
export type LabFlag = z.infer<typeof LabFlagSchema>;

export const REFILL_STATUSES = ['requested', 'approved', 'denied'] as const;
export const RefillStatusSchema = z.enum(REFILL_STATUSES);
export type RefillStatus = z.infer<typeof RefillStatusSchema>;

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  scheduled: 'Scheduled',
  checked_in: 'Checked in',
  in_consult: 'In consult',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
};

export const TYPE_LABEL: Record<AppointmentType, string> = {
  in_person: 'In person',
  video: 'Video visit',
};
