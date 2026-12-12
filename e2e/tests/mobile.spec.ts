import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PATIENT_APP, STAFF, apiCall, apiLogin, patientLogin, staffLogin } from './helpers';

/**
 * Mobile layout checks at phone widths (320 is the narrowest supported; 360 and 390 are common phones):
 * no horizontal page scroll, menus and drawers open and close, and every visible tap target is at least 44x44 CSS px.
 */
const SITE = process.env.E2E_SITE_URL ?? 'http://localhost:4321';
const WIDTHS = [320, 360, 390] as const;
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);

/** Fails with a list of what overflows the viewport or is too small to tap. */
async function expectMobileFriendly(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const selector = [
      'a[href]',
      'button',
      'input:not([type=hidden])',
      'select',
      'textarea',
      'summary',
      '[role=button]',
      '[role=tab]',
      '[role=checkbox]',
      '[role=radio]',
      '[role=link]',
    ].join(',');
    const small: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      if (el.closest('[aria-hidden=true]') || (el as HTMLButtonElement).disabled) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      let rect = el.getBoundingClientRect();
      // Visually hidden (sr-only skip link until focused) or not rendered.
      if (rect.width <= 1 || rect.height <= 1) continue;
      // A radio or checkbox inside a label: the whole label row is the tap target.
      const label = el.closest('label');
      if ((el as HTMLInputElement).type === 'radio' || (el as HTMLInputElement).type === 'checkbox') {
        if (label) rect = label.getBoundingClientRect();
      }
      // Nested interactive content counts once, through its outer target.
      if (el.parentElement?.closest(selector) && el.tagName !== 'INPUT') continue;
      if (rect.width < 43.5 || rect.height < 43.5) {
        const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
        small.push(`${el.tagName.toLowerCase()} "${text}" ${Math.round(rect.width)}x${Math.round(rect.height)}`);
      }
    }
    return { vw, scrollWidth, small };
  });
  expect(r.scrollWidth, `${label}: page is ${r.scrollWidth}px wide on a ${r.vw}px screen`).toBeLessThanOrEqual(r.vw);
  expect(r.small, `${label}: tap targets under 44x44\n${r.small.join('\n')}`).toEqual([]);
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(300);
}

test.describe('staff app on phones', () => {
  test.use({ isMobile: true, hasTouch: true });

  for (const width of WIDTHS) {
    test(`every page fits ${width}px with 44px tap targets`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${STAFF}/login`);
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
      await settle(page);
      await expectMobileFriendly(page, 'login');

      const admin = await apiLogin('admin@wellmora.demo');
      const maya = (await apiCall(admin, '/patients?q=Maya', { reason: 'Care coordination' })).patients.find((p: { name: string }) => p.name === 'Maya Thompson');
      const video = (await apiCall(admin, `/appointments?date=${ymd(new Date())}&type=video`)).appointments.find((a: { status: string }) =>
        ['scheduled', 'checked_in'].includes(a.status),
      );

      await staffLogin(page, 'admin@wellmora.demo');
      // The access reason is remembered per patient for the session, so the record opens straight away.
      await page.evaluate((id) => sessionStorage.setItem(`wm-reason:${id}`, 'Care coordination'), maya.id);
      const paths = ['/', '/schedule', '/patients', '/labs', '/pharmacy', '/telehealth', '/billing', '/reports', '/settings', `/patients/${maya.id}`];
      if (video) paths.push(`/telehealth/${video.id}`);
      for (const path of paths) {
        await page.goto(`${STAFF}${path}`);
        await expect(page.getByTestId('menu-button')).toBeVisible();
        await settle(page);
        await expectMobileFriendly(page, path);
      }
    });
  }

  test('menu button opens a focus-trapped drawer that Escape closes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await staffLogin(page, 'frontdesk@wellmora.demo');
    const button = page.getByTestId('menu-button');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    // The desktop sidebar is hidden below 1024px.
    await expect(page.locator('aside')).toBeHidden();

    await button.click();
    const drawer = page.getByTestId('nav-drawer');
    await expect(drawer).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      expect(await drawer.evaluate((d) => d.contains(document.activeElement)), 'focus stays in the drawer').toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();

    // Choosing a link navigates and closes the drawer.
    await button.click();
    await drawer.getByRole('link', { name: 'Schedule' }).click();
    await expect(page).toHaveURL(/\/schedule/);
    await expect(drawer).toBeHidden();
  });

  test('schedule shows one clinician at a time and a bottom sheet', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await staffLogin(page, 'admin@wellmora.demo');
    await page.goto(`${STAFF}/schedule`);
    const switcher = page.getByTestId('clinician-switcher');
    await expect(switcher).toBeVisible();
    const chips = switcher.getByRole('button');
    expect(await chips.count()).toBeGreaterThan(1);

    // Pick each clinician in turn; only that clinician's column is shown.
    for (let i = 0; i < (await chips.count()); i++) {
      await chips.nth(i).click();
      await expect(chips.nth(i)).toHaveAttribute('aria-pressed', 'true');
      const name = (await chips.nth(i).textContent())!.trim();
      await expect(page.getByLabel(new RegExp(`^${name} on `))).toBeVisible();
      await expect(page.locator('[aria-label$=" on "], [aria-label*=" on "]').filter({ visible: true })).toHaveCount(1);
    }

    // Find a clinician with an appointment on the shown day and open it.
    let block = page.locator('button[aria-pressed]').filter({ hasText: /AM|PM/ }).filter({ visible: true }).first();
    for (let i = 0; i < (await chips.count()) && !(await block.isVisible().catch(() => false)); i++) {
      await chips.nth(i).click();
      block = page.locator('button[aria-pressed]').filter({ hasText: /AM|PM/ }).filter({ visible: true }).first();
    }
    test.skip(!(await block.isVisible().catch(() => false)), 'no appointments on the shown day');
    await block.click();
    const sheet = page.getByTestId('appointment-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Selected appointment')).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(Math.round(box.y + box.height), 'sheet sits on the bottom edge').toBe(844);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  test('video room keeps End visit on screen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const admin = await apiLogin('admin@wellmora.demo');
    const video = (await apiCall(admin, `/appointments?date=${ymd(new Date())}&type=video`)).appointments.find((a: { status: string }) =>
      ['scheduled', 'checked_in'].includes(a.status),
    );
    test.skip(!video, 'no open video visit today');
    await staffLogin(page, 'admin@wellmora.demo');
    await page.goto(`${STAFF}/telehealth/${video.id}`);
    const end = page.getByRole('button', { name: 'End visit' });
    await expect(end).toBeVisible();
    await expect(end).toBeInViewport();
    const box = (await end.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  });
});

test.describe('patient app on phones', () => {
  test.use({ isMobile: true, hasTouch: true });

  for (const width of WIDTHS) {
    test(`every screen fits ${width}px with 44px tap targets`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(PATIENT_APP);
      await expect(page.getByTestId('submit')).toBeVisible();
      await settle(page);
      await expectMobileFriendly(page, 'patient login');

      const token = await apiLogin('maya@wellmora.demo');
      const video = (await apiCall(token, '/appointments')).appointments.find(
        (a: { type: string; status: string }) => a.type === 'video' && ['scheduled', 'checked_in'].includes(a.status),
      );

      await patientLogin(page, 'maya@wellmora.demo');
      await expect(page.getByText('Medications today')).toBeVisible();
      await settle(page);
      await expectMobileFriendly(page, 'patient home');
      const paths = ['/visits', '/records', '/messages', '/book'];
      if (video) paths.push(`/video/${video.id}`);
      for (const path of paths) {
        await page.goto(`${PATIENT_APP}${path}`);
        await settle(page);
        await page.waitForTimeout(700);
        await expectMobileFriendly(page, `patient ${path}`);
      }
    });
  }

  test('fills a phone screen and shows a 390px phone frame on wide screens', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(PATIENT_APP);
    await expect(page.getByTestId('submit')).toBeVisible();
    expect(await page.locator('#root').evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(390);
    const meta = await page.locator('meta[name=viewport]').getAttribute('content');
    expect(meta).toContain('width=device-width');
    expect(meta).toContain('viewport-fit=cover');

    await page.setViewportSize({ width: 1280, height: 900 });
    const frame = await page.locator('#root').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { width: Math.round(r.width), center: Math.round(r.left + r.width / 2), border: getComputedStyle(el).borderTopWidth };
    });
    expect(frame.width).toBe(410); // 390px screen plus a 10px frame on each side
    expect(frame.center).toBe(640);
    expect(frame.border).toBe('10px');
  });

  test('tab bar does not cover the end of a scrolled screen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await patientLogin(page, 'maya@wellmora.demo');
    await expect(page.getByText('Medications today')).toBeVisible();
    const banner = page.getByText('Demo clinic, fictional data').last();
    await banner.scrollIntoViewIfNeeded();
    const tabBar = page.getByRole('tab', { name: /Home/ }).first();
    const bannerBox = (await banner.boundingBox())!;
    const tabBox = (await tabBar.boundingBox())!;
    expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(tabBox.y);
  });
});

test.describe('website on phones', () => {
  test.use({ isMobile: true, hasTouch: true });
  test.beforeEach(async () => {
    test.skip(!(await fetch(SITE).then((r) => r.ok).catch(() => false)), 'website not running');
  });

  for (const width of WIDTHS) {
    test(`pages fit ${width}px with 44px tap targets`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ['/', '/this-page-does-not-exist']) {
        await page.goto(`${SITE}${path}`);
        await settle(page);
        await expectMobileFriendly(page, `site ${path}`);
      }
    });
  }

  test('nav collapses to a menu button with an accessible dropdown', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SITE);
    const button = page.getByTestId('menu-button');
    const menu = page.getByTestId('mobile-menu');
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toBeHidden();

    await button.click();
    await expect(menu).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByRole('link')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();

    await button.click();
    await menu.getByRole('link', { name: 'Doctors' }).click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/#doctors$/);

    // Desktop keeps the inline links and has no menu button.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(button).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Services' })).toBeVisible();
  });
});

async function axe(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const summary = violations.flatMap((v) => v.nodes.map((n) => `${label}: ${v.id} (${v.impact}): ${n.target.join(' ')}`));
  expect(summary, summary.join('\n')).toEqual([]);
}

test.describe('axe checks at phone width', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

  test('staff app, with the drawer and the schedule sheet open', async ({ page }) => {
    await staffLogin(page, 'admin@wellmora.demo');
    for (const path of ['/', '/schedule', '/patients', '/labs', '/settings']) {
      await page.goto(`${STAFF}${path}`);
      await settle(page);
      await axe(page, path);
    }
    await page.getByTestId('menu-button').click();
    await expect(page.getByTestId('nav-drawer')).toBeVisible();
    await axe(page, 'drawer open');
    await page.keyboard.press('Escape');
    await page.goto(`${STAFF}/schedule`);
    const block = page.locator('button[aria-pressed]').filter({ hasText: /AM|PM/ }).filter({ visible: true }).first();
    if (await block.isVisible().catch(() => false)) {
      await block.click();
      await expect(page.getByTestId('appointment-sheet')).toBeVisible();
      await axe(page, 'schedule sheet open');
    }
  });

  test('patient app', async ({ page }) => {
    await patientLogin(page, 'maya@wellmora.demo');
    await expect(page.getByText('Medications today')).toBeVisible();
    await axe(page, 'patient home');
    for (const path of ['/visits', '/records', '/book']) {
      await page.goto(`${PATIENT_APP}${path}`);
      await settle(page);
      await axe(page, `patient ${path}`);
    }
  });

  test('website, with the menu open', async ({ page }) => {
    test.skip(!(await fetch(SITE).then((r) => r.ok).catch(() => false)), 'website not running');
    await page.goto(SITE);
    await settle(page);
    await axe(page, 'site');
    await page.getByTestId('menu-button').click();
    await expect(page.getByTestId('mobile-menu')).toBeVisible();
    await axe(page, 'site menu open');
  });
});
