/**
 * Demo seed. Every person, result and medication here is invented.
 * Phone numbers use the fictional 555-01xx range and emails use example domains.
 * Dates are anchored to "now" so the demo always shows a live-looking clinic day.
 */
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { AppointmentStatus, AppointmentType, LabFlag, Prisma, PrismaClient } from '@prisma/client';
import { addDaysYmd, clinicDateTime, clinicYmd, weekdayOfYmd } from '@wellmora/shared';

export const DEMO_PASSWORD = 'wellmora-demo';

export const DEMO_ACCOUNTS = [
  { email: 'admin@wellmora.demo', name: 'Alex Morgan', role: 'admin' as const, label: 'Admin' },
  { email: 'frontdesk@wellmora.demo', name: 'Jordan Lee', role: 'front_desk' as const, label: 'Front desk' },
  { email: 'dr.siddiqui@wellmora.demo', name: 'Dr. Omar Siddiqui', role: 'doctor' as const, label: 'Doctor' },
  { email: 'dr.raman@wellmora.demo', name: 'Dr. Priya Raman', role: 'doctor' as const, label: 'Doctor' },
  { email: 'dr.hoffmann@wellmora.demo', name: 'Dr. Lena Hoffmann', role: 'doctor' as const, label: 'Doctor' },
  { email: 'dr.abbas@wellmora.demo', name: 'Dr. Nadia Abbas', role: 'doctor' as const, label: 'Doctor' },
  { email: 'maya@wellmora.demo', name: 'Maya Thompson', role: 'patient' as const, label: 'Patient' },
];

const CLINICIANS = [
  {
    key: 'raman',
    name: 'Dr. Priya Raman',
    specialty: 'Cardiology',
    years: 14,
    bio: 'Cardiologist focused on preventive heart care, ECG review and blood pressure programs.',
  },
  {
    key: 'siddiqui',
    name: 'Dr. Omar Siddiqui',
    specialty: 'Internal medicine',
    years: 11,
    bio: 'Internist who manages diabetes, blood pressure and long-term conditions, in person and by video.',
  },
  {
    key: 'hoffmann',
    name: 'Dr. Lena Hoffmann',
    specialty: 'Pediatrics',
    years: 9,
    bio: 'Pediatrician for well-child visits, vaccines and quick video checks for common illnesses.',
  },
  {
    key: 'abbas',
    name: 'Dr. Nadia Abbas',
    specialty: 'Dermatology',
    years: 8,
    bio: 'Dermatologist who reviews skin concerns by photo and video before deciding on an in-person visit.',
  },
] as const;
type ClinKey = (typeof CLINICIANS)[number]['key'];

/** Patients named in the Wellmora designs. Ages are as of the demo day. */
const NAMED = [
  { first: 'Maya', last: 'Thompson', age: 34, sex: 'Female', mrn: '48213', primary: 'siddiqui' },
  { first: 'Daniel', last: 'Okoye', age: 41, sex: 'Male', mrn: '48102', primary: 'raman' },
  { first: 'Elena', last: 'Petrova', age: 58, sex: 'Female', mrn: '47760', primary: 'raman' },
  { first: 'Sam', last: 'Whitfield', age: 7, sex: 'Male', mrn: '49011', primary: 'hoffmann' },
  { first: 'Hassan', last: 'Qureshi', age: 66, sex: 'Male', mrn: '46218', primary: 'siddiqui' },
  { first: 'Grace', last: 'Liu', age: 29, sex: 'Female', mrn: '49230', primary: 'hoffmann' },
  { first: 'James', last: 'Bennett', age: 52, sex: 'Male', mrn: '47391', primary: 'raman' },
  { first: 'Aisha', last: 'Khan', age: 9, sex: 'Female', mrn: '49544', primary: 'hoffmann' },
  { first: 'Luis', last: 'Prado', age: 45, sex: 'Male', mrn: '48877', primary: 'siddiqui' },
] as const;

const FIRST = ['Nora', 'Theo', 'Iris', 'Marcus', 'Leah', 'Owen', 'Zara', 'Felix', 'Hana', 'Rafael', 'Clara', 'Idris', 'Mila', 'Jonah', 'Priyanka', 'Tomas', 'Ruth', 'Kofi', 'Ingrid', 'Malik', 'Sofia', 'Ben', 'Amara', 'Victor', 'Lucia', 'Ethan', 'Yusuf', 'Freya', 'Diego', 'June', 'Arjun'];
const LAST = ['Calloway', 'Brandt', 'Mercer', 'Adeyemi', 'Lindqvist', 'Navarro', 'Ashford', 'Okafor', 'Delacroix', 'Varga', 'Holloway', 'Sato', 'Rinaldi', 'Kowalczyk', 'Fairbanks', 'Moreau', 'Ellison', 'Barros', 'Hartley', 'Nakamura', 'Quinlan', 'Osei', 'Pemberton', 'Lazaro', 'Whitcombe', 'Sorensen', 'Achebe', 'Marlowe', 'Duarte', 'Kessler', 'Fontaine'];

const REASONS: Record<ClinKey, string[]> = {
  raman: ['Follow-up visit', 'ECG review', 'Blood pressure program', 'Palpitations', 'Cholesterol review', 'Chest tightness follow-up'],
  siddiqui: ['Diabetes review', 'Blood pressure check', 'Annual physical', 'Medication review', 'Thyroid follow-up', 'Fatigue'],
  hoffmann: ['Well-child visit', 'Fever for 2 days', 'Vaccines', 'Ear pain', 'Cough and cold', 'Parent consult'],
  abbas: ['Rash review', 'Mole check', 'Acne follow-up', 'Eczema flare', 'Skin check', 'Psoriasis follow-up'],
};

/** Deterministic PRNG so every reset produces the same clinic. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MIN = 60_000;

export async function wipeDatabase(db: PrismaClient) {
  const tables = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) {
    await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
  }
}

export interface SeedResult {
  clinicId: string;
  users: Record<string, string>; // email -> userId
  clinicians: Record<ClinKey, string>;
  patients: Record<string, string>; // "Maya Thompson" -> patientId
  appointments: number;
}

export async function seedDemo(db: PrismaClient, now: Date = new Date()): Promise<SeedResult> {
  const rand = rng(20261208);
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)]!;
  const today = clinicYmd(now);
  const at = (ymd: string, h: number, m = 0) => clinicDateTime(ymd, h, m);
  const daysAgo = (n: number) => at(addDaysYmd(today, -n), 10, 0);

  await wipeDatabase(db);

  const clinic = await db.clinic.create({
    data: { name: 'Harborview Health Group', campus: 'Main campus', timezone: 'America/New_York' },
  });
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // ---- users ----
  const users: Record<string, string> = {};
  for (const a of DEMO_ACCOUNTS) {
    const u = await db.user.create({
      data: { clinicId: clinic.id, email: a.email, name: a.name, role: a.role, passwordHash },
    });
    users[a.email] = u.id;
  }

  // ---- clinicians ----
  const clinicians = {} as Record<ClinKey, string>;
  for (const c of CLINICIANS) {
    const account = DEMO_ACCOUNTS.find((a) => a.name === c.name)!;
    const row = await db.clinician.create({
      data: {
        clinicId: clinic.id,
        userId: users[account.email],
        name: c.name,
        specialty: c.specialty,
        bio: c.bio,
        yearsExperience: c.years,
      },
    });
    clinicians[c.key] = row.id;
  }

  // ---- patients ----
  const patients: Record<string, string> = {};
  const patientRows: Prisma.PatientCreateManyInput[] = [];
  /** A date of birth that makes the patient exactly `age` today. */
  const dobFor = (age: number) => {
    const d = new Date(Date.UTC(now.getUTCFullYear() - age, now.getUTCMonth(), now.getUTCDate()));
    d.setUTCDate(d.getUTCDate() - 1 - Math.floor(rand() * 300));
    return d;
  };
  let phoneN = 100;
  const phone = () => `(555) 01${String(phoneN++ % 100).padStart(2, '0')}`; // fictional range
  for (const p of NAMED) {
    const id = randomUUID();
    patients[`${p.first} ${p.last}`] = id;
    patientRows.push({
      id,
      clinicId: clinic.id,
      mrn: p.mrn,
      firstName: p.first,
      lastName: p.last,
      dob: dobFor(p.age),
      sex: p.sex,
      phone: phone(),
      email: `${p.first}.${p.last}@example.com`.toLowerCase(),
      primaryClinicianId: clinicians[p.primary],
      userId: p.first === 'Maya' ? users['maya@wellmora.demo'] : undefined,
    });
  }
  const usedMrn = new Set<string>(NAMED.map((p) => p.mrn));
  for (let i = 0; i < 31; i++) {
    const first = FIRST[i]!;
    const last = LAST[(i * 7) % LAST.length]!;
    let mrn: string;
    do mrn = String(45000 + Math.floor(rand() * 5000));
    while (usedMrn.has(mrn));
    usedMrn.add(mrn);
    const key = pick(['raman', 'siddiqui', 'hoffmann', 'abbas'] as const);
    const age = key === 'hoffmann' ? 2 + Math.floor(rand() * 14) : 19 + Math.floor(rand() * 60);
    const id = randomUUID();
    patients[`${first} ${last}`] = id;
    patientRows.push({
      id,
      clinicId: clinic.id,
      mrn,
      firstName: first,
      lastName: last,
      dob: dobFor(age),
      sex: rand() > 0.5 ? 'Female' : 'Male',
      phone: phone(),
      email: `${first}.${last}@example.org`.toLowerCase(),
      primaryClinicianId: clinicians[key],
    });
  }
  await db.patient.createMany({ data: patientRows });
  const patientIdsByClin: Record<ClinKey, string[]> = { raman: [], siddiqui: [], hoffmann: [], abbas: [] };
  for (const row of patientRows) {
    const key = (Object.keys(clinicians) as ClinKey[]).find((k) => clinicians[k] === row.primaryClinicianId)!;
    patientIdsByClin[key].push(row.id!);
  }

  // ---- appointments: 1 week back, today, 2 weeks ahead (weekdays) ----
  type Appt = Prisma.AppointmentCreateManyInput;
  const appts: Appt[] = [];
  const busy = new Map<string, Array<[number, number]>>(); // clinicianId|day -> [start,end] minutes

  const reserve = (clin: string, ymd: string, startMin: number, dur: number) => {
    const k = `${clin}|${ymd}`;
    const list = busy.get(k) ?? [];
    if (list.some(([s, e]) => startMin < e && startMin + dur > s)) return false;
    list.push([startMin, startMin + dur]);
    busy.set(k, list);
    return true;
  };

  const statusFor = (start: Date, end: Date, type: AppointmentType): Partial<Appt> => {
    if (end.getTime() <= now.getTime()) {
      const r = rand();
      if (r < 0.05) return { status: 'no_show' };
      if (r < 0.08) return { status: 'cancelled' };
      const base: Partial<Appt> = { status: 'completed', checkedInAt: new Date(start.getTime() - 8 * MIN) };
      if (type === 'video') {
        const dur = (12 + Math.floor(rand() * 14)) * 60;
        return {
          ...base,
          patientJoinedAt: new Date(start.getTime() - 3 * MIN),
          clinicianJoinedAt: start,
          callStartedAt: start,
          callEndedAt: new Date(start.getTime() + dur * 1000),
          callDurationSec: dur,
        };
      }
      return base;
    }
    if (start.getTime() <= now.getTime()) {
      return type === 'video'
        ? { status: 'in_consult', patientJoinedAt: start, clinicianJoinedAt: start, callStartedAt: start, checkedInAt: start }
        : { status: 'in_consult', checkedInAt: new Date(start.getTime() - 10 * MIN), room: `Room ${1 + Math.floor(rand() * 6)}` };
    }
    const minsAway = (start.getTime() - now.getTime()) / MIN;
    if (type === 'in_person' && minsAway <= 45 && rand() < 0.8) {
      return { status: 'checked_in', checkedInAt: new Date(now.getTime() - (3 + Math.floor(rand() * 12)) * MIN) };
    }
    if (type === 'video' && minsAway <= 10) {
      return { status: 'checked_in', checkedInAt: now, patientJoinedAt: new Date(now.getTime() - 2 * MIN) };
    }
    return { status: 'scheduled' };
  };

  const push = (o: {
    patient: string;
    clin: ClinKey;
    ymd: string;
    h: number;
    m?: number;
    dur?: number;
    type: AppointmentType;
    reason: string;
    notes?: string;
    status?: AppointmentStatus;
  }) => {
    const dur = o.dur ?? 30;
    const startMin = o.h * 60 + (o.m ?? 0);
    if (!reserve(clinicians[o.clin], o.ymd, startMin, dur)) return null;
    const startsAt = at(o.ymd, o.h, o.m ?? 0);
    const endsAt = new Date(startsAt.getTime() + dur * MIN);
    const row: Appt = {
      id: randomUUID(),
      clinicId: clinic.id,
      patientId: patients[o.patient] ?? o.patient,
      clinicianId: clinicians[o.clin],
      type: o.type,
      startsAt,
      endsAt,
      reason: o.reason,
      notes: o.notes ?? null,
      ...statusFor(startsAt, endsAt, o.type),
    };
    if (o.status) row.status = o.status;
    appts.push(row);
    return row;
  };

  // Today's named appointments from the designs.
  const isWeekday = (ymd: string) => ![0, 6].includes(weekdayOfYmd(ymd));
  push({ patient: 'Hassan Qureshi', clin: 'siddiqui', ymd: today, h: 8, m: 30, type: 'in_person', reason: 'Blood pressure check' });
  push({ patient: 'Daniel Okoye', clin: 'raman', ymd: today, h: 9, type: 'in_person', reason: 'Follow-up visit', notes: 'Cardiology follow-up. Bring last month ECG printout.' });
  push({ patient: 'Sam Whitfield', clin: 'hoffmann', ymd: today, h: 9, m: 30, type: 'in_person', reason: 'Fever for 2 days' });
  push({ patient: 'Elena Petrova', clin: 'raman', ymd: today, h: 13, dur: 60, type: 'in_person', reason: 'ECG and consult' });
  push({ patient: 'Grace Liu', clin: 'hoffmann', ymd: today, h: 14, m: 30, type: 'in_person', reason: 'Parent consult' });
  push({ patient: 'Maya Thompson', clin: 'siddiqui', ymd: today, h: 16, m: 30, dur: 20, type: 'video', reason: 'Diabetes follow-up', notes: 'Review A1c and evening walk goal.' });
  push({ patient: 'James Bennett', clin: 'raman', ymd: today, h: 16, m: 45, type: 'video', reason: 'Blood pressure program' });
  push({ patient: 'Aisha Khan', clin: 'hoffmann', ymd: today, h: 17, type: 'video', reason: 'Cough and cold' });
  push({ patient: 'Luis Prado', clin: 'siddiqui', ymd: today, h: 17, m: 15, type: 'video', reason: 'Medication review' });
  // Keep Dr. Raman's 3:00 PM free today so the "gap" card has something to offer.
  reserve(clinicians.raman, today, 15 * 60, 30);

  const patientDay = new Set<string>(appts.map((a) => `${a.patientId}|${today}`));
  for (let offset = -7; offset <= 14; offset++) {
    const ymd = addDaysYmd(today, offset);
    // Weekends stay empty, except the demo day itself: the Today screen should look like a working day.
    if (!isWeekday(ymd) && offset !== 0) continue;
    for (const c of CLINICIANS) {
      const target = offset === 0 ? 11 : 7 + Math.floor(rand() * 4);
      let placed = appts.filter((a) => a.clinicianId === clinicians[c.key] && clinicYmd(a.startsAt as Date) === ymd).length;
      let guard = 0;
      while (placed < target && guard++ < 300) {
        const slot = Math.floor(rand() * 18); // 8:00 .. 16:30
        const h = 8 + Math.floor(slot / 2);
        const m = (slot % 2) * 30;
        const type: AppointmentType = rand() < (c.key === 'abbas' ? 0.5 : 0.15) ? 'video' : 'in_person';
        const pool = rand() < 0.7 ? patientIdsByClin[c.key] : patientRows.map((p) => p.id!);
        const patientId = pool.length ? pick(pool) : pick(patientRows).id!;
        if (patientId === patients['Maya Thompson']) continue; // Maya's history is hand-written to match the designs
        if (patientDay.has(`${patientId}|${ymd}`)) continue; // one visit per patient per day
        const row = push({ patient: patientId, clin: c.key, ymd, h, m, type, reason: pick(REASONS[c.key]) });
        if (row) {
          placed++;
          patientDay.add(`${patientId}|${ymd}`);
        }
      }
    }
  }
  // Maya's next in-person visit, so the app has something under "Upcoming".
  push({ patient: 'Maya Thompson', clin: 'siddiqui', ymd: nextWeekday(addDaysYmd(today, 13)), h: 10, type: 'in_person', reason: 'Lab review' });

  await db.appointment.createMany({ data: appts });

  // Visits for completed appointments (signed notes).
  const visitNotes: Record<ClinKey, string[]> = {
    raman: ['ECG within normal limits. Continue current plan.', 'Blood pressure improving on current dose. Recheck in 6 weeks.', 'Lipids reviewed. Diet counselling given.'],
    siddiqui: ['Stable. Continue current medicines. Labs in 3 months.', 'Blood pressure controlled. Encouraged daily walks.', 'Discussed sleep and fatigue. Thyroid labs ordered.'],
    hoffmann: ['Viral illness, fluids and rest. Return if fever persists.', 'Growth on track. Vaccines up to date.', 'Mild ear infection. Watchful waiting for 48 hours.'],
    abbas: ['Mild eczema. Moisturiser twice daily and topical steroid for 1 week.', 'Mole reviewed by photo and in person, benign features.', 'Acne improving. Continue topical routine.'],
  };
  const visitRows: Prisma.VisitCreateManyInput[] = [];
  for (const a of appts) {
    if (a.status !== 'completed') continue;
    const key = (Object.keys(clinicians) as ClinKey[]).find((k) => clinicians[k] === a.clinicianId)!;
    visitRows.push({
      appointmentId: a.id,
      patientId: a.patientId,
      clinicianId: a.clinicianId,
      date: a.startsAt,
      title: a.reason,
      type: a.type,
      notes: pick(visitNotes[key]),
      signedAt: a.endsAt,
    });
  }
  // Maya's history from the patient record design.
  const maya = patients['Maya Thompson']!;
  const mayaVisits: Array<[number, string, AppointmentType, string]> = [
    [9, 'Diabetes review', 'video', 'A1c trending down. Continue metformin, add evening walk goal. Follow-up in 3 months.'],
    [93, 'Routine check-up', 'in_person', 'Blood pressure normal. Flu vaccine given. Labs ordered for fasting glucose and lipids.'],
    [191, 'Nutrition consult', 'video', 'Reviewed meal log from the patient app. Referred to dietitian group session.'],
    [271, 'New patient intake', 'in_person', 'History and baseline vitals recorded. Family history reviewed with patient.'],
  ];
  for (const [ago, title, type, notes] of mayaVisits) {
    visitRows.push({ patientId: maya, clinicianId: clinicians.siddiqui, date: daysAgo(ago), title, type, notes, signedAt: daysAgo(ago) });
  }
  await db.visit.createMany({ data: visitRows });

  // ---- vitals ----
  const vitals: Prisma.VitalCreateManyInput[] = [
    { patientId: maya, recordedAt: daysAgo(93), systolic: 121, diastolic: 78, heartRate: 74, weightKg: 70.5, source: 'clinic' },
    { patientId: maya, recordedAt: daysAgo(9), systolic: 118, diastolic: 76, heartRate: 72, weightKg: 68.4, source: 'clinic' },
    { patientId: maya, recordedAt: new Date(now.getTime() - 3 * 60 * MIN), glucose: 112, source: 'patient_app' },
  ];
  for (const row of patientRows) {
    if (row.id === maya) continue;
    vitals.push({
      patientId: row.id!,
      recordedAt: daysAgo(5 + Math.floor(rand() * 60)),
      systolic: 108 + Math.floor(rand() * 40),
      diastolic: 68 + Math.floor(rand() * 22),
      heartRate: 60 + Math.floor(rand() * 30),
      weightKg: Math.round((20 + rand() * 75) * 10) / 10,
      source: 'clinic',
    });
  }
  await db.vital.createMany({ data: vitals });

  // ---- prescriptions ----
  const mayaMetformin = await db.prescription.create({
    data: {
      patientId: maya,
      clinicianId: clinicians.siddiqui,
      drug: 'Metformin',
      dose: '500 mg',
      frequency: 'Twice daily with meals',
      schedule: ['morning', 'evening'],
      instructions: 'Take with breakfast and dinner.',
      refillsRemaining: 3,
      startDate: daysAgo(271),
    },
  });
  await db.prescription.create({
    data: {
      patientId: maya,
      clinicianId: clinicians.siddiqui,
      drug: 'Vitamin D3',
      dose: '1000 IU',
      frequency: 'Once weekly',
      schedule: ['morning'],
      instructions: 'Sundays only.',
      refillsRemaining: 1,
      active: false,
      startDate: daysAgo(191),
      endDate: daysAgo(60),
    },
  });
  // Morning dose taken at 8:05 today if it is already past then.
  const morningTaken = at(today, 8, 5);
  if (now > morningTaken) {
    await db.doseLog.create({
      data: { prescriptionId: mayaMetformin.id, patientId: maya, day: today, slot: 'morning', takenAt: morningTaken },
    });
  }

  const commonRx: Array<[ClinKey, string, string, string, string[]]> = [
    ['raman', 'Atorvastatin', '20 mg', 'Once daily at night', ['night']],
    ['raman', 'Amlodipine', '5 mg', 'Once daily', ['morning']],
    ['siddiqui', 'Lisinopril', '10 mg', 'Once daily', ['morning']],
    ['siddiqui', 'Levothyroxine', '50 mcg', 'Once daily before breakfast', ['morning']],
    ['hoffmann', 'Amoxicillin suspension', '250 mg/5 mL', 'Three times daily for 7 days', ['morning', 'midday', 'evening']],
    ['abbas', 'Hydrocortisone cream 1%', 'Thin layer', 'Twice daily for 7 days', ['morning', 'evening']],
  ];
  const rxIds: Array<{ id: string; patientId: string }> = [];
  for (const row of patientRows) {
    if (row.id === maya || rand() < 0.45) continue;
    const key = (Object.keys(clinicians) as ClinKey[]).find((k) => clinicians[k] === row.primaryClinicianId)!;
    const options = commonRx.filter((r) => r[0] === key);
    const [, drug, dose, frequency, schedule] = pick(options);
    const rx = await db.prescription.create({
      data: {
        patientId: row.id!,
        clinicianId: clinicians[key],
        drug,
        dose,
        frequency,
        schedule,
        refillsRemaining: 1 + Math.floor(rand() * 4),
        startDate: daysAgo(20 + Math.floor(rand() * 200)),
      },
    });
    rxIds.push({ id: rx.id, patientId: row.id! });
  }
  // Two refill requests from the patient app, both within policy (refills remaining).
  for (const rx of rxIds.slice(0, 2)) {
    await db.refillRequest.create({
      data: { prescriptionId: rx.id, patientId: rx.patientId, note: 'Running low, about 5 days left.', createdAt: new Date(now.getTime() - 90 * MIN) },
    });
  }

  // ---- labs ----
  const labs: Prisma.LabResultCreateManyInput[] = [
    { patientId: maya, testName: 'Hemoglobin A1c', value: '6.4', unit: '%', referenceRange: '4.0 to 5.6', flag: 'high', collectedAt: daysAgo(10), reviewedAt: daysAgo(9) },
    { patientId: maya, testName: 'LDL cholesterol', value: '138', unit: 'mg/dL', referenceRange: 'under 100', flag: 'high', collectedAt: daysAgo(10), reviewedAt: daysAgo(9) },
    { patientId: maya, testName: 'Fasting glucose', value: '104', unit: 'mg/dL', referenceRange: '70 to 99', flag: 'high', collectedAt: daysAgo(10), reviewedAt: daysAgo(9) },
    { patientId: maya, testName: 'eGFR', value: '96', unit: 'mL/min/1.73m²', referenceRange: 'over 60', flag: 'normal', collectedAt: daysAgo(10), reviewedAt: daysAgo(9) },
    { patientId: maya, testName: 'Hemoglobin A1c', value: '6.9', unit: '%', referenceRange: '4.0 to 5.6', flag: 'high', collectedAt: daysAgo(95), reviewedAt: daysAgo(93) },
  ];
  const flagged: Array<[string, string, string, string, LabFlag]> = [
    ['Potassium', '5.9', 'mmol/L', '3.5 to 5.1', 'critical'],
    ['Troponin I', '0.06', 'ng/mL', 'under 0.04', 'high'],
    ['TSH', '7.8', 'mIU/L', '0.4 to 4.0', 'high'],
    ['White blood cells', '14.2', '10^9/L', '4.0 to 11.0', 'high'],
    ['Creatinine', '1.6', 'mg/dL', '0.6 to 1.2', 'high'],
  ];
  const flaggedPatients = ['Hassan Qureshi', 'Elena Petrova', 'Luis Prado', 'Sam Whitfield', 'James Bennett'];
  flagged.forEach(([testName, value, unit, referenceRange, flag], i) => {
    labs.push({
      patientId: patients[flaggedPatients[i]!]!,
      testName,
      value,
      unit,
      referenceRange,
      flag,
      collectedAt: at(today, 7, 10 + i * 6) < now ? at(today, 7, 10 + i * 6) : new Date(now.getTime() - (60 + i * 7) * MIN),
    });
  });
  for (const row of patientRows) {
    if (row.id === maya) continue;
    labs.push({
      patientId: row.id!,
      testName: pick(['Complete blood count', 'Basic metabolic panel', 'Lipid panel', 'Vitamin D']),
      value: 'Within range',
      unit: '',
      referenceRange: 'See report',
      flag: 'normal',
      collectedAt: daysAgo(14 + Math.floor(rand() * 90)),
      reviewedAt: daysAgo(10),
    });
  }
  await db.labResult.createMany({ data: labs });

  // ---- documents ----
  await db.document.createMany({
    data: [
      { patientId: maya, title: 'Visit summary - Diabetes review', kind: 'Visit summary', sizeKb: 84, createdAt: daysAgo(9) },
      { patientId: maya, title: 'Lab report - A1c, lipids, glucose', kind: 'Lab report', sizeKb: 142, createdAt: daysAgo(10) },
      { patientId: maya, title: 'Dietitian referral letter', kind: 'Referral', sizeKb: 56, createdAt: daysAgo(191) },
      { patientId: maya, title: 'Immunisation record - flu vaccine', kind: 'Immunisation', sizeKb: 38, createdAt: daysAgo(93) },
      { patientId: patients['Daniel Okoye']!, title: 'ECG tracing', kind: 'Imaging', sizeKb: 512, createdAt: daysAgo(30) },
    ],
  });

  // ---- messages ----
  await db.message.createMany({
    data: [
      { patientId: maya, fromPatient: true, senderName: 'Maya Thompson', senderUserId: users['maya@wellmora.demo'], body: 'Hi, should I keep taking metformin on the day of my blood test?', createdAt: daysAgo(11) },
      { patientId: maya, fromPatient: false, senderName: 'Dr. Omar Siddiqui', senderUserId: users['dr.siddiqui@wellmora.demo'], body: 'Yes, take it as usual. Just fast from midnight before the test.', createdAt: new Date(daysAgo(11).getTime() + 95 * MIN) },
      { patientId: maya, fromPatient: false, senderName: 'Dr. Omar Siddiqui', senderUserId: users['dr.siddiqui@wellmora.demo'], body: 'Your results are in. A1c came down to 6.4%. We will go over them at your video visit.', createdAt: daysAgo(9) },
    ],
  });

  // ---- waitlist for Dr. Raman's gap ----
  await db.waitlistEntry.createMany({
    data: [
      { patientId: patientRows[NAMED.length]!.id!, clinicianId: clinicians.raman, note: 'Wants an earlier ECG review.' },
      { patientId: patientRows[NAMED.length + 1]!.id!, clinicianId: clinicians.raman, note: 'Flexible any afternoon.' },
    ],
  });

  return { clinicId: clinic.id, users, clinicians, patients, appointments: appts.length };
}

function nextWeekday(ymd: string) {
  let d = ymd;
  while ([0, 6].includes(weekdayOfYmd(d))) d = addDaysYmd(d, 1);
  return d;
}
