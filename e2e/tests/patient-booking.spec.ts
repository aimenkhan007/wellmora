import { expect, test } from '@playwright/test';
import { PATIENT_APP, patientLogin } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

test('a patient books a video visit in the app web preview', async ({ page }) => {
  await patientLogin(page, 'maya@wellmora.demo');
  await expect(page.getByText('Medications today')).toBeVisible();

  await page.goto(`${PATIENT_APP}/book`);
  await expect(page.getByRole('tab', { name: 'Video visit' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('radio', { name: /Dr\. Nadia Abbas/ }).click();
  // The last date chip is about two weeks out, so it has open times.
  const chips = page.getByRole('radiogroup', { name: 'Choose a day' }).getByRole('radio');
  await chips.last().click();
  const slot = page.locator('[data-testid^="slot-"]').first();
  await expect(slot).toBeVisible();
  const time = (await slot.textContent())!.trim();
  await slot.click();
  await expect(page.getByText(`Video visit with Dr. Nadia Abbas · ${time}`)).toBeVisible();
  await page.getByTestId('confirm-booking').click();
  await expect(page.getByTestId('booking-confirmation')).toContainText(`Video visit with Dr. Nadia Abbas`);
  await expect(page.getByTestId('booking-confirmation')).toContainText(time);
});
