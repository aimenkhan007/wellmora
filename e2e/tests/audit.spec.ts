import { expect, test } from '@playwright/test';
import { STAFF, apiCall, apiLogin, staffLogin } from './helpers';

test('a doctor opens a record with a reason and the audit log shows it', async ({ browser }) => {
  const admin = await apiLogin('admin@wellmora.demo');
  const { patients } = await apiCall<{ patients: Array<{ id: string; name: string }> }>(admin, '/patients?q=Hassan', { reason: 'Care coordination' });
  const hassan = patients.find((p) => p.name === 'Hassan Qureshi')!;

  const doctor = await (await browser.newContext()).newPage();
  await staffLogin(doctor, 'dr.siddiqui@wellmora.demo');
  await doctor.goto(`${STAFF}/patients/${hassan.id}`);
  const dialog = doctor.getByRole('dialog', { name: 'Reason for opening this record' });
  await dialog.getByRole('radio', { name: 'Result review' }).check();
  await dialog.getByRole('button', { name: 'Open record' }).click();
  await expect(doctor.getByRole('heading', { name: 'Hassan Qureshi' })).toBeVisible();

  const page = await (await browser.newContext()).newPage();
  await staffLogin(page, 'admin@wellmora.demo');
  await page.goto(`${STAFF}/settings`);
  const row = page.getByTestId('audit-table').getByRole('row').filter({ hasText: 'Dr. Omar Siddiqui' }).filter({ hasText: hassan.id.slice(0, 8) }).filter({ hasText: 'Result review' });
  await expect(row.first()).toBeVisible();
  await expect(row.first()).toContainText('patient');
});
