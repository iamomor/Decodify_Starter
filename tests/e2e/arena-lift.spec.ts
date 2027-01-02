import { test, expect, devices, type Page } from '@playwright/test';
import { liftQuestions } from '../../src/khadok/liftQuiz';
import { hopFloor } from './hop-driver';
const url = '/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + 'lang=en';
async function seed(page: Page, lift?: object, stairs?: object) {
  await page.addInitScript(
    ({ lift, stairs }) => {
      if (sessionStorage.getItem('arena-lift-seed')) return;
      localStorage.setItem(
        'khadok.progress.v1',
        JSON.stringify({
          version: 1,
          chapterOneCleared: true,
          chapterTwoCleared: true,
          chapterThreeCleared: true,
          bestFish: 7,
          story: { helpedLocalCat: true },
          stairs: stairs ?? {
            version: 1,
            stage: 8,
            slalom: 7,
            bells: 2,
            tokens: 0,
            finalPounce: false,
            finalEcho: false,
            cooldown: 0,
            position: { x: 1450, y: 467 },
            boss: { hp: 0, started: true, learned: true, defeated: true },
          },
          ...(lift ? { lift } : {}),
        }),
      );
      sessionStorage.setItem('arena-lift-seed', '1');
    },
    { lift, stairs },
  );
}
async function enterLift(page: Page) {
  await page.goto(url);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 4', exact: true }).click();
}
async function liftState(page: Page) {
  await page.waitForFunction(() => {
    const g = window.__DECODIFY__;
    return g?.scene.isActive('KhadokLift') && (g.scene.getScene('KhadokLift') as any).player?.body;
  });
  return page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokLift') as any;
    return {
      stage: s.state.stage,
      waves: s.state.waves,
      symbols: s.state.symbols,
      lives: s.health.remaining,
      x: s.player.x,
      y: s.player.y,
      ground: s.player.body.blocked.down,
      crate: s.ride.x,
      wait: s.ride.wait,
      slide: s.player.slide.cooldownMs,
      modal: s.modal,
    };
  });
}
async function walk(page: Page, target: number) {
  const before = await liftState(page),
    key = before.x < target ? 'ArrowRight' : 'ArrowLeft';
  await page.keyboard.down(key);
  try {
    await page.waitForFunction(
      ({ target, key }) => {
        const s = window.__DECODIFY__!.scene.getScene('KhadokLift') as any;
        return key === 'ArrowRight' ? s.player.x >= target : s.player.x <= target;
      },
      { target, key },
    );
  } finally {
    await page.keyboard.up(key);
  }
}

test('Chapter 4 is gated by a real Shaon victory, not a legacy ribbon alone', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play Chapter 4', exact: true })).toBeDisabled();
});
test('saved zero-heart lift checkpoints retain retry and migrate safely into the quiz ride', async ({
  browser,
}) => {
  const c = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' }),
    page = await c.newPage();
  try {
    await seed(page, {
      version: 1,
      stage: 2,
      symbols: 3,
      waves: 1,
      lives: 0,
      keepsake: false,
      position: { x: 610, y: 435 },
      pounceCooldown: 0,
      slideCooldown: 0,
    });
    await enterLift(page);
    await expect(page.getByRole('button', { name: 'Retry checkpoint', exact: true })).toBeVisible();
    await expect(page.locator('.khadok-lives svg[data-filled="true"]')).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: 'Continue', exact: true }).tap();
    await page.getByRole('button', { name: 'Retry checkpoint', exact: true }).tap();
    await expect(page.locator('.khadok-lives svg[data-filled="true"]')).toHaveCount(3);
    await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
    expect((await liftState(page)).waves).toBe(1);
  } finally {
    await c.close();
  }
});

test('failed Chapter 4 art retries the earned lift without clearing earlier rewards', async ({
  page,
}) => {
  await seed(page);
  await page.route('**/ifti-homely-v2-*.webp', (r) => r.abort());
  await enterLift(page);
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await page.unroute('**/ifti-homely-v2-*.webp');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.locator('.khadok-caption')).toContainText('chalked ekka-dokka');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).bestFish),
  ).toBe(7);
});
test('older lift ride saves retain solved work while migrating to the randomized quiz', async ({
  page,
}) => {
  await seed(page, {
    version: 1,
    stage: 2,
    symbols: 3,
    waves: 1,
    lives: 3,
    keepsake: true,
    position: { x: 610, y: 435 },
    pounceCooldown: 0,
    slideCooldown: 0,
  });
  await enterLift(page);
  for (let i = 0; i < 2; i++) {
    await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
    const q = await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).lift.quiz,
    );
    await hopFloor(page, async (pg) =>
      pg.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!)));
  }
  await expect(
    page.getByRole('heading', { name: 'Fifth floor reached', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!)),
  ).toMatchObject({
    bestFish: 7,
    chapterFourCleared: true,
    lift: { keepsake: true, quiz: { answered: 3, phase: 'done' } },
  });
});

test('mobile quiz ride pauses its animation clock and restores the same question after reload', async ({
  browser,
}) => {
  const c = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' }),
    page = await c.newPage();
  try {
    await seed(page, {
      version: 1,
      stage: 2,
      symbols: 3,
      waves: 1,
      lives: 3,
      keepsake: false,
      position: { x: 610, y: 435 },
      pounceCooldown: 0,
      slideCooldown: 0,
    });
    await enterLift(page);
    // Separate asset loading and legacy save migration from the quiz travel clock.
    await liftState(page);
    await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
    const before = await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).lift.quiz,
    );
    await page.getByRole('button', { name: 'Pause', exact: true }).tap();
    await page.waitForTimeout(250);
    expect(
      await page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('KhadokLift') as any).state.quiz.elapsed,
      ),
    ).toBe(0);
    await page.reload();
    await page.getByRole('button', { name: 'Continue', exact: true }).tap();
    await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).lift.quiz.order,
      ),
    ).toEqual(before.order);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  } finally {
    await c.close();
  }
});

test('boss music alone owns the arena, pause stops it and settings retain a quiet independent mix', async ({
  page,
}) => {
  await seed(page, undefined, {
    version: 1,
    stage: 7,
    slalom: 7,
    bells: 2,
    tokens: 0,
    finalPounce: false,
    finalEcho: false,
    cooldown: 0,
    lives: 3,
    position: { x: 1450, y: 467 },
  });
  await page.goto(url);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('audio[data-khadok-track]')).toHaveCount(2);
  await page.waitForFunction(() => {
    const a = document.querySelector<HTMLAudioElement>('audio[data-khadok-track="boss"]');
    return a && !a.paused && a.readyState >= 2;
  });
  await page.waitForTimeout(750);
  expect(
    await page
      .locator('audio[data-khadok-track="journey"]')
      .evaluate((a: HTMLAudioElement) => a.paused),
  ).toBe(true);
  expect(
    Number(await page.locator('audio[data-khadok-track="boss"]').getAttribute('data-mix-gain')),
  ).toBeLessThanOrEqual(0.32);
  await page.keyboard.press('p');
  expect(
    await page
      .locator('audio[data-khadok-track="boss"]')
      .evaluate((a: HTMLAudioElement) => a.paused),
  ).toBe(true);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('slider', { name: 'Music', exact: true }).focus();
  await page.keyboard.press('Home');
  await expect(page.getByRole('slider', { name: 'Music', exact: true })).toHaveValue('0');
  expect(await page.locator('audio[data-khadok-track="boss"]').getAttribute('data-mix-gain')).toBe(
    '0',
  );
});
test('a warned stair disappears with its collider, returns, and never collapses under occupied paws', async ({
  page,
}) => {
  test.setTimeout(30000);
  await seed(page, undefined, {
    version: 1,
    stage: 2,
    slalom: 0,
    bells: 0,
    tokens: 0,
    finalPounce: false,
    finalEcho: false,
    cooldown: 0,
    lives: 3,
    position: { x: 928, y: 2195 },
  });
  await page.goto(url);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the stair hall', exact: true }).click();
  await page.waitForTimeout(6500);
  expect(
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokStairs') as any;
      return { s: s.fadingSteps.steps[0].body.enable, y: s.player.y };
    }),
  ).toEqual({ s: true, y: 2195 });
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokStairs') as any).player.x < 765,
  );
  await page.keyboard.up('ArrowLeft');
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokStairs') as any;
    return !s.fadingSteps.steps[0].body.enable;
  });
  expect(
    await page.evaluate(
      () =>
        (window.__DECODIFY__!.scene.getScene('KhadokStairs') as any).fadingSteps.steps[0].art
          .visible,
    ),
  ).toBe(false);
  await page.waitForFunction(
    () =>
      (window.__DECODIFY__!.scene.getScene('KhadokStairs') as any).fadingSteps.steps[0].body.enable,
  );
  expect(
    await page.evaluate(
      () =>
        (window.__DECODIFY__!.scene.getScene('KhadokStairs') as any).fadingSteps.steps[0].art
          .visible,
    ),
  ).toBe(true);
});
