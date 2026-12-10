/** Static content for the marketing site. Clinicians mirror the demo seed; all are fictional. */
export const API_URL = (import.meta.env.PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
export const APP_URL = (import.meta.env.PUBLIC_PATIENT_APP_URL || 'http://localhost:8081').replace(/\/$/, '');

export interface SiteClinician {
  id: string;
  name: string;
  initials: string;
  specialty: string;
  yearsExperience: number;
  nextVideoOpening?: string | null;
}

export const CLINICIANS: SiteClinician[] = [
  { id: 'raman', name: 'Dr. Priya Raman', initials: 'PR', specialty: 'Cardiology', yearsExperience: 14 },
  { id: 'siddiqui', name: 'Dr. Omar Siddiqui', initials: 'OS', specialty: 'Internal medicine', yearsExperience: 11 },
  { id: 'hoffmann', name: 'Dr. Lena Hoffmann', initials: 'LH', specialty: 'Pediatrics', yearsExperience: 9 },
  { id: 'abbas', name: 'Dr. Nadia Abbas', initials: 'NA', specialty: 'Dermatology', yearsExperience: 8 },
];

export const SERVICES = [
  { icon: 'heart', title: 'Primary care', body: 'Check-ups, chronic condition management and preventive care with a doctor who knows your history.', mode: 'In person and video' },
  { icon: 'activity', title: 'Cardiology', body: 'ECG, blood pressure programs and heart health follow-ups.', mode: 'In person and video' },
  { icon: 'user', title: 'Pediatrics', body: 'Well-child visits, vaccines and quick video checks for common illnesses.', mode: 'In person and video' },
  { icon: 'flask', title: 'Lab and imaging', body: 'Book blood tests and scans, and see results in the app as soon as they are signed.', mode: 'In person' },
  { icon: 'pill', title: 'Pharmacy', body: 'Request refills and track pickup or delivery from your phone.', mode: 'App and in person' },
  { icon: 'smile', title: 'Dermatology', body: 'Skin concerns reviewed by photo and video before deciding if you need to come in.', mode: 'Mostly video' },
] as const;

export const STEPS = [
  { title: 'Book online or in the app', body: 'Pick a clinician and a time. Pre-visit questions take two minutes.' },
  { title: 'Get a reminder', body: 'Push and SMS reminders arrive the day before and one hour before.' },
  { title: 'Join the waiting room', body: 'Test your camera, then wait. Your clinician admits you when ready.' },
  { title: 'Receive your summary', body: 'Notes, prescriptions and follow-up steps appear in your records.' },
];

export const FAQ = [
  {
    q: 'Which visits can be done by video?',
    a: 'Follow-ups, medication reviews, skin checks, test result reviews and many first visits for common illnesses. If your clinician needs to examine you, they will book an in-person visit.',
  },
  {
    q: 'What do I need for a video visit?',
    a: 'A phone with the Wellmora app, or a computer with a recent browser, a camera and a microphone. Join from a quiet, private place a few minutes early.',
  },
  {
    q: 'How is my information protected?',
    a: 'Privacy-minded design: role-based access, audit log, encryption in transit and at rest. Staff record a reason before opening a record, and every view is logged. Video is peer to peer where possible and is not recorded.',
  },
  {
    q: 'Can I get prescriptions and results online?',
    a: 'Yes. Prescriptions and lab results appear in your records once your clinician signs them, and you can request a refill from the app.',
  },
];
