/** Brand and honesty strings. Every surface must show DEMO_LABEL. */
export const BRAND = 'Wellmora';
export const CLINIC_NAME = 'Harborview Health Group';
export const DEMO_LABEL = 'Demo clinic, fictional brand';
export const DEMO_DATA_LABEL = 'Demo clinic, fictional data';
export const PRIVACY_LINE =
  'Privacy-minded design: role-based access, audit log, encryption in transit and at rest.';
export const ATTRIBUTION =
  'Independent demo inspired by a hospital system I delivered with a team. I built the internal software, the website and all UI/UX of the original; the patient app was built by my agency colleagues.';
export const AUTHOR = 'Aimen Khan';

/** All clinic times are shown in the clinic's time zone, whatever the viewer's device says. */
export const CLINIC_TZ = 'America/New_York';

/** Clinic opening hours used for slot generation (clinic local time). */
export const CLINIC_DAY_START_HOUR = 8;
export const CLINIC_DAY_END_HOUR = 18;
export const SLOT_MINUTES = 30;

/** Header staff must send with a reason when reading a patient record. */
export const ACCESS_REASON_HEADER = 'x-access-reason';

export const ACCESS_REASONS = [
  'Scheduled visit',
  'Front desk check-in',
  'Result review',
  'Prescription or refill',
  'Care coordination',
  'Patient request',
] as const;

/** Reminder offsets in minutes before the appointment start. */
export const REMINDER_OFFSETS_MIN = [24 * 60, 60] as const;

/** A room token can be issued from this many minutes before the start (unless demo mode relaxes it). */
export const JOIN_EARLY_MINUTES = 10;
