import type { AppointmentStatus, AppointmentType, LabFlag, RefillStatus, Role } from './enums';

/** Response shapes returned by the API. Dates are ISO strings. */

export interface ClinicianDTO {
  id: string;
  name: string; // "Dr. Priya Raman"
  initials: string;
  specialty: string;
  bio: string;
  yearsExperience: number;
}

export interface PublicClinicianDTO extends ClinicianDTO {
  nextVideoOpening: string | null;
  nextInPersonOpening: string | null;
}

export interface PatientSummaryDTO {
  id: string;
  mrn: string;
  name: string;
  firstName: string;
  lastName: string;
  initials: string;
  age: number;
  sex: string;
  dob: string;
  phone: string | null;
  email: string | null;
  primaryClinician: Pick<ClinicianDTO, 'id' | 'name'> | null;
}

export interface AppointmentDTO {
  id: string;
  type: AppointmentType;
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  reason: string;
  notes: string | null;
  room: string | null;
  checkedInAt: string | null;
  patientJoinedAt: string | null;
  clinicianJoinedAt: string | null;
  callStartedAt: string | null;
  callEndedAt: string | null;
  callDurationSec: number | null;
  patient: Pick<PatientSummaryDTO, 'id' | 'name' | 'mrn' | 'age' | 'initials'>;
  clinician: Pick<ClinicianDTO, 'id' | 'name' | 'specialty' | 'initials'>;
}

export interface VitalsDTO {
  recordedAt: string;
  systolic: number | null;
  diastolic: number | null;
  heartRate: number | null;
  weightKg: number | null;
  glucose: number | null;
  source: string;
}

export interface VitalsSummaryDTO {
  bloodPressure: { systolic: number; diastolic: number; status: string } | null;
  heartRate: { value: number; status: string } | null;
  weight: { value: number; note: string } | null;
  glucose: { value: number; note: string } | null;
}

export interface VisitDTO {
  id: string;
  date: string;
  title: string;
  type: AppointmentType;
  notes: string;
  signedAt: string | null;
  clinician: Pick<ClinicianDTO, 'id' | 'name'>;
}

export interface PrescriptionDTO {
  id: string;
  drug: string;
  dose: string;
  frequency: string;
  schedule: string[];
  instructions: string | null;
  refillsRemaining: number;
  active: boolean;
  startDate: string;
  prescriber: Pick<ClinicianDTO, 'id' | 'name'>;
  pendingRefill: boolean;
}

export interface LabResultDTO {
  id: string;
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  flag: LabFlag;
  collectedAt: string;
  reviewedAt: string | null;
  patient?: Pick<PatientSummaryDTO, 'id' | 'name' | 'mrn'>;
}

export interface DocumentDTO {
  id: string;
  title: string;
  kind: string;
  sizeKb: number;
  createdAt: string;
}

export interface PatientRecordDTO {
  patient: PatientSummaryDTO;
  vitals: VitalsSummaryDTO;
  /** Present only when the caller's role may see clinical data. */
  visits?: VisitDTO[];
  prescriptions?: PrescriptionDTO[];
  labs?: LabResultDTO[];
  documents: DocumentDTO[];
  upcoming: AppointmentDTO[];
  restricted: string[]; // sections hidden for this role
}

export interface RefillRequestDTO {
  id: string;
  status: RefillStatus;
  note: string | null;
  createdAt: string;
  prescription: Pick<PrescriptionDTO, 'id' | 'drug' | 'dose' | 'refillsRemaining'>;
  patient: Pick<PatientSummaryDTO, 'id' | 'name' | 'mrn'>;
}

export interface MessageDTO {
  id: string;
  body: string;
  fromPatient: boolean;
  senderName: string;
  createdAt: string;
}

export interface MedicationTodayDTO {
  prescriptionId: string;
  drug: string;
  dose: string;
  slot: string;
  dueAt: string;
  takenAt: string | null;
}

export interface DashboardTodayDTO {
  date: string;
  counts: {
    appointments: number;
    appointmentsDeltaVsLastWeek: number;
    waiting: number;
    averageWaitMin: number;
    video: number;
    videoDone: number;
    videoRemaining: number;
    noShows: number;
    noShowPct: number;
  };
  queue: Array<AppointmentDTO & { waitLabel: string }>;
  videoVisits: Array<AppointmentDTO & { label: string }>;
  attention: Array<{ kind: 'labs' | 'refills' | 'gap'; tone: 'red' | 'amber' | 'teal'; title: string; detail: string; href: string }>;
  clinic: { name: string; campus: string; clinicians: number };
  cachedAt: string;
}

export interface AuditEventDTO {
  id: string;
  createdAt: string;
  action: string;
  entity: string;
  entityId: string;
  reason: string | null;
  ip: string | null;
  user: { id: string; name: string; role: Role } | null;
}

export interface SlotDTO {
  startsAt: string;
  endsAt: string;
}

export interface JoinResponseDTO {
  token: string;
  appointmentId: string;
  role: 'patient' | 'clinician';
  wsUrl: string;
  /** Hosted demo without a signalling server: the call is simulated on this device (see createVideoSession). */
  preview?: boolean;
  iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
  expiresAt: string;
  peerName: string;
  peerDetail: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
