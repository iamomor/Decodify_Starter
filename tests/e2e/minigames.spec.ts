import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import { rhythmTap } from './rhythm-driver';
import { hopFloor, hopSequence } from './hop-driver';
const shots = '../step7-screenshots';
test.beforeAll(async () => { await fs.mkdir(shots, { recursive: true }); });

async function openKanamachhi(page: Page, lang: string) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('khadok.street-checkpoint.v1'))
      localStorage.setItem('khadok.street-checkpoint.v1', JSON.stringify({tile:{x:78,y:13},fish:[0,1],helpedLocalCat:true,solvedRhythm:false}));
  });
  await page.goto('/?renderer=canvas&lang=' + lang);
  await page.locator('.khadok-menu nav button').nth(1).click();
  await page.waitForFunction(() => Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down));
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => { const s = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    if (s.player.x < 2650) return false;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' })); return true; });
  await page.keyboard.up('ArrowRight'); await page.keyboard.press('e');
  await page.locator('.khadok-panel .khadok-actions button').first().click();
  await expect(page.locator('.khadok-kanamachhi')).toBeVisible();
}
async function enterLift(page: Page, lang: string) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('mg-seed')) return;
    localStorage.setItem('khadok.progress.v1', JSON.stringify({
      version: 1, chapterOneCleared: true, chapterTwoCleared: true, bestFish: 7,
      story: { helpedLocalCat: true },
      stairs: { version: 1, stage: 8, slalom: 7, bells: 2, tokens: 0, finalPounce: false,
        finalEcho: false, cooldown: 0, lives: 3, position: { x: 1450, y: 467 },
        boss: { hp: 0, started: true, learned: true, defeated: true } },
    }));
    sessionStorage.setItem('mg-seed', '1');
  });
  await page.goto('/?renderer=canvas&lang=' + lang);
  await page.getByRole('button', { name: lang === 'bn' ? 'নতুন যাত্রা' : 'New Game', exact: true }).click();
  await page.getByRole('button', { name: lang === 'bn' ? 'অধ্যায় ৪ খেলো' : 'Play Chapter 4', exact: true }).click();
  await expect(page.locator('.khadok-lift-quiz')).toBeVisible({ timeout: 20000 });
}
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!));

for (const [name, size] of [['portrait', { width: 390, height: 844 }],
  ['landscape', { width: 915, height: 412 }], ['desktop', { width: 1280, height: 800 }]] as const) {
  for (const lang of ['en', 'bn'] as const) {
    test(`kanamachhi + ekka-dokka ${lang} ${name}: fail, retry, win, screenshots`, async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize(size);
      await openKanamachhi(page, lang);
      await page.locator('.khadok-trail-next').click();
      await expect(page.locator('.khadok-kanamachhi')).toHaveAttribute('data-phase', 'input', { timeout: 10000 });
      // fail once (practice expects tin), then retry correctly
      await page.locator('button[data-sound="bell"]').click();
      await expect(page.locator('.khadok-trail-feedback')).toContainText(lang === 'bn' ? 'পাশের দোকান' : 'wrong stall');
      await page.screenshot({ path: `${shots}/kanamachhi-${lang}-${name}.png` });
      for (let i = 0; i < 13; i++) await rhythmTap(page);
      await expect(page.locator('.khadok-panel')).toContainText(lang === 'bn' ? 'ওস্তাদ' : 'pro!');
      await page.goto('about:blank');
      await enterLift(page, lang);
      await expect(page.locator('.khadok-ekka-cell').first()).toBeEnabled({ timeout: 15000 });
      const q = (await saved(page)).lift.quiz;
      const seq = hopSequence(q);
      await page.locator(`[data-hop-cell="${seq[0] === 8 ? 7 : 8}"]`).click();
      await expect(page.locator('.khadok-quiz-feedback')).toContainText(lang === 'bn' ? 'টলমল' : 'Wobble');
      await expect(page.locator('.khadok-ekka-cell').first()).toBeEnabled({ timeout: 15000 });
      await page.screenshot({ path: `${shots}/ekka-${lang}-${name}.png` });
      await hopFloor(page, saved);
      await hopFloor(page, saved);
      await hopFloor(page, saved);
      await expect(page.getByRole('heading', { name: lang === 'bn' ? /পাঁচতলা/ : 'Fifth floor reached' })).toBeVisible({ timeout: 15000 });
    });
  }
}

test('kanamachhi muted + keyboard-only via visual cues', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 915, height: 412 });
  await page.addInitScript(() => {
    localStorage.setItem('decodify.settings.v1', JSON.stringify({ muted: true, reducedFx: false }));
  });
  await openKanamachhi(page, 'en');
  await page.locator('.khadok-trail-next').click();
  await expect(page.locator('.khadok-kanamachhi')).toHaveAttribute('data-phase', 'input', { timeout: 10000 });
  for (let i = 0; i < 13; i++) {
    const next = page.locator('.khadok-trail-next');
    if (await next.isVisible()) await next.click();
    await expect(page.locator('.khadok-kanamachhi')).toHaveAttribute('data-phase', 'input', { timeout: 10000 });
    const sound = await page.locator('.khadok-trail-sequence [aria-current="step"]').getAttribute('data-sound');
    const idx = await page.evaluate((s) => [...document.querySelectorAll('.khadok-trail-choices button')].findIndex((b) => (b as HTMLElement).dataset.sound === s), sound);
    expect(idx).toBeGreaterThanOrEqual(0);
    await page.keyboard.press(String(idx + 1));
  }
  await expect(page.locator('.khadok-panel')).toContainText('pro!');
});
