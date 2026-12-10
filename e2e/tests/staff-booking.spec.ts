import { expect, test, type Page } from '@playwright/test';
import { STAFF, apiCall, apiLogin, staffLogin, workdayAhead } from './helpers';

async function openNewAppointment(page: Page, opts: { patient: string; clinician: string; date: string; reason: string }) {
  await page.goto(STAFF);
  await page.getByRole('button', { name: 'New appointment' }).click();
  const dialog = page.getByRole('dialog', { name: 'New appointment' });
  await dialog.getByRole('combobox', { name: 'Search patients by name or MRN' }).fill(opts.patient);
  await dialog.getByRole('option').filter({ hasText: opts.patient }).first().click();
  await dialog.getByLabel('Clinician').selectOption({ label: opts.clinician });
  await dialog.getByLabel('Date').fill(opts.date);
  await dialog.getByLabel('Reason').fill(opts.reason);
  return dialog;
}

test('front desk books an appointment and it appears on the schedule', async ({ page }) => {
  const date = workdayAhead(6);
  await staffLogin(page, 'frontdesk@wellmora.demo');
  const dialog = await openNewAppointment(page, { patient: 'Grace Liu', clinician: 'Dr. Lena Hoffmann · Pediatrics', date, reason: 'E2E follow-up' });

  const slot = dialog.locator('fieldset').filter({ hasText: 'Time' }).getByRole('button').first();
  const slotLabel = (await slot.textContent())!.trim();
  await slot.click();
  await dialog.getByRole('button', { name: 'Book appointment' }).click();
  await expect(dialog).toBeHidden();

  // The API now has it, at the chosen time.
  const token = await apiLogin('frontdesk@wellmora.demo');
  const { appointments } = await apiCall<{ appointments: Array<{ reason: string; patient: { name: string } }> }>(token, `/appointments?date=${date}`, { reason: 'Front desk check-in' });
  expect(appointments.some((a) => a.reason === 'E2E follow-up' && a.patient.name === 'Grace Liu')).toBe(true);

  // And the schedule shows it for that day.
  await page.goto(`${STAFF}/schedule?date=${date}`);
  await expect(page.getByRole('button', { name: new RegExp(`Grace Liu.*${slotLabel}`) }).first()).toBeVisible();
});

test('a double booking is rejected when two people pick the same slot', async ({ browser }) => {
  const date = workdayAhead(7);
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await staffLogin(a, 'frontdesk@wellmora.demo');
  await staffLogin(b, 'admin@wellmora.demo');

  const da = await openNewAppointment(a, { patient: 'Daniel Okoye', clinician: 'Dr. Priya Raman · Cardiology', date, reason: 'E2E race A' });
  const db = await openNewAppointment(b, { patient: 'Elena Petrova', clinician: 'Dr. Priya Raman · Cardiology', date, reason: 'E2E race B' });
  const slotA = da.locator('fieldset').filter({ hasText: 'Time' }).getByRole('button').first();
  const label = (await slotA.textContent())!.trim();
  await slotA.click();
  await db.locator('fieldset').filter({ hasText: 'Time' }).getByRole('button', { name: label, exact: true }).click();

  await da.getByRole('button', { name: 'Book appointment' }).click();
  await expect(da).toBeHidden();
  await db.getByRole('button', { name: 'Book appointment' }).click();
  await expect(db.getByRole('alert')).toContainText('Someone just booked that time');

  // Only one appointment exists at that time for Dr. Raman.
  const token = await apiLogin('admin@wellmora.demo');
  const { appointments } = await apiCall<{ appointments: Array<{ reason: string }> }>(token, `/appointments?date=${date}`, { reason: 'Care coordination' });
  expect(appointments.filter((x) => x.reason.startsWith('E2E race')).map((x) => x.reason)).toEqual(['E2E race A']);
});
