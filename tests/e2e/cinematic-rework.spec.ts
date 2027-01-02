import { freshRunner, runnerRow, planeRows } from '../../src/khadok/runnerState';
import { test, expect, devices } from '@playwright/test';
import { seedKitchen, openKitchen, earnedKitchen, kitchenUrl } from './kitchen-driver';
import { freshKitchen } from '../../src/khadok/kitchenState';

const completeLift = {
  version: 1,
  stage: 3,
  symbols: 3,
  waves: 3,
  lives: 3,
  keepsake: true,
  position: { x: 780, y: 435 },
  pounceCooldown: 0,
  slideCooldown: 0,
};
for (const mobile of [false, true])
  test(`Chapter 4 completion is compact and delayed kitchen preload keeps scenery and progress visible (${mobile ? 'phone' : 'desktop'})`, async ({
    page,
  }) => {
    if (mobile) await page.setViewportSize({ width: 915, height: 412 });
    await page.addInitScript(
      (data) => localStorage.setItem('khadok.progress.v1', JSON.stringify(data)),
      { ...earnedKitchen, lift: completeLift },
    );
    await page.route('**/kitchen-v1*', async (route) => {
      await new Promise((r) => setTimeout(r, 1800));
      await route.continue();
    });
    await page.goto(kitchenUrl);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Fifth floor reached', exact: true }),
    ).toBeVisible();
    const card = await page.locator('.khadok-card').boundingBox();
    expect(card!.width).toBeLessThanOrEqual(620);
    expect(card!.height).toBeLessThan(page.viewportSize()!.height * 0.9);
    await page.screenshot({
      path: `docs/khadok/boli-qa/rework-completion-${mobile ? 'phone' : 'desktop'}.png`,
    });
    await page.getByRole('button', { name: /Follow the scent.*Chapter 5/ }).click();
    await expect(page.locator('.khadok-handoff')).toBeVisible();
    await expect(page.locator('.khadok-handoff progress')).toBeVisible();
    expect(
      await page.locator('.khadok-handoff').evaluate((el) => getComputedStyle(el).backgroundColor),
    ).not.toBe('rgba(0, 0, 0, 0)');
    await expect(page.locator('.khadok-handoff')).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator('.khadok-kitchen')).toBeVisible();
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(200);
    await page.keyboard.up('ArrowRight');
    expect(
      await page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.x,
      ),
    ).toBeGreaterThan(130);
  });

test('rooftop preload cover survives scene shutdown, clears only for a live montage, and leaves one responsive runner', async ({
  page,
}) => {
  await seedKitchen(page, {
    ...freshKitchen(),
    phase: 'roof',
    hp: 6,
    position: { x: 340, y: 435 },
  });
  await page.route('**/runner-cats-v3*', async (route) => {
    await new Promise((r) => setTimeout(r, 1800));
    await route.continue();
  });
  await openKitchen(page, true);
  await page.getByRole('button', { name: 'Memories, then Part II →', exact: true }).click();
  await expect(page.locator('.khadok-handoff')).toBeVisible();
  await page.screenshot({ path: 'docs/khadok/boli-qa/rework-handoff.png' });
  await expect(page.locator('.khadok-handoff')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'montage');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'chase');
  await expect(page.locator('.khadok-runner')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.state.lane,
    ),
  ).toBe(1);
});

test('automatic plane ride boards both cats, ignores lane input, lands safely and restores obstacles before the helicopter', async ({
  page,
}) => {
  const seed = Array.from({ length: 100 }, (_, i) => i).find(
    (i) => runnerRow(i, planeRows(i)[0]).safe !== 0,
  )!;
  const row = runnerRow(seed, planeRows(seed)[0]);
  await page.addInitScript(
    (data) => localStorage.setItem('khadok.progress.v1', JSON.stringify(data)),
    {
      ...earnedKitchen,
      chapterFiveCleared: true,
      vanish: true,
      partTwo: {
        ...freshRunner(seed),
        stage: 'chase',
        elapsed: row.at - 400,
        lastRow: row.id - 1,
        lane: row.safe,
      },
    },
  );
  await page.goto(kitchenUrl);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(
    () => !!(window.__DECODIFY__?.scene.getScene('KhadokPartTwo') as any)?.model?.state.takeoff,
  );
  // Deterministic boarding evidence: the plane is centred on the two
  // cats (RunnerScene positions it at their midpoint), so assert that
  // relationship — not distance from screen centre, which depends on
  // when the poll happens to sample the lane interpolation (the old
  // assertion raced the animation and failed on main too).
  const before = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
    return {
      lane: s.model.state.lane,
      plane: s.plane.texture.key,
      visible: s.plane.visible,
      planeX: s.plane.x,
      catsMidX: (s.mimo.x + s.tuki.x) / 2,
      takeoffAge: s.model.state.elapsed - s.model.state.takeoff,
    };
  });
  expect(before.plane).toBe('runner.plane');
  expect(before.visible).toBe(true);
  expect(Math.abs(before.planeX - before.catsMidX)).toBeLessThan(2);
  expect(before.takeoffAge).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.state.lane,
    ),
  ).toBe(before.lane);
  await page.waitForFunction(
    () => !(window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.state.takeoff,
  );
  const landed = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
    return {
      elapsed: s.model.state.elapsed,
      plane: s.plane.visible,
      obstacles: s.model.upcoming().some((r: any) => r.lanes.length && !r.helicopter && !r.gap),
      failed: s.model.failed,
    };
  });
  expect(landed.elapsed).toBeLessThan(141000);
  expect(landed.plane).toBe(false);
  expect(landed.obstacles).toBe(true);
  expect(landed.failed).toBe(false);
});

test('failed destination artwork exposes retry after the loading cover without a blank or trapped scene', async ({
  page,
}) => {
  await page.addInitScript(
    (data) => localStorage.setItem('khadok.progress.v1', JSON.stringify(data)),
    { ...earnedKitchen, lift: completeLift },
  );
  await page.route('**/kitchen-v1*', (route) => route.abort());
  await page.goto(kitchenUrl);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: /Follow the scent.*Chapter 5/ }).click();
  await expect(page.locator('.khadok-handoff')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).bestFish),
  ).toBe(11);
});

test('a failed deployed kitchen chunk retries with a fresh document and resumes the earned destination', async ({
  page,
}) => {
  await page.addInitScript(
    (data) => {
      if (!sessionStorage.getItem('seed-chunk')) {
        localStorage.setItem('khadok.progress.v1', JSON.stringify(data));
        sessionStorage.setItem('seed-chunk', '1');
      }
    },
    { ...earnedKitchen, lift: completeLift },
  );
  await page.route('**/assets/KitchenScene-*.js', (route) => route.abort());
  await page.goto(kitchenUrl);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: /Follow the scent.*Chapter 5/ }).click();
  await expect(
    page.getByRole('heading', { name: 'The chapter could not open. Try again.', exact: true }),
  ).toBeVisible();
  await page.unroute('**/assets/KitchenScene-*.js');
  const freshDocument = page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame());
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await freshDocument;
  await expect(page.locator('.khadok-kitchen')).toBeVisible({ timeout: 15000 });
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).bestFish),
  ).toBe(11);
  expect(await page.evaluate(() => window.__DECODIFY__!.scene.isActive('KhadokKitchen'))).toBe(
    true,
  );
});

test('Part II chapter selection recovers a failed deployed runner chunk without losing its saved position', async ({
  page,
}) => {
  await page.addInitScript(
    (data) => {
      if (!sessionStorage.getItem('seed-runner-chunk')) {
        localStorage.setItem('khadok.progress.v1', JSON.stringify(data));
        sessionStorage.setItem('seed-runner-chunk', '1');
      }
    },
    {
      ...earnedKitchen,
      chapterFiveCleared: true,
      vanish: true,
      partTwo: { ...freshRunner(73), stage: 'chase', elapsed: 42000, lastRow: 11, fish: 27 },
    },
  );
  await page.route('**/assets/RunnerScene-*.js', (route) => route.abort());
  await page.goto(kitchenUrl);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Part II', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await page.unroute('**/assets/RunnerScene-*.js');
  const freshDocument = page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame());
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await freshDocument;
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'chase', {
    timeout: 15000,
  });
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.state.fish,
    ),
  ).toBeGreaterThanOrEqual(27);
});
