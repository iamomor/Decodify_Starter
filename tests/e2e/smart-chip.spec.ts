import { test, expect, type Page } from '@playwright/test';
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
async function start(page: Page, lang = 'en') {
  await page.goto(`/?renderer=canvas&lang=${lang}`);
  await page.getByRole('button', { name: /New Game|নতুন যাত্রা/ }).tap();
  await page.getByRole('button', { name: /Play Chapter 1|প্রথম অধ্যায় খেলো/ }).tap();
  const esc = page.getByRole('button', { name: /Play in portrait|পোর্ট্রেট/ });
  if (await esc.isVisible().catch(() => false)) await esc.tap();
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
  await page.getByRole('button', { name: /Skip opening|শুরুর দৃশ্য এড়িয়ে/ }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.waitForTimeout(800);
}
test('chip shows direction+distance to Saiful, fades, hint escalates on no progress', async ({ page }) => {
  await start(page);
  const chip = page.locator('.khadok-objective-chip');
  await expect(chip).toHaveAttribute('data-guidance', 'on');
  await expect(chip).toContainText('→');
  await expect(chip).toContainText(/\d+m/);
  // Fast-forward chip clock via tick: 7s fade, 31s pulse, 61s trail.
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.player.setVelocity?.(0, 0);
    for (let i = 0; i < 70; i++) scene.ui.tick(100);
  });
  await expect(chip).toHaveClass(/khadok-chip-faded/);
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    for (let i = 0; i < 250; i++) scene.ui.tick(100);
  });
  await expect(chip).toHaveAttribute('data-hint', 'pulse');
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    for (let i = 0; i < 320; i++) scene.ui.tick(100);
  });
  await expect(chip).toHaveAttribute('data-hint', 'trail');
  await expect(page.locator('.khadok-ghost-trail')).toBeVisible();
  // Progress resets escalation.
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.noteObjectiveProgress();
  });
  await expect(chip).toHaveAttribute('data-hint', 'none');
  await expect(page.locator('.khadok-ghost-trail')).toBeHidden();
});
test('Bangla chip guidance unit, no live-region spam from guidance', async ({ page }) => {
  await start(page, 'bn');
  const chip = page.locator('.khadok-objective-chip');
  await expect(chip).toContainText(/→|←/);
  await expect(chip).toContainText(/\d+মি/);
  const announcer = await page.evaluate(() =>
    document.querySelector('.khadok-visually-hidden')?.textContent ?? '');
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    for (let i = 0; i < 100; i++) scene.ui.tick(100);
  });
  const after = await page.evaluate(() =>
    document.querySelector('.khadok-visually-hidden')?.textContent ?? '');
  expect(after).toBe(announcer);
});
