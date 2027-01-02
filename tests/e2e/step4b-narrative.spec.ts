import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { freshKitchen } from '../../src/khadok/kitchenState';
const en = JSON.parse(readFileSync('src/khadok/locales/en.json', 'utf8'));
const base = {
  version: 1, chapterOneCleared: true, chapterTwoCleared: true,
  bestFish: 7, story: { helpedLocalCat: true },
  stairs: { version: 1, stage: 8, slalom: 7, bells: 2, tokens: 0,
    finalPounce: false, finalEcho: false, cooldown: 0, lives: 3,
    position: { x: 1450, y: 467 },
    boss: { hp: 0, started: true, learned: true, defeated: true } },
};
// Legacy liftState v1: stage0 + boarding quiz (pre-Step-4 save shape).
const legacyLift = { version: 1, stage: 0, symbols: 0, waves: 0, lives: 3,
  keepsake: false, position: { x: 130, y: 435 }, pounceCooldown: 0, slideCooldown: 0,
  quiz: { version: 1, order: [0, 1, 2], choices: [[0,1,2],[0,1,2],[0,1,2]],
    answered: 0, phase: 'boarding', elapsed: 0 } };

test('legacy stage0+boarding checkpoint restores; welcome then boarding captions sequence', async ({ page }) => {
  await page.setViewportSize({ width: 915, height: 412 });
  await page.addInitScript((data) => {
    if (!sessionStorage.getItem('s4b-seed')) {
      localStorage.setItem('khadok.progress.v1', JSON.stringify(data));
      sessionStorage.setItem('s4b-seed', '1');
    }
  }, { ...base, lift: legacyLift });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: en.newGame, exact: true }).click();
  await page.getByRole('button', { name: en.playChapterFour, exact: true }).click();
  // Welcome first, full reading time; goal on chip.
  await expect(page.locator('.khadok-caption')).toContainText('chalked ekka-dokka');
  await expect(page.locator('.khadok-objective-chip')).toContainText('Lift ekka-dokka');
  // Manual caption advance -> boarding line, not superseded unseen.
  await page.locator('.khadok-caption').dispatchEvent('pointerdown');
  await expect(page.locator('.khadok-caption')).toContainText('fish boss');
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('khadok.progress.v1')!).lift);
  expect(saved.version).toBe(1);
  expect(saved.stage).toBe(2);
  expect(saved.symbols).toBe(3);
  await page.screenshot({ path: 'docs/khadok/boli-qa/step4b-lift-welcome.png' });
});

test('roof ending: arrival+boundary readable, no 4.2s auto-depart', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 915, height: 412 });
  await page.addInitScript((data) => {
    localStorage.setItem('khadok.progress.v1', JSON.stringify(data));
  }, { ...base, chapterFourCleared: true, shaonDefeated: true, slidePunch: true,
    vanish: true, bestFish: 11,
    kitchen: { ...freshKitchen(), phase: 'roof', hp: 6, position: { x: 420, y: 435 } } });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const card = page.locator('.khadok-card');
  await expect(card).toContainText('Rooftop. Catch your breath');
  await expect(card).toContainText('follow the paw prints');
  // Beyond the old 4.2s window: still here, decision still available.
  await page.waitForTimeout(5000);
  await expect(card).toContainText('Rooftop. Catch your breath');
  await expect(page.getByRole('button', { name: en.roofExplore, exact: true })).toBeVisible();
  await page.screenshot({ path: 'docs/khadok/boli-qa/step4b-roof-ending.png' });
});
