import { devices, expect, test, type Page } from '@playwright/test';
import type { GameScene } from '@/scenes/GameScene';
import { startRhythm, rhythmTap } from './rhythm-driver';
import { readFileSync } from 'node:fs';
const en = JSON.parse(readFileSync('src/khadok/locales/en.json', 'utf8'));

async function enterStreet(page: Page): Promise<void> {
  await page.goto('/?renderer=canvas&lang=en');
  const entry = page.getByRole('button', { name: 'New Game' });
  await entry.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Play Chapter 1', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'The Smell of Destiny', level: 2 })).toBeVisible();
  await page.getByRole('button', { name: 'Skip opening' }).click();
  await expect(page.getByText('Find Saiful and learn the shutter’s sound trail.')).toBeVisible();
  await page.waitForFunction(() =>
    Boolean(
      (window.__DECODIFY__?.scene.getScene('Khadok') as GameScene)?.player?.body.blocked.down,
    ),
  );
}

const xPosition = (page: Page) =>
  page.evaluate(() => (window.__DECODIFY__!.scene.getScene('Khadok') as GameScene).player.x);

async function walkUntil(page: Page, x: number): Promise<void> {
  await page.waitForFunction(
    (target) => (window.__DECODIFY__!.scene.getScene('Khadok') as GameScene).player.x >= target,
    x,
  );
}

/** Stop on the rendered frame that reaches the interaction, independent of protocol latency. */
async function stopAt(page: Page, x: number): Promise<void> {
  await page.waitForFunction((target) => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as GameScene;
    if (scene.player.x < target) return false;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
    return true;
  }, x);
  await page.keyboard.up('ArrowRight');
}

async function jumpAcross(page: Page, from: number, past: number): Promise<void> {
  // Queue the raw key event on the rendered frame reaching the edge. A second
  // protocol round trip can otherwise miss coyote time on a busy Windows host.
  await page.waitForFunction((from) => {
    const s = window.__DECODIFY__!.scene.getScene('Khadok') as GameScene;
    if (s.player.x < from) return false;
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', key: ' ', keyCode: 32, which: 32 }),
    );
    return true;
  }, from);
  await walkUntil(page, past);
  await page.keyboard.up('Space');
}

test('keyboard playthrough clears chapter one offline and unlocks Echo Meow separately', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const hints: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/~fixtures/api/hint', (route) => {
    hints.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      'decodify.save.v1',
      JSON.stringify({ version: 1, unlocked: ['1-1'], best: {} }),
    ),
  );
  await enterStreet(page);
  const initialLegacy = await page.evaluate(() => localStorage.getItem('decodify.save.v1'));
  expect(await page.evaluate(() => window.__DECODIFY__!.renderer.type)).toBe(1);

  await page.keyboard.down('ArrowRight');
  await jumpAcross(page, 273, 397);
  await stopAt(page, 685);
  await page.keyboard.press('e');
  const catLine = page.getByText('That scent is headed up.', { exact: false });
  await expect(catLine).toBeVisible();
  const talkToCat = page.getByRole('button', { name: 'E Talk to the local cat' });
  await expect(talkToCat).toBeVisible();
  const [promptBounds, captionBounds] = await Promise.all([
    talkToCat.boundingBox(),
    catLine.boundingBox(),
  ]);
  expect(promptBounds!.y + promptBounds!.height).toBeLessThan(captionBounds!.y);
  await page.keyboard.down('ArrowRight');
  await jumpAcross(page, 1018, 1147);
  await jumpAcross(page, 2010, 2140);
  await walkUntil(page, 2753);
  await expect(page.getByText(/Saiful has lowered the market shutter/)).toBeVisible();
  await page.waitForFunction(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as GameScene;
    return scene.player.body.blocked.right;
  });
  expect(await xPosition(page)).toBeLessThan(2780);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as GameScene;
    if (scene.player.x > 2700) return false;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft' }));
    return true;
  });
  await page.keyboard.up('ArrowLeft');
  await expect(page.getByRole('button', { name: 'E Talk to Saiful' })).toBeVisible();
  await page.keyboard.press('e');
  const encounter = page.getByRole('dialog', { name: 'At Saiful’s shutter' });
  await expect(
    encounter.getByText('Mimo! Want me to open the shutter?', { exact: false }),
  ).toBeVisible();
  await encounter.getByRole('button', { name: 'Next line' }).click();
  await expect(encounter.getByText(en.saifulExplains, { exact: true })).toBeVisible();
  await encounter.getByRole('button', { name: 'Try Saiful’s sound trail' }).click();
  const rhythm = page.getByRole('dialog', { name: 'Saiful’s Sound Trail' });
  await expect(rhythm).toBeVisible();
  await startRhythm(page, true);
  for (let i = 0; i < 3; i++) await rhythmTap(page, true);
  await expect(rhythm.getByText(/Latch 2 \/ 3/)).toBeVisible();
  for (let i = 0; i < 4; i++) await rhythmTap(page, true);
  await expect(rhythm.getByText(/Latch 3 \/ 3/)).toBeVisible();
  for (let i = 0; i < 5; i++) await rhythmTap(page, true);
  await expect(
    encounter.getByText('You’re a pro! The shutter’s open.', { exact: false }),
  ).toBeVisible();
  await encounter.getByRole('button', { name: 'Next line' }).click();
  await encounter.getByRole('button', { name: 'Return to street' }).click();
  await expect(page.locator('.khadok-objective-chip')).toContainText('Reach the Scent Gate.');

  // Restart after the puzzle checkpoint. The route and completed puzzle stay available.
  await page.keyboard.press('r');
  await expect(page.getByText('Checkpoint restored.', { exact: false })).toBeVisible();
  await expect(page.locator('.khadok-objective-chip')).toContainText('Reach the Scent Gate.');
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.khadok-objective-chip')).toContainText('Reach the Scent Gate.');
  await page.keyboard.press('q');
  await expect(page.getByText('Mimo · [Echo Meow]')).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await stopAt(page, 3220);
  await page.keyboard.press('q');
  await page.keyboard.press('q');
  await expect(page.getByText('The brass plate answered. The Scent Gate is open.')).toBeVisible();
  await expect(page.getByText('Wake the courtyard bells with Echo Meow · 0 / 2')).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await jumpAcross(page, 3640, 3785);
  await stopAt(page, 4035);
  await page.keyboard.press('q');
  await expect(page.getByText('Wake the courtyard bells with Echo Meow · 0 / 2')).toBeVisible();
  await page.keyboard.down('Space');
  await page.waitForFunction(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as GameScene;
    return scene.player.y <= 380;
  });
  await page.keyboard.press('q');
  await page.keyboard.up('Space');
  await expect(page.getByText('A bell answers · 1 / 2')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('Wake the courtyard bells with Echo Meow · 1 / 2')).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await jumpAcross(page, 3640, 3785);
  await jumpAcross(page, 4275, 4470);
  await jumpAcross(page, 4537, 4680);
  await stopAt(page, 5114);
  await page.keyboard.press('q');
  await expect(
    page.getByText('The courtyard door is open. Follow the scent through.').first(),
  ).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Darwan Mama’s Department' })).toBeVisible({
    timeout: 15000,
  });
  await page.keyboard.up('ArrowRight');
  const saved = await page.evaluate(() => ({
    legacy: localStorage.getItem('decodify.save.v1'),
    khadok: JSON.parse(localStorage.getItem('khadok.progress.v1') ?? 'null'),
  }));
  expect(saved.legacy).toBe(initialLegacy);
  expect(saved.khadok).toMatchObject({
    version: 1,
    chapterOneCleared: true,
    story: { helpedLocalCat: true },
  });
  await expect(page.getByRole('dialog', { name: 'Darwan Mama’s Department' })).toBeVisible();
  await page.getByRole('button', { name: 'Next line', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  // Earned Echo Meow is shown contextually at the mounted bell in Chapter 2.
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokLobby') as any;
    if (s.player.x < 620) return false;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
    return true;
  });
  await page.keyboard.up('ArrowRight');
  await expect(page.getByRole('button', { name: 'Echo Meow', exact: true })).toBeVisible();
  await page.keyboard.press('q');
  await expect(page.getByText('Speak with Darwan Mama at the desk.').first()).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'New Game' }).click();
  await expect(page.getByRole('button', { name: 'Play Chapter 2', exact: true })).toBeEnabled();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).chapterOneCleared,
    ),
  ).toBe(true);
  expect(hints).toEqual([]);
  expect(errors).toEqual([]);
});

test('Bangla sound trail survives pause and saves mastery without hints', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'khadok.street-checkpoint.v1',
      JSON.stringify({
        tile: { x: 78, y: 13 },
        fish: [],
        helpedLocalCat: false,
        solvedRhythm: false,
      }),
    );
  });
  await page.goto('/?renderer=canvas');
  await page.getByRole('button', { name: 'যেখানে থেমেছিলে', exact: true }).click();
  await page.waitForFunction(() =>
    Boolean(
      (window.__DECODIFY__?.scene.getScene('Khadok') as GameScene)?.player?.body.blocked.down,
    ),
  );
  await page.keyboard.down('ArrowRight');
  await stopAt(page, 2665);
  await page.keyboard.press('e');
  await page.getByRole('button', { name: 'পরের কথা' }).click();
  await page.getByRole('button', { name: 'সাইফুলের শব্দের পথে খেলো' }).click();
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog', { name: 'বিরতি' })).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog', { name: 'সাইফুলের শব্দের পথ' })).toBeVisible();
  await page.locator('.khadok-trail-next').click();
  await rhythmTap(page);
  for (let i = 0; i < 12; i++) {
    await rhythmTap(page);
  }
  await expect(page.getByRole('button', { name: 'পরের কথা' })).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.street-checkpoint.v1')!)),
  ).toMatchObject({ solvedRhythm: true, mastered: true });
  await page.screenshot({
    path: 'docs/khadok/chapter-02-definitive-qa/chapter-one-timed-bangla.png',
  });
});

test.describe('mobile', () => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, reducedMotion: 'reduce' });

  test('touch movement, jump, hint and pause share the chapter’s native controls', async ({
    page,
  }) => {
    await enterStreet(page);
    const cdp = await page.context().newCDPSession(page);
    const right = page.getByRole('button', { name: 'Move right' });
    const jump = page.getByRole('button', { name: 'Jump right' });
    const sendTouch = async (locator: typeof right, type: 'touchStart' | 'touchEnd') => {
      const rect = await locator.boundingBox();
      expect(rect).not.toBeNull();
      const touchPoints =
        type === 'touchStart'
          ? [{ x: rect!.x + rect!.width / 2, y: rect!.y + rect!.height / 2 }]
          : [];
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    };
    const initial = await xPosition(page);
    await sendTouch(right, 'touchStart');
    await walkUntil(page, initial + 35);
    await sendTouch(right, 'touchEnd');
    const initialY = await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('Khadok') as GameScene).player.y,
    );
    const jumpX = await xPosition(page);
    await sendTouch(jump, 'touchStart');
    await page.waitForFunction(
      (y) => (window.__DECODIFY__!.scene.getScene('Khadok') as GameScene).player.y < y - 12,
      initialY,
    );
    await walkUntil(page, jumpX + 16);
    await sendTouch(jump, 'touchEnd');

    await page.keyboard.press('h');
    await expect(page.getByText('Fish treats are optional.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Pause' }).tap();
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    await expect(page.getByRole('slider')).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings', exact: true }).tap();
    for (const name of ['Music', 'Ambience', 'Sound effects']) {
      await expect(page.getByRole('slider', { name, exact: true })).toBeVisible();
    }
    await page.getByRole('slider', { name: 'Music' }).fill('27');
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.mix.v1')!).music),
    ).toBe(0.27);
    await expect(page.getByRole('button', { name: 'Reduce motion · On' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to pause' }).tap();
    await page.getByRole('button', { name: 'Resume' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
