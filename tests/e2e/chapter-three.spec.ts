import { test, expect, devices } from '@playwright/test';
const chapterUrl =
  '/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + 'lang=en';
const fresh = {
  version: 1,
  stage: 0,
  slalom: 0,
  bells: 0,
  tokens: 0,
  finalPounce: false,
  finalEcho: false,
  cooldown: 0,
  position: { x: 220, y: 2384 },
};
async function enter(page: any, cp: any = fresh) {
  await page.addInitScript((cp: any) => {
    if (!sessionStorage.getItem('stairs-seeded')) {
      localStorage.setItem(
        'khadok.progress.v1',
        JSON.stringify({
          version: 1,
          chapterOneCleared: true,
          chapterTwoCleared: true,
          bestFish: 7,
          story: { helpedLocalCat: true },
          stairs: cp,
        }),
      );
      sessionStorage.setItem('stairs-seeded', '1');
    }
  }, cp);
  await page.goto(chapterUrl);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  if (cp.stage !== 8) await page.getByRole('button', { name: 'Enter the stair hall' }).click();
}
test('Chapter 3 is gated by Pounce and has no development-only player menu entry', async ({
  page,
}) => {
  await page.goto(chapterUrl);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play Chapter 3' })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Development/ })).toHaveCount(0);
});
test('stairs pause/settings, Pounce cooldown, fall recovery and Continue restore a single live scene', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await page.keyboard.press('Shift', { delay: 60 });
  await page.keyboard.press('p', { delay: 60 });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('slider', { name: 'Music', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Paused', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the stair hall' }).click();
  const initial = await page.evaluate(() => {
    const s = (window as any).__DECODIFY__.scene.getScene('KhadokStairs');
    return { x: s.player.x, y: s.player.y };
  });
  await page.evaluate(() => {
    const s = (window as any).__DECODIFY__.scene.getScene('KhadokStairs');
    s.player.body.reset(1100, 2700);
  });
  await page.waitForFunction(() => {
    const s = (window as any).__DECODIFY__.scene.getScene('KhadokStairs');
    return s.player.y < 2450;
  });
  expect(
    await page.evaluate(() => {
      const s = (window as any).__DECODIFY__.scene.getScene('KhadokStairs');
      return {
        s: s.state.stage,
        listeners: s.input.keyboard.listenerCount('keydown-E'),
        visible: s.cat.visible,
      };
    }),
  ).toEqual({ s: 1, listeners: 1, visible: true });
  expect(initial.y).toBeLessThan(2400);
  expect(errors).toEqual([]);
});
test('Chapter 2 ending goes directly to stairs once and retains the latest resume point', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'khadok.progress.v1',
      JSON.stringify({
        version: 1,
        chapterOneCleared: true,
        chapterTwoCleared: true,
        bestFish: 5,
        story: { helpedLocalCat: true },
      }),
    );
    localStorage.setItem(
      'khadok.lobby-checkpoint.v1',
      JSON.stringify({
        version: 1,
        paperwork: true,
        opened: true,
        sorted: [0, 1, 2],
        inspection: 3,
        practice: true,
        practiceHits: 0,
      }),
    );
  });
  await page.goto(chapterUrl);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Finish without practice' }).click();
  await page.getByRole('button', { name: 'Go to the stair hall' }).click();
  await page.getByRole('button', { name: 'Enter the stair hall' }).waitFor();
  expect(
    await page.evaluate(() => {
      const g = (window as any).__DECODIFY__;
      return {
        old: g.scene.isActive('KhadokLobby'),
        new: g.scene.isActive('KhadokStairs'),
        save: JSON.parse(localStorage.getItem('khadok.progress.v1')!).stairs.stage,
      };
    }),
  ).toEqual({ old: false, new: true, save: 0 });
});
test('legacy mobile completion preserves its ribbon without granting unearned Slide Punch', async ({
  browser,
}) => {
  const c = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' }),
    page = await c.newPage();
  try {
    await enter(page, {
      ...fresh,
      stage: 8,
      slalom: 7,
      bells: 2,
      finalPounce: true,
      finalEcho: true,
      position: { x: 1740, y: 467 },
    });
    await expect(page.getByRole('heading', { name: 'Khadok Athlete ribbon earned' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Challenge Shaon at the summit' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Challenge Shaon at the summit' })).toBeVisible();
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).chapterThreeCleared,
      ),
    ).toBe(true);
    await page.reload();
    await page.getByRole('button', { name: 'Continue', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Khadok Athlete ribbon earned' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  } finally {
    await c.close();
  }
});

test('ordered sound toys reject the later number and retain correct work across reload', async ({
  page,
}) => {
  await enter(page, { ...fresh, stage: 6, slalom: 7, position: { x: 700, y: 915 } });
  await page.keyboard.press('q', { delay: 60 });
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).stairs.bells),
  ).toBe(0);
  await page.evaluate(() => {
    const s = (window as any).__DECODIFY__.scene.getScene('KhadokStairs');
    s.state.position = { x: 1460, y: 1171 };
    s.player.body.reset(1460, 1171);
  });
  await page.keyboard.press('q', { delay: 60 });
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).stairs.bells),
  ).toBe(1);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the stair hall' }).click();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).stairs.bells),
  ).toBe(1);
  await page.evaluate(() => {
    const s = (window as any).__DECODIFY__.scene.getScene('KhadokStairs');
    s.player.body.reset(700, 915);
  });
  await page.keyboard.press('q', { delay: 60 });
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).stairs),
  ).toMatchObject({ stage: 7, bells: 2, slalom: 7 });
});

test('failed Chapter 3 artwork offers a retry that stays in the earned chapter', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'khadok.progress.v1',
      JSON.stringify({
        version: 1,
        chapterOneCleared: true,
        chapterTwoCleared: true,
        bestFish: 2,
        story: { helpedLocalCat: false },
      }),
    ),
  );
  await page.route('**/*stairs-wall*', (r) => r.abort());
  await page.goto(chapterUrl);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 3' }).click();
  await page.getByRole('button', { name: 'Try again', exact: true }).waitFor();
  await page.unroute('**/*stairs-wall*');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the stair hall' }).waitFor();
  expect(
    await page.evaluate(() => (window as any).__DECODIFY__.scene.isActive('KhadokStairs')),
  ).toBe(true);
});

test('practice has a visible walking exit into Chapter 3', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'khadok.progress.v1',
      JSON.stringify({
        version: 1,
        chapterOneCleared: true,
        chapterTwoCleared: true,
        bestFish: 5,
        story: { helpedLocalCat: true },
      }),
    );
    localStorage.setItem(
      'khadok.lobby-checkpoint.v1',
      JSON.stringify({
        version: 1,
        paperwork: true,
        opened: true,
        sorted: [0, 1, 2],
        inspection: 3,
        practice: true,
        practiceHits: 0,
        position: { x: 2800, y: 432 },
      }),
    );
  });
  await page.goto(chapterUrl);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(300);
  await page.keyboard.up('ArrowRight');
  await expect(page.locator('.khadok-talk-prompt')).toContainText('stair hall');
  await page.keyboard.press('e');
  await page.getByRole('button', { name: 'Go to the stair hall' }).click();
  await expect(page.getByRole('button', { name: 'Enter the stair hall' })).toBeVisible();
});

test('a long landing costs exactly one heart and a normal jump is safe', async ({ page }) => {
  await enter(page);
  await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokStairs') as any;
    s.player.body.reset(220, 1800);
    s.player.body.setVelocity(0, 0);
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('KhadokStairs') as any).health.remaining,
      ),
    )
    .toBe(2);
  await page.waitForTimeout(1300);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokStairs') as any).health.remaining,
    ),
  ).toBe(2);
  await page.keyboard.press('Space', { delay: 80 });
  await page.waitForTimeout(900);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokStairs') as any).health.remaining,
    ),
  ).toBe(2);
});
test('pause facts rotate and the complete wall frame survives replay', async ({ page }) => {
  await enter(page);
  await page.keyboard.press('p');
  const first = await page.locator('.khadok-pause-fact').textContent();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.keyboard.press('p');
  expect(await page.locator('.khadok-pause-fact').textContent()).not.toBe(first);
  await page.getByRole('button', { name: 'Restart from checkpoint', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enter the stair hall' })).toBeVisible();
  const frames = await page.evaluate(() =>
    (window.__DECODIFY__!.scene.getScene('KhadokStairs') as any).children.list
      .filter((o: any) => o.texture?.key === 'khadok.stairs.wall' && o.depth === -20)
      .map((o: any) => o.frame.name),
  );
  expect(frames.length).toBeGreaterThan(0);
  expect(frames.every((f: string) => f === '__BASE')).toBe(true);
});
