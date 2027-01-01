import { expect, test } from '@playwright/test';
import type { GameScene } from '@/scenes/GameScene';

test('the keyboard opens Khadok through its separate campaign entry', async ({ page }) => {
  await page.goto('/?lang=en');
  const entry = page.getByRole('button', { name: 'New Game' });
  await entry.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Play Chapter 1', exact: true }).click();
  await page.waitForFunction(() => window.__DECODIFY__?.scene.isActive('Khadok'));
  const state = await page.evaluate(() => {
    const manager = window.__DECODIFY__!.scene;
    const chapter = manager.getScene('Khadok') as GameScene;
    return {
      id: chapter.levelDef.id,
      originalActive: Boolean(manager.keys.Game),
      save: localStorage.getItem('decodify.save.v1'),
    };
  });
  expect(state).toEqual({ id: 'khadok-01', originalActive: false, save: null });
});

test('Bangla is the offline default and settings switch language and difficulty', async ({ page }) => {
  await page.goto('/?renderer=canvas');
  const heading = page.getByRole('heading', { name: 'মিমো টুকটুকি খাদক' });
  await expect(heading).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await heading.evaluate(el => document.fonts.check('600 20px "Noto Sans Bengali"', el.textContent ?? ''))).toBe(true);
  await page.getByRole('button', { name: 'সেটিংস ও সহায়তা' }).click();
  await page.getByRole('button', { name: 'কঠিনতার মাত্রা: স্বাভাবিক' }).click();
  await expect(page.getByRole('button', { name: 'কঠিনতার মাত্রা: কঠিন' })).toBeVisible();
  await page.getByRole('button', { name: 'ভাষা: English' }).click();
  await expect(page.getByRole('heading', { name: 'Settings & accessibility' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible();
  await page.getByRole('button', { name: 'Settings & accessibility' }).click();
  await expect(page.getByRole('button', { name: 'Difficulty: Hard' })).toBeVisible();
});

test('Bangla loader is visible during a failed chapter fetch and offers retry', async ({ page }) => {
  let failed = false;
  await page.route(/KhadokScene[-.].*\.js$/, async route => {
    if (failed) return route.continue();
    failed = true;
    await new Promise<void>(resolve => setTimeout(resolve, 850));
    await route.abort();
  });
  await page.goto('/?renderer=canvas');
  await page.getByRole('button', { name: 'নতুন যাত্রা' }).click();
  await page.getByRole('button', { name: 'প্রথম অধ্যায় খেলো' }).click();
  await expect(page.getByRole('progressbar', { name: /এলাকার গন্ধ/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'আবার চেষ্টা করো' })).toBeVisible();
  expect(failed).toBe(true);
  await page.getByRole('button', { name: 'আবার চেষ্টা করো' }).click();
  await expect(page.getByRole('button', { name: 'শুরুর দৃশ্য এড়িয়ে যাও' })).toBeVisible();
});
