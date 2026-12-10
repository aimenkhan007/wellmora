import { describe, expect, it } from 'vitest';
import { addDaysYmd, ageFromDob, clinicDateTime, clinicYmd, formatTime, initialsOf, mondayOf } from './time';
import { CreateAppointmentBody, UpdateAppointmentBody } from './schemas';

describe('time helpers', () => {
  it('builds clinic-local times in winter and summer', () => {
    expect(clinicDateTime('2026-12-08', 9, 0).toISOString()).toBe('2026-12-08T14:00:00.000Z'); // EST
    expect(clinicDateTime('2026-07-08', 9, 0).toISOString()).toBe('2026-07-08T13:00:00.000Z'); // EDT
  });

  it('formats in clinic time zone', () => {
    expect(formatTime('2026-12-08T21:30:00.000Z')).toBe('4:30 PM');
    expect(clinicYmd('2026-12-09T03:00:00.000Z')).toBe('2026-12-08');
  });

  it('handles day math', () => {
    expect(addDaysYmd('2026-12-31', 1)).toBe('2027-01-01');
    expect(mondayOf('2026-12-10')).toBe('2026-12-07');
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
  });

  it('derives initials and age', () => {
    expect(initialsOf('Dr. Omar Siddiqui')).toBe('OS');
    expect(ageFromDob('1992-06-01', new Date('2026-12-08'))).toBe(34);
  });
});

describe('schemas', () => {
  it('rejects a reschedule without a time', () => {
    expect(UpdateAppointmentBody.safeParse({ action: 'reschedule' }).success).toBe(false);
  });
  it('defaults appointment duration to 30 minutes', () => {
    const parsed = CreateAppointmentBody.parse({
      clinicianId: 'c1',
      type: 'video',
      startsAt: '2026-12-10T15:00:00.000Z',
      reason: 'Follow-up',
    });
    expect(parsed.durationMin).toBe(30);
  });
});
