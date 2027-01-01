import { test, expect, type Page } from '@playwright/test';

const url = '/?renderer=canvas&lang=en';
const errors = new WeakMap<Page, string[]>();
test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
test.beforeEach(({ page }) => {
  const failures: string[] = [];
  errors.set(page, failures);
  page.on('pageerror', (error) => failures.push(error.message));
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap();

test('denied fullscreen shows the rotate gate once and the portrait escape starts play', async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLElement.prototype.requestFullscreen = () =>
      Promise.reject(new Error('fullscreen denied'));
  });
  await page.goto(url);
  await tap(page, 'New Game');
  await tap(page, 'Play Chapter 1');
  const gate = page.getByRole('dialog', { name: 'Rotate for the full game' });
  await expect(gate).toBeVisible();
  await tap(page, 'Play in portrait');
  await expect(gate).toHaveCount(0);
  await tap(page, 'Skip opening');
  await expect(page.locator('.khadok-touch button')).toHaveCount(5);
});

test('unsupported fullscreen (no API) also gates, and rotating dismisses it', async ({ page }) => {
  await page.addInitScript(() => {
    // Simulating iPhone Safari without element fullscreen.
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto(url);
  await tap(page, 'New Game');
  await tap(page, 'Play Chapter 1');
  const gate = page.getByRole('dialog', { name: 'Rotate for the full game' });
  await expect(gate).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(gate).toHaveCount(0);
  await tap(page, 'Skip opening');
  await expect(page.locator('.khadok-touch button')).toHaveCount(5);
});

test('Back pauses, resume re-arms Back, and return to menu leaves no stale guard', async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLElement.prototype.requestFullscreen = () =>
      Promise.reject(new Error('fullscreen denied'));
  });
  await page.goto(url);
  await tap(page, 'New Game');
  await tap(page, 'Play Chapter 1');
  await tap(page, 'Play in portrait');
  await tap(page, 'Skip opening');
  await expect(page.locator('.khadok-touch button')).toHaveCount(5);

  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await tap(page, 'Resume');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toHaveCount(0);

  // Regression: Back after resume must pause again, not exit the game.
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  expect(page.url()).toContain('renderer=canvas');

  await tap(page, 'Return to main menu');
  await expect(page.getByRole('button', { name: 'New Game', exact: true })).toBeVisible();
  // Guard consumed on menu return: one Back now leaves the game page
  // instead of popping stale guard entries.
  await page.goBack();
  await expect.poll(() => page.url()).not.toContain('renderer=canvas');
});
