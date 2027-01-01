import { test, expect, type Page } from '@playwright/test';
import { freshRunner, CHASE_MS } from '../../src/khadok/runnerState';
import { freshKitchen } from '../../src/khadok/kitchenState';
import { earnedKitchen } from './kitchen-driver';

const portrait = { width: 320, height: 568 };
const landscape = { width: 568, height: 320 };
const url = '/?renderer=canvas&lang=en';
const errors = new WeakMap<Page, string[]>();
test.use({ isMobile: true, hasTouch: true, viewport: portrait, deviceScaleFactor: 2 });
test.beforeEach(({ page }) => {
  const failures: string[] = [];
  errors.set(page, failures);
  page.on('pageerror', (error) => failures.push(error.message));
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});
const tap = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap();
async function targets(page: Page, selector: string, count: number) {
  const buttons = page.locator(selector);
  await expect(buttons).toHaveCount(count);
  await expect
    .poll(() =>
      buttons.evaluateAll((nodes) => {
        const rects = nodes.map((b) => b.getBoundingClientRect());
        return nodes
          .filter((b, i) => {
            const r = rects[i];
            return (
              r.width < 44 ||
              r.height < 44 ||
              r.left < 0 ||
              r.top < 0 ||
              r.bottom > innerHeight + 1 ||
              r.right > innerWidth + 1 ||
              !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ||
              rects.some(
                (other, j) =>
                  i !== j &&
                  other.left < r.right &&
                  other.right > r.left &&
                  other.top < r.bottom &&
                  other.bottom > r.top,
              )
            );
          })
          .map((b) => b.textContent);
      }),
    )
    .toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}
async function runner(page: Page, stage: 'chase' | 'finale' | 'ending') {
  await page.addInitScript(
    (data) => localStorage.setItem('khadok.progress.v1', JSON.stringify(data)),
    {
      ...earnedKitchen,
      chapterFiveCleared: true,
      vanish: true,
      partTwo: {
        ...freshRunner(21),
        stage,
        elapsed: stage === 'chase' ? 0 : CHASE_MS,
        ...(stage === 'ending' ? { clock: 18500, bossPhase: 3, bossHp: 0, meat: 'shared' } : {}),
      },
    },
  );
  await page.goto(url);
  await tap(page, 'Continue');
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', stage);
}

test('mobile first launch, chapter locks, app interruption and rotating back do not duplicate movement', async ({
  page,
}) => {
  await page.goto(url);
  await tap(page, 'New Game');
  await expect(page.locator('[data-locked=true]:disabled')).toHaveCount(5);
  await page.locator('.khadok-menu nav button').last().tap();
  await tap(page, 'New Game');
  await tap(page, 'Play Chapter 1');
  await tap(page, 'Skip opening');
  await targets(page, '.khadok-touch button', 5);
  // Play tap engages fullscreen+landscape lock on coarse pointers; exit it
  // so the emulated window can be resized like a manual rotation.
  await expect
    .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await page.setViewportSize(landscape);
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.setViewportSize(portrait);
  await tap(page, 'Resume');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await tap(page, 'Resume');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await targets(page, '.khadok-touch button', 5);
  await tap(page, 'Jump');
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('Khadok') as any).player.body.velocity.y < 0,
  );
});

for (const [name, viewport] of [
  ['portrait', portrait],
  ['landscape', landscape],
  ['tablet', { width: 1024, height: 768 }],
] as const) {
  test(
    'mobile kitchen targets clear the cue, caption and gesture strip in ' + name,
    async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript(
        (data) => localStorage.setItem('khadok.progress.v1', JSON.stringify(data)),
        {
          ...earnedKitchen,
          kitchen: { ...freshKitchen(), phase: 'fight', position: { x: 340, y: 435 } },
        },
      );
      await page.goto('/?renderer=canvas&lang=bn');
      await page.locator('.khadok-menu nav button').nth(1).tap();
      await expect(page.locator('.khadok-boss-cue')).toBeVisible();
      await page.addStyleTag({ content: ':root { --edge-bottom: 22px; --edge-x: 24px; }' });
      await targets(page, '.khadok-touch button:visible, .khadok-skill-dock button:visible', 8);
      expect(
        await page.evaluate(() => {
          const cue = document.querySelector('.khadok-boss-cue')!.getBoundingClientRect();
          const caption = document.querySelector('.khadok-caption')!.getBoundingClientRect();
          const buttons = [
            ...document.querySelectorAll('.khadok-touch button,.khadok-skill-dock button'),
          ];
          return (
            (caption.right <= cue.left || caption.top >= cue.bottom) &&
            buttons.every((b) => b.getBoundingClientRect().bottom <= innerHeight - 21)
          );
        }),
      ).toBe(true);
      await page.locator('.khadok-fish-fire').tap();
      await expect(page.locator('.khadok-fish-fire')).toBeDisabled();
    },
  );
}

test('mobile swipe acts before release, stays single-step and cannot escape the pause screen', async ({
  page,
}) => {
  await runner(page, 'chase');
  await targets(page, '.runner-controls button:visible', 8);
  const cdp = await page.context().newCDPSession(page);
  const lane = () =>
    page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.state.lane,
    );
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 140, y: 310 }],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: 190, y: 310 }],
  });
  await expect.poll(lane).toBe(1);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: 60, y: 310 }],
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(await lane()).toBe(1);
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
  await page.setViewportSize(landscape);
  await tap(page, 'Settings');
  const settings = page.locator('.runner-card .khadok-settings');
  await expect(settings).toBeVisible();
  expect(await settings.evaluate((b) => b.scrollTop)).toBe(0);
  const r = (await settings.boundingBox())!;
  const track = { x: r.x + r.width - 9, y: r.y + r.height - 15 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [track] });
  for (let n = 1; n <= 5; n++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...track, y: track.y - n * 17 }],
    });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => settings.evaluate((b) => b.scrollTop)).toBeGreaterThan(15);
  await settings.evaluate(b => { b.scrollTop = b.scrollHeight; });
  await page.waitForTimeout(1200);
  await tap(page, 'Back to pause');
  await tap(page, 'Resume');
  expect(await lane()).toBe(1);
  await targets(page, '.runner-controls button:visible', 8);
});

test('mobile arena holds movement while a second thumb attacks, then releases on cancellation', async ({
  page,
}) => {
  await page.setViewportSize(landscape);
  await runner(page, 'finale');
  await targets(page, '.runner-controls button:visible', 9);
  const cdp = await page.context().newCDPSession(page);
  const point = async (action: string, id: number) => {
    const r = (await page.locator('[data-action="' + action + '"]').boundingBox())!;
    return { id, x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const right = await point('right', 1),
    jab = await point('echo', 2);
  const held = () =>
    page.evaluate(() => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).held);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [right, jab] });
  await expect.poll(held).toBe(1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect.poll(held).toBe(0);
});

for (const viewport of [portrait, {width: 430, height: 382}]) {
  test('arena jump and airborne kick stay separate at ' + viewport.width, async ({page}) => {
    await page.setViewportSize(viewport);
    await runner(page, 'finale');
    await targets(page, '.runner-controls button:visible', 9);
    await tap(page, 'Jump · ↑ / W');
    await expect(page.locator('[data-action="punch"]')).toBeDisabled();
    await tap(page, 'Kick · K');
    await page.waitForFunction(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return s.model.fight.jumpMs > 0 && s.model.fight.move === 'kick';
    });
    await expect(page.locator('[data-action="jump"]')).toBeEnabled();
    await expect(page.locator('[data-action="punch"]')).toBeEnabled();
  });
}

test('mobile beach credits stay centered and replay remains reachable on the shortest landscape', async ({
  page,
}) => {
  await page.setViewportSize(landscape);
  await runner(page, 'ending');
  const title = page.locator('.cox-film strong');
  await expect(title).toBeVisible();
  const r = (await title.boundingBox())!;
  expect(Math.abs(r.x + r.width / 2 - landscape.width / 2)).toBeLessThan(1);
  await page.locator('.runner-skip').tap();
  await tap(page, 'Replay the ending');
  await expect(page.locator('.runner-caption')).toContainText('You win');
  await expect(page.locator('.runner-caption')).toContainText('courage');
  await expect(page.locator('.runner-caption')).toContainText('drumstick');
});

