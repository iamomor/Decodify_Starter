import { test, expect } from '@playwright/test';

test('production preview query cannot bypass the earned Chapter 2 gate', async ({ page }) => {
  await page.goto('/?renderer=canvas&lang=en&khadok-preview=chapter-two');
  await expect(
    page.getByRole('button', { name: 'Development only: preview Chapter 2' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Clear Chapter 1 to open Chapter 2' }),
  ).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('khadok.progress.v1'))).toBeNull();
});

test('validated legacy lobby save repairs launch, selection and Continue without deleting progress', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('khadok.lobby-checkpoint.v1'))
      localStorage.setItem(
        'khadok.lobby-checkpoint.v1',
        JSON.stringify({
          version: 1,
          paperwork: true,
          opened: true,
          sorted: [0],
          carried: 1,
          postcards: 3,
        }),
      );
  });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enter the lobby' })).toBeVisible();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await expect(page.getByText('Bonus chimes 2 / 3')).toBeVisible();
  await expect(page.getByText('Carry Tea to the ● shelf. Press E to place it.')).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!)),
  ).toMatchObject({ sorted: [0], carried: 1, postcards: 3 });
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enter the lobby' })).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!)),
  ).toMatchObject({ chapterOneCleared: true });
});

test('lobby shares five-choice pause (with mute), HD Mimo, saved checkpoint and live language settings', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'khadok.progress.v1',
      JSON.stringify({
        version: 1,
        chapterOneCleared: true,
        bestFish: 5,
        story: { helpedLocalCat: false },
      }),
    ),
  );
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  expect(
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokLobby') as any;
      return [s.cat.frame.width, s.cat.frame.height, s.cat.scaleX];
    }),
  ).toEqual([384, 240, 0.2]);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button')).toHaveCount(5);
  await expect(page.getByRole('slider')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('slider', { name: 'Ambience', exact: true }).fill('26');
  await page.getByRole('button', { name: 'Language: বাংলা' }).click();
  await expect(page.getByRole('heading', { name: 'সেটিংস ও সহায়তা' })).toBeVisible();
  expect(await page.locator('.khadok-interface').getAttribute('aria-label')).toBe('দারোয়ান মামার রাজত্ব');
  await expect(page.getByText('বোনাস ঘণ্টা ০ / ৩')).toBeAttached();
  expect(await page.locator('.khadok-touch button').first().getAttribute('aria-label')).toBe(
    'বাঁয়ে যাও',
  );
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).paused),
  ).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.getByRole('button', { name: 'বিরতিতে ফিরে যাও' }).click();
  await page.getByRole('button', { name: 'সর্বশেষ চেকপয়েন্ট থেকে শুরু' }).click();
  await expect(page.getByRole('button', { name: 'লবিতে ঢোকো' })).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).bestFish),
  ).toBe(5);
});

test('optional shelf route uses native jumps and Echo Meow and restores all three chimes', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    if (!localStorage.getItem('khadok.lobby-checkpoint.v1'))
      localStorage.setItem(
        'khadok.lobby-checkpoint.v1',
        JSON.stringify({ version: 1, paperwork: true, opened: true, sorted: [] }),
      );
  });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  async function move(x: number) {
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction((x) => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokLobby') as any;
      if (s.player.x < x) return false;
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
      return true;
    }, x);
    await page.keyboard.up('ArrowRight');
  }
  const mask = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!).postcards ?? 0,
    );
  await move(1040);
  await page.keyboard.down('Space');
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.y < 345,
  );
  await page.keyboard.up('Space');
  await expect.poll(mask).toBe(1);
  await page.waitForFunction(() => {
    const p = (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player;
    return p.body.blocked.down && p.y < 380;
  });
  for (const [edge, target] of [
    [1080, 1270],
    [1320, 1500],
  ]) {
    // Launch while still running at the ledge. Protocol round trips between
    // stopping, jumping and restarting horizontal input can waste the flight.
    await page.keyboard.down('ArrowRight');
    await page.waitForFunction((edge) => {
      const player = (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player;
      if (player.x < edge) return false;
      window.dispatchEvent(new KeyboardEvent('keydown', {code:'Space',key:' ',keyCode:32,which:32}));
      return true;
    }, edge);
    await page.waitForFunction((target) => {
      const player = (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player;
      if (player.x < target) return false;
      window.dispatchEvent(new KeyboardEvent('keyup', {code:'ArrowRight'}));
      window.dispatchEvent(new KeyboardEvent('keyup', {code:'Space',key:' ',keyCode:32,which:32}));
      return true;
    }, target);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('Space');
    await page.waitForFunction(
      () => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.body.blocked.down,
    );
  }
  await expect.poll(mask).toBe(3);
  await page.keyboard.press('q', { delay: 80 });
  await expect.poll(mask).toBe(7);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await expect(page.getByText('Bonus chimes 3 / 3')).toBeVisible();
});

test('hard inspection permits ledger assistance and keeps correct stamps through retry and reload', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('khadok.difficulty.v1', 'hard');
    if (!localStorage.getItem('khadok.lobby-checkpoint.v1'))
      localStorage.setItem(
        'khadok.lobby-checkpoint.v1',
        JSON.stringify({
          version: 1,
          paperwork: true,
          opened: true,
          sorted: [0, 1, 2],
          inspection: 1,
          prepared: 6,
        }),
      );
  });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokLobby') as any;
    if (s.player.x < 2035) return false;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
    return true;
  });
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('e', { delay: 70 });
  await expect(page.getByText('Recall the shelf ledger.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Show the matching ledger' }).click();
  await expect(page.getByText('The ledger stays open:', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '◆ Diamond · Cloth', exact: true }).click();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!).inspection,
    ),
  ).toBe(1);
  await page.getByRole('button', { name: '● Circle · Tea', exact: true }).click();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!).inspection,
    ),
  ).toBe(2);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).puzzles.inspection,
    ),
  ).toBe(2);
});
