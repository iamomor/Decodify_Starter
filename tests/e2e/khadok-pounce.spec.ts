import { devices, expect, test, type Page } from '@playwright/test';
import type { GameScene } from '@/scenes/GameScene';
import type { KhadokPlayer } from '@/khadok/KhadokPlayer';

async function enter(page: Page, unlocked: boolean, practice = false, practiceHits = 1): Promise<void> {
  await page.addInitScript(({ unlocked, practice, practiceHits }) => {
    if (!localStorage.getItem('khadok.progress.v1')) localStorage.setItem('khadok.progress.v1', JSON.stringify({
      version: 1, chapterOneCleared: true, ...(unlocked ? { chapterTwoCleared: true } : {}),
      bestFish: 4, story: { helpedLocalCat: true },
    }));
    if (practice && !localStorage.getItem('khadok.lobby-checkpoint.v1')) localStorage.setItem('khadok.lobby-checkpoint.v1', JSON.stringify({
      version: 1, paperwork: true, opened: true, sorted: [0, 1, 2], practice: true, practiceHits,
      formStep: 2, inspection: 3, prepared: 6, pounceCooldown: 0,
    }));
  }, { unlocked, practice, practiceHits });
  await page.goto('/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + 'lang=en');
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 2', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await page.waitForFunction(() => Boolean(
    (window.__DECODIFY__?.scene.getScene('KhadokLobby') as GameScene)?.player?.body.blocked.down,
  ));
}

const state = (page: Page) => page.evaluate(() => {
  const player = (window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene).player as KhadokPlayer;
  return { x: player.x, y: player.y, active: player.pounce.active, cooldown: player.pounce.cooldownMs };
});

test('Pounce remains locked until the Chapter 2 reward', async ({ page }) => {
  await enter(page, false);
  const before = await state(page);
  await page.keyboard.press('Shift');
  await page.waitForTimeout(220);
  expect(await state(page)).toMatchObject({ x: before.x, active: false, cooldown: 0 });
  await expect(page.getByRole('button', { name: 'Pounce', exact: true })).toHaveCount(0);
});

test('Pounce moves responsively, rejects repeats, freezes while paused and resumes from a saved cooldown', async ({ page }) => {
  await enter(page, true, true);
  // Keep software-renderer protocol latency outside the cooldown measurement.
  await page.evaluate(() => window.__DECODIFY__!.loop.sleep());
  const advance = (duration: number) => page.evaluate(duration => {
    const game = window.__DECODIFY__!;
    while (duration > .001) {
      const delta = Math.min(1000 / 60, duration);
      game.loop.now += delta;
      game.step(game.loop.now, delta);
      duration -= delta;
    }
  }, duration);
  const before = await state(page);
  await page.keyboard.press('Shift');
  await advance(150);
  const first = await state(page);
  expect(first.x).toBeGreaterThan(before.x + 55);
  expect(first.cooldown).toBeGreaterThan(0);
  await page.keyboard.press('Shift');
  await advance(1000 / 60);
  expect((await state(page)).cooldown).toBeLessThanOrEqual(first.cooldown);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.evaluate(() => window.__DECODIFY__!.loop.wake());
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const frozen = await state(page);
  await page.waitForTimeout(250);
  expect(await state(page)).toEqual(frozen);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!));
  expect(saved.pounceCooldown).toBeGreaterThan(0);
  await page.reload();
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 2', exact: true }).click();
  // The restored cooldown is visible before gameplay ticks resume.
  await expect(page.getByRole('button', { name: 'Enter the lobby' })).toBeVisible();
  expect((await state(page)).active).toBe(false);
  expect((await state(page)).cooldown).toBe(saved.pounceCooldown);
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await expect(page.getByRole('button', { name: 'Pounce', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!)))
    .toMatchObject({ chapterTwoCleared: true, bestFish: 4 });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!)))
    .toMatchObject({ practiceHits: 1, practice: true });
});

test('Pounce cannot tunnel through the unsolved grille and opposite input cancels the burst', async ({ page }) => {
  await enter(page, true);
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene;
    scene.player.body.reset(790, 432);
  });
  await page.keyboard.press('Shift');
  await expect.poll(async () => (await state(page)).cooldown).toBeGreaterThan(0);
  await expect.poll(async () => (await state(page)).active).toBe(false);
  expect((await state(page)).x).toBeLessThan(814);
  await expect(page.getByRole('button', { name: 'Pounce', exact: true })).toBeEnabled();
  await page.evaluate(() => {
    window.__DECODIFY__!.loop.sleep();
    (window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene).player.body.reset(500, 432);
  });
  const frames = (count: number) => page.evaluate(count => {
    const game = window.__DECODIFY__!;
    for (let i=0;i<count;i++) { game.loop.now += 1000/60; game.step(game.loop.now,1000/60); }
  },count);
  try {
    await page.keyboard.press('Shift');
    await frames(3);
    expect((await state(page)).active).toBe(true);
    await page.keyboard.down('ArrowLeft');
    await frames(1);
    expect((await state(page)).active).toBe(false);
    expect((await state(page)).x).toBeLessThan(560);
  } finally {
    await page.keyboard.up('ArrowLeft');
    await page.evaluate(() => window.__DECODIFY__!.loop.wake());
  }
});

test('mobile Pounce button works without chords in reduced motion, and its key can be remapped', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await enter(page, true, true, 0);
    const before = await state(page);
    await page.getByRole('button', { name: 'Pounce', exact: true }).tap();
    await expect.poll(async () => (await state(page)).x).toBeGreaterThan(before.x + 55);
    await page.getByRole('button', { name: 'Pause', exact: true }).tap();
    await page.getByRole('button', { name: 'Settings', exact: true }).tap();
    await page.getByRole('button', { name: 'Pounce key: Shift · change' }).tap();
    await expect(page.getByRole('button', { name: 'Pounce key: X · change' })).toBeVisible();
    await page.screenshot({ path: 'docs/khadok/chapter-02-definitive-qa/mobile-pounce-settings.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByRole('button', { name: 'Back to pause' }).tap();
    await page.getByRole('button', { name: 'Resume', exact: true }).tap();
    await expect(page.getByRole('button', { name: 'Pounce', exact: true })).toBeEnabled();
    // Retain the actual remapped-key activation: software WebGL can take longer
    // than the whole cooldown to return a protocol observation to the test.
    await page.evaluate(() => {
      const scene = window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene;
      document.body.dataset.qaPounceCooldown = '0';
      scene.events.on('postupdate', () => {
        const cooldown = (scene.player as KhadokPlayer).pounce.cooldownMs;
        document.body.dataset.qaPounceCooldown = String(Math.max(cooldown, Number(document.body.dataset.qaPounceCooldown)));
      });
    });
    await page.keyboard.press('x');
    await expect.poll(() => page.evaluate(() => Number(document.body.dataset.qaPounceCooldown))).toBeGreaterThan(0);
    const cdp = await context.newCDPSession(page);
    for (const x of [2675, 2955]) {
      await expect(page.getByRole('button', { name: 'Pounce', exact: true })).toBeEnabled();
      const right = page.getByRole('button', { name: 'Move right', exact: true });
      await right.evaluate(el => el.addEventListener('pointerdown', event => {
        (el as HTMLElement).dataset.qaPointerId = String((event as PointerEvent).pointerId);
      }, { once: true }));
      const bounds = (await right.boundingBox())!;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{
        x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2,
      }] });
      await page.waitForFunction(x => {
        if ((window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene).player.x < x) return false;
        // Release on the target frame, before protocol latency can carry the cat past a ring.
        const control = document.querySelector<HTMLButtonElement>('button[aria-label="Move right"]')!;
        control.dispatchEvent(new PointerEvent('pointerup', { pointerId: Number(control.dataset.qaPointerId), bubbles: true }));
        // Activate the same real button handler on the arrival frame, before
        // protocol round trips allow inertial movement to pass the practice ring.
        [...document.querySelectorAll('button')].find(button => button.textContent === 'Pounce')!.click();
        return true;
      }, x);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await expect(page.getByRole('dialog', { name: 'Chapter clear' })).toBeVisible();
    await page.screenshot({ path: 'docs/khadok/chapter-02-definitive-qa/mobile-practice-complete.png' });
  } finally { await context.close(); }
});
