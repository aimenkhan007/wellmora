import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PATIENT_APP, STAFF, patientLogin, staffLogin } from './helpers';

/** Automated WCAG 2.1 A/AA checks (axe-core). They catch a subset of issues, not all of them. */
async function audit(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const summary = violations.flatMap((v) => v.nodes.map((n) => `${label}: ${v.id} (${v.impact}): ${n.target.join(" ")} :: ${n.html.slice(0, 160)} :: ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 200)}`));
  expect(summary, summary.join('\n')).toEqual([]);
}

test('staff app screens have no axe violations', async ({ page }) => {
  await page.goto(`${STAFF}/login`);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await audit(page, 'login');
  await staffLogin(page, 'dr.siddiqui@wellmora.demo');
  for (const path of ['/', '/schedule', '/patients', '/labs', '/telehealth']) {
    await page.goto(`${STAFF}${path}`);
    await page.waitForLoadState('networkidle');
    await audit(page, path);
  }
});

test('patient app screens have no axe violations', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PATIENT_APP);
  await expect(page.getByTestId('submit')).toBeVisible();
  await audit(page, 'patient login');
  await patientLogin(page, 'maya@wellmora.demo');
  await expect(page.getByText('Medications today')).toBeVisible();
  await audit(page, 'patient home');
  for (const path of ['/book', '/records', '/messages']) {
    await page.goto(`${PATIENT_APP}${path}`);
    await page.waitForLoadState('networkidle');
    await audit(page, `patient ${path}`);
  }
});

test('website has no axe violations', async ({ page }) => {
  test.skip(!process.env.E2E_SITE_URL && !(await fetch('http://localhost:4321').then((r) => r.ok).catch(() => false)), 'website preview not running');
  await page.goto(process.env.E2E_SITE_URL ?? 'http://localhost:4321');
  await page.waitForLoadState('networkidle');
  await audit(page, 'website');
});
