import { expect, test } from '@playwright/test';
import { API, PATIENT_APP, STAFF, apiCall, patientLogin, staffLogin } from './helpers';

/**
 * Two real browsers complete a WebRTC handshake through the API's signalling server:
 * the patient waits, the clinician admits, both reach "Connected", and a shared note arrives.
 * Chromium's fake camera and microphone stand in for real devices.
 */
test('clinician and patient complete a video handshake', async ({ browser }) => {
  // A fresh patient account books a video visit that starts now, so the waiting room is open at any hour.
  const email = `e2e-${Date.now()}@example.com`;
  const reg = await fetch(`${API}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client': 'mobile' },
    body: JSON.stringify({ email, password: 'e2e-password-123', firstName: 'Robin', lastName: 'Testwell', dob: '1990-04-21' }),
  });
  expect(reg.status).toBe(201);
  const { accessToken } = (await reg.json()) as { accessToken: string };
  const { clinicians } = await apiCall<{ clinicians: Array<{ id: string; name: string }> }>(accessToken, '/clinicians');

  let appt: { id: string; clinician: { name: string } } | null = null;
  for (const c of clinicians) {
    try {
      ({ appointment: appt } = await apiCall(accessToken, '/appointments', {
        method: 'POST',
        body: { clinicianId: c.id, type: 'video', startsAt: new Date().toISOString(), durationMin: 20, reason: 'E2E video check' },
      }));
      break;
    } catch {
      /* that clinician is busy right now; try the next */
    }
  }
  expect(appt, 'some clinician should be free right now').not.toBeNull();
  const lastName = appt!.clinician.name.split(' ').pop()!.toLowerCase();

  const patient = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await patientLogin(patient, email, 'e2e-password-123');
  await expect(patient.getByTestId('join-waiting-room')).toBeVisible();
  await patient.goto(`${PATIENT_APP}/video/${appt!.id}`);
  await expect(patient.getByTestId('video-status')).toHaveText('In the waiting room');

  const doctor = await (await browser.newContext()).newPage();
  await staffLogin(doctor, `dr.${lastName}@wellmora.demo`);
  await doctor.goto(`${STAFF}/telehealth/${appt!.id}`);
  await doctor.getByRole('button', { name: 'Admit Robin' }).click();

  await expect(doctor.getByTestId('call-status')).toContainText('Connected', { timeout: 30_000 });
  await expect(patient.getByTestId('video-status')).toContainText('Connected', { timeout: 30_000 });
  // Media actually flows: the patient's remote <video> has frames.
  await expect.poll(() => patient.evaluate(() => (document.querySelector('[data-testid="remote-video"] video, video[data-testid="remote-video"]') as HTMLVideoElement | null)?.videoWidth ?? 0)).toBeGreaterThan(0);

  await doctor.getByPlaceholder('Share a note…').fill('Your A1c came down. Keep up the evening walks.');
  await doctor.getByRole('button', { name: 'Send note' }).click();
  await expect(patient.getByTestId('shared-note')).toHaveText('Your A1c came down. Keep up the evening walks.');
});
