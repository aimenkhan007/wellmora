import type { Appointment, Clinician, Document, LabResult, Patient, Prescription, Visit, Vital } from '@prisma/client';
import {
  type AppointmentDTO,
  type ClinicianDTO,
  type DocumentDTO,
  type LabResultDTO,
  type PatientSummaryDTO,
  type PrescriptionDTO,
  type VisitDTO,
  type VitalsSummaryDTO,
  ageFromDob,
  initialsOf,
} from '@wellmora/shared';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export const clinicianDTO = (c: Clinician): ClinicianDTO => ({
  id: c.id,
  name: c.name,
  initials: initialsOf(c.name),
  specialty: c.specialty,
  bio: c.bio,
  yearsExperience: c.yearsExperience,
});

export const patientDTO = (p: Patient & { primaryClinician?: Clinician | null }): PatientSummaryDTO => {
  const name = `${p.firstName} ${p.lastName}`;
  return {
    id: p.id,
    mrn: p.mrn,
    name,
    firstName: p.firstName,
    lastName: p.lastName,
    initials: initialsOf(name),
    age: ageFromDob(p.dob),
    sex: p.sex,
    dob: p.dob.toISOString().slice(0, 10),
    phone: p.phone,
    email: p.email,
    primaryClinician: p.primaryClinician ? { id: p.primaryClinician.id, name: p.primaryClinician.name } : null,
  };
};

export type AppointmentWithPeople = Appointment & { patient: Patient; clinician: Clinician };
export const apptInclude = { patient: true, clinician: true } as const;

export const appointmentDTO = (a: AppointmentWithPeople): AppointmentDTO => {
  const p = patientDTO(a.patient);
  const c = clinicianDTO(a.clinician);
  return {
    id: a.id,
    type: a.type,
    status: a.status,
    startsAt: a.startsAt.toISOString(),
    endsAt: a.endsAt.toISOString(),
    reason: a.reason,
    notes: a.notes,
    room: a.room,
    checkedInAt: iso(a.checkedInAt),
    patientJoinedAt: iso(a.patientJoinedAt),
    clinicianJoinedAt: iso(a.clinicianJoinedAt),
    callStartedAt: iso(a.callStartedAt),
    callEndedAt: iso(a.callEndedAt),
    callDurationSec: a.callDurationSec,
    patient: { id: p.id, name: p.name, mrn: p.mrn, age: p.age, initials: p.initials },
    clinician: { id: c.id, name: c.name, specialty: c.specialty, initials: c.initials },
  };
};

export const visitDTO = (v: Visit & { clinician: Clinician }): VisitDTO => ({
  id: v.id,
  date: v.date.toISOString(),
  title: v.title,
  type: v.type,
  notes: v.notes,
  signedAt: iso(v.signedAt),
  clinician: { id: v.clinician.id, name: v.clinician.name },
});

export const prescriptionDTO = (
  r: Prescription & { clinician: Clinician; refillRequests?: Array<{ status: string }> },
): PrescriptionDTO => ({
  id: r.id,
  drug: r.drug,
  dose: r.dose,
  frequency: r.frequency,
  schedule: r.schedule,
  instructions: r.instructions,
  refillsRemaining: r.refillsRemaining,
  active: r.active,
  startDate: r.startDate.toISOString(),
  prescriber: { id: r.clinician.id, name: r.clinician.name },
  pendingRefill: !!r.refillRequests?.some((x) => x.status === 'requested'),
});

export const labDTO = (l: LabResult & { patient?: Patient }): LabResultDTO => ({
  id: l.id,
  testName: l.testName,
  value: l.value,
  unit: l.unit,
  referenceRange: l.referenceRange,
  flag: l.flag,
  collectedAt: l.collectedAt.toISOString(),
  reviewedAt: iso(l.reviewedAt),
  ...(l.patient ? { patient: { id: l.patient.id, name: `${l.patient.firstName} ${l.patient.lastName}`, mrn: l.patient.mrn } } : {}),
});

export const documentDTO = (d: Document): DocumentDTO => ({
  id: d.id,
  title: d.title,
  kind: d.kind,
  sizeKb: d.sizeKb,
  createdAt: d.createdAt.toISOString(),
});

/** Summarise the latest reading of each vital, newest first. */
export function vitalsSummary(vitals: Vital[]): VitalsSummaryDTO {
  const sorted = [...vitals].sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
  const bp = sorted.find((v) => v.systolic && v.diastolic);
  const hr = sorted.find((v) => v.heartRate);
  const weights = sorted.filter((v) => v.weightKg);
  const glucose = sorted.find((v) => v.glucose);

  let weightNote = 'Latest reading';
  if (weights.length > 1) {
    const diff = Math.round((weights[0]!.weightKg! - weights[1]!.weightKg!) * 10) / 10;
    const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(weights[1]!.recordedAt);
    weightNote = diff === 0 ? `No change since ${month}` : `${diff < 0 ? 'Down' : 'Up'} ${Math.abs(diff)} kg since ${month}`;
  }
  const bpStatus = (s: number, d: number) => (s >= 140 || d >= 90 ? 'High' : s >= 130 || d >= 80 ? 'Elevated' : 'Normal');
  return {
    bloodPressure: bp ? { systolic: bp.systolic!, diastolic: bp.diastolic!, status: bpStatus(bp.systolic!, bp.diastolic!) } : null,
    heartRate: hr ? { value: hr.heartRate!, status: hr.heartRate! > 100 ? 'High' : hr.heartRate! < 50 ? 'Low' : 'Normal' } : null,
    weight: weights[0] ? { value: weights[0].weightKg!, note: weightNote } : null,
    glucose: glucose
      ? { value: glucose.glucose!, note: glucose.source === 'patient_app' ? 'Synced from patient app' : 'Recorded in clinic' }
      : null,
  };
}
