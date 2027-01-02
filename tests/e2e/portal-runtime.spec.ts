import { test, expect, devices } from '@playwright/test';
import fs from 'node:fs/promises';
const street = {
  tile: { x: 139, y: 13 },
  fish: [0, 1, 2, 3, 4],
  helpedLocalCat: true,
  solvedRhythm: true,
  gateOpened: true,
  bells: 3,
  mastered: true,
};
test('portal auto-enters Chapter 2 once, preserves rewards, releases held input and restores its checkpoint', async ({
  page,
}) => {
  await page.addInitScript((cp) => {
    if (!sessionStorage.getItem('seed')) {
      localStorage.setItem('khadok.street-checkpoint.v1', JSON.stringify(cp));
      sessionStorage.setItem('seed', '1');
    }
  }, street);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(
    () => !!(window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down,
  );
  expect(
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('Khadok') as any;
      s.run.solvedRhythm = false;
      s.finish();
      const unsolved = s.mode;
      s.run.solvedRhythm = true;
      s.run.bells = 1;
      s.finish();
      const missingBell = s.mode;
      s.run.bells = 3;
      return [unsolved, missingBell];
    }),
  ).toEqual(['playing', 'playing']);
  await page.evaluate(() => {
    const g = window.__DECODIFY__!,
      s = g.scene.getScene('Khadok') as any;
    (window as any).__lobbyCreates = 0;
    g.events.on('step', () => {
      const lobby = g.scene.getScene('KhadokLobby') as any;
      if (lobby?.scene?.isActive() && !lobby.__qaCounted) {
        lobby.__qaCounted = true;
        (window as any).__lobbyCreates++;
      }
    });
    s.player.body.reset(5290, 432);
  });
  await page.keyboard.down('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Darwan Mama’s Department' })).toBeVisible();
  await page.keyboard.up('ArrowRight');
  const initial = await page.evaluate(() => {
    const g = window.__DECODIFY__!,
      s = g.scene.getScene('KhadokLobby') as any;
    return {
      x: s.player.x,
      frame: s.cat.frame.width,
      scale: s.cat.scaleX,
      oldActive: g.scene.isActive('Khadok'),
      creates: (window as any).__lobbyCreates,
      progress: JSON.parse(localStorage.getItem('khadok.progress.v1')!),
      checkpoint: JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!),
    };
  });
  expect(initial).toMatchObject({
    x: 112,
    frame: 384,
    scale: 0.2,
    oldActive: false,
    creates: 1,
    progress: { chapterOneCleared: true, bestFish: 5, story: { helpedLocalCat: true } },
    checkpoint: { position: { x: 112, y: 432 } },
  });
  expect(initial.progress.pendingPortal).toBeUndefined();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await page.waitForTimeout(250);
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x),
  ).toBe(112);
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x > 240,
  );
  await page.keyboard.up('ArrowRight');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!).position,
  );
  await page.getByRole('button', { name: 'Restart from checkpoint' }).click();
  await expect(page.getByRole('button', { name: 'Enter the lobby' })).toBeVisible();
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x),
  ).toBe(saved.x);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enter the lobby' })).toBeVisible();
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x),
  ).toBe(saved.x);
  expect(errors).toEqual([]);
});
test('reload during the handoff and a failed lobby asset both recover without returning to Chapter 1', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('pending')) {
      localStorage.setItem(
        'khadok.progress.v1',
        JSON.stringify({
          version: 1,
          chapterOneCleared: true,
          pendingPortal: true,
          bestFish: 6,
          story: { helpedLocalCat: true },
        }),
      );
      sessionStorage.setItem('pending', '1');
    }
  });
  await page.route('**/lobby-edition-hd-*.webp', (route) => route.abort());
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).pendingPortal,
    ),
  ).toBe(true);
  await page.unroute('**/lobby-edition-hd-*.webp');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Darwan Mama’s Department' })).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!)),
  ).toMatchObject({ bestFish: 6, chapterOneCleared: true });
});
test('a failed portal scene chunk retries with a fresh page and the saved handoff', async ({
  page,
}) => {
  await page.addInitScript((cp) => {
    if (!sessionStorage.getItem('chunk-seed')) {
      localStorage.setItem('khadok.street-checkpoint.v1', JSON.stringify(cp));
      sessionStorage.setItem('chunk-seed', '1');
    }
  }, street);
  await page.route('**/LobbyScene-*.js', (route) => route.abort());
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(
    () => !!(window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down,
  );
  await page.evaluate(() =>
    (window.__DECODIFY__!.scene.getScene('Khadok') as any).player.body.reset(5290, 432),
  );
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).pendingPortal,
    ),
  ).toBe(true);
  await page.unroute('**/LobbyScene-*.js');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Darwan Mama’s Department' })).toBeVisible();
});
test('mobile reduced-motion portal uses the same automatic Bangla introduction and native touch controls', async ({
  browser,
}) => {
  const c = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' }),
    page = await c.newPage();
  try {
    await page.addInitScript(
      (cp) => localStorage.setItem('khadok.street-checkpoint.v1', JSON.stringify(cp)),
      street,
    );
    await page.goto('/?renderer=canvas');
    await page.getByRole('button', { name: 'যেখানে থেমেছিলে', exact: true }).tap();
    await page.waitForFunction(
      () => !!(window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down,
    );
    await page.evaluate(() =>
      (window.__DECODIFY__!.scene.getScene('Khadok') as any).player.body.reset(5290, 432),
    );
    await expect(page.getByRole('dialog', { name: 'দারোয়ান মামার রাজত্ব' })).toBeVisible();
    await page.getByRole('button', { name: 'লবিতে ঢোকো' }).tap();
    await expect(page.getByRole('button', { name: 'ডানে যাও', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  } finally {
    await c.close();
  }
});
test('save settings export and import keep earned destination rewards and recover the imported lobby position', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('khadok.progress.v1'))
      localStorage.setItem(
        'khadok.progress.v1',
        JSON.stringify({
          version: 1,
          chapterOneCleared: true,
          chapterTwoCleared: true,
          bestFish: 11,
          story: { helpedLocalCat: false },
        }),
      );
  });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Settings & accessibility' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download saved progress', exact: true }).click();
  const file = await download,
    archive = JSON.parse(await fs.readFile((await file.path())!, 'utf8'));
  expect(archive.format).toBe('khadok-save');
  const donor = {
    format: 'khadok-save',
    version: 1,
    records: {
      'khadok.progress.v1': JSON.stringify({
        version: 1,
        chapterOneCleared: true,
        bestFish: 4,
        story: { helpedLocalCat: true },
      }),
      'khadok.street-checkpoint.v1': null,
      'khadok.lobby-checkpoint.v1': JSON.stringify({
        version: 1,
        paperwork: true,
        opened: true,
        sorted: [0],
        position: { x: 1180, y: 432 },
      }),
    },
  };
  await page.getByLabel('Import a Khadok save file').setInputFiles({
    name: 'saved.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(donor)),
  });
  await expect(page.getByText('Progress imported.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Back to title' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enter the lobby' })).toBeVisible();
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('KhadokLobby') as any).player.x),
  ).toBe(1180);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!)),
  ).toMatchObject({ chapterTwoCleared: true, bestFish: 11, story: { helpedLocalCat: true } });
});
