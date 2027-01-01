import { test, expect, devices } from '@playwright/test';
import { freshRunner } from '../../src/khadok/runnerState';
const url =
  '/?lang=en' +
  (process.env.DECODIFY_E2E_CANVAS === '1'
    ? '&renderer=canvas'
    : process.env.DECODIFY_E2E_RENDERER === 'webgl'
      ? '&renderer=webgl'
      : '');
const earned = {
  version: 1,
  chapterOneCleared: true,
  chapterTwoCleared: true,
  shaonDefeated: true,
  slidePunch: true,
  chapterFourCleared: true,
  chapterFiveCleared: true,
  vanish: true,
  bestFish: 11,
  story: { helpedLocalCat: true },
};
async function start(page: any, stage = 'montage') {
  await page.addInitScript(
    ({ earned, stage, cp }: any) => {
      if (sessionStorage.getItem('cinema-seeded')) return;
      localStorage.setItem(
        'khadok.progress.v1',
        JSON.stringify({ ...earned, partTwo: { ...cp, stage } }),
      );
      sessionStorage.setItem('cinema-seeded', '1');
    },
    { earned, stage, cp: freshRunner(83) },
  );
  await page.goto(url);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.khadok-runner').waitFor();
}
const frame = (page: any) =>
  page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
    return {
      clock: s.model.state.clock,
      elapsed: s.model.state.elapsed,
      shot: s.cinema.shot,
      actor: s.cinema.actors[0].x,
      frame: s.lady.frame.name,
      ladyX: s.lady.x,
      lady: s.lady.visible,
      cinema: s.cinema.root.visible,
      memories: Object.keys(s.textures.list).filter((k) => k.startsWith('runner.memory')),
      lane: s.model.state.lane,
      game: [s.scale.gameSize.width, s.scale.gameSize.height],
    };
  });
test('authored montage animates, freezes on pause, resumes its saved shot and skips once', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('part-one-memory')) requests.push(r.url());
  });
  await start(page);
  const first = await frame(page);
  await page.waitForTimeout(250);
  const next = await frame(page);
  expect(next.actor).not.toBe(first.actor);
  expect(next.memories).toEqual([]);
  expect(next.cinema).toBe(true);
  await page.keyboard.press('p');
  const frozen = await frame(page);
  await page.waitForTimeout(350);
  expect((await frame(page)).clock).toBe(frozen.clock);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.waitForTimeout(1800);
  const before = await frame(page);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.khadok-runner').waitFor();
  const restored = await frame(page);
  expect(restored.clock).toBeGreaterThan(500);
  expect(Math.abs(restored.clock - before.clock)).toBeLessThan(1500);
  await page.keyboard.press('Enter');
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'intro');
  await page.keyboard.press('Enter');
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'chase');
  expect((await frame(page)).cinema).toBe(false);
  expect(requests).toEqual([]);
  await expect(page.locator('.khadok-runner')).toHaveCount(1);
});
test('rear pursuit has a running cycle, smooth steering and a readable open lane', async ({
  page,
}) => {
  await start(page, 'chase');
  await expect(page.locator('.runner-controls')).toBeHidden();
  expect((await frame(page)).game[0]).toBe(page.viewportSize()!.width);
  // Poll faster than the 90ms gait so a delayed first paint doesn't skip the cycle.
  const frames = new Set();
  await expect.poll(async () => {
    frames.add((await frame(page)).frame);
    return frames.size;
  }, { intervals: [25], timeout: 3000 }).toBeGreaterThanOrEqual(3);
  expect((await frame(page)).lady).toBe(true);
  const x = (await frame(page)).ladyX;
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(160);
  const steering = await frame(page);
  expect(steering.lane).toBe(1);
  expect(steering.ladyX).toBeGreaterThan(x);
  expect(Math.abs(steering.ladyX - x)).toBeLessThan(steering.game[0] * 0.4);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  expect((await frame(page)).lane).toBe(-1);
  await page.keyboard.press('Space');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.jumpMs,
    ),
  ).toBeGreaterThan(0);
});
test('disabling captions hides chase dialogue but keeps route cues visible', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('khadok.accessibility.v1', JSON.stringify({ captions: false })),
  );
  await start(page, 'chase');
  await expect(page.locator('.runner-caption')).toBeAttached();
  await expect(page.locator('.runner-caption')).toBeHidden();
  await expect(page.locator('.runner-warning')).toBeVisible();
});
test('portrait touch targets and swipe steering survive rotation without a second scene', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
      ...devices['Pixel 7'],
      deviceScaleFactor: 1,
      baseURL,
    }),
    page = await context.newPage();
  try {
    await start(page, 'chase');
    await page.locator('[data-action="right"]').tap();
    expect((await frame(page)).lane).toBe(1);
    await page.evaluate(() => {
      const c = document.querySelector('canvas')!;
      c.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 7,
          pointerType: 'touch',
          clientX: 280,
          clientY: 370,
          bubbles: true,
        }),
      );
      c.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 7,
          pointerType: 'touch',
          clientX: 90,
          clientY: 370,
          bubbles: true,
        }),
      );
    });
    expect((await frame(page)).lane).toBe(0);
    await page.evaluate(() => document.exitFullscreen().catch(() => {}));
    await page.setViewportSize({ width: 915, height: 412 });
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    const canvas = await page.locator('canvas').boundingBox();
    expect(canvas!.width).toBeCloseTo(915, 0);
    expect(canvas!.height).toBeCloseTo(412, 0);
    const sizes = await page.locator('.runner-controls button:visible').evaluateAll((bs) =>
      bs.map((b) => {
        const r = b.getBoundingClientRect();
        return { w: r.width, h: r.height, x: r.x, right: r.right, bottom: r.bottom };
      }),
    );
    for (const b of sizes) {
      expect(b.w).toBeGreaterThanOrEqual(43);
      expect(b.h).toBeGreaterThanOrEqual(43);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(916);
      expect(b.bottom).toBeLessThanOrEqual(413);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await expect(page.locator('.khadok-runner')).toHaveCount(1);
    await page.locator('[data-action="jump"]').tap();
    expect(
      await page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.jumpMs,
      ),
    ).toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});
