import { expect, test, type Page, type Route } from '@playwright/test';
import { GUIDE_SECTIONS } from '../../src/guide/sections';

/**
 * Signal Guide in the real game. The provider is MOCKED here with page.route:
 * these tests prove the client logic (selection, validation, fallback, stale
 * rejection), not that a live model answers. Live AI is verified separately
 * against the hosted URL.
 */

type Win = { __DECODIFY__?: any };

const errors: string[] = [];
const textOf = (levelId: string, sectionId: string, id: string) =>
  GUIDE_SECTIONS[levelId].find((s) => s.id === sectionId)!.strategies.find((x) => x.id === id)!.text;

test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
});

async function startLevel(page: Page, id: string): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => Boolean((window as Win).__DECODIFY__?.isBooted));
  await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Title'));
  await page.evaluate((levelId) => {
    const game = (window as Win).__DECODIFY__;
    ['Title', 'LevelSelect', 'Result', 'Pause'].forEach((key) => game.scene.stop(key));
    game.scene.start('Game', { levelId });
  }, id);
  await page.waitForFunction(
    (levelId) => {
      const game = (window as Win).__DECODIFY__;
      const scene = game.scene.getScene('Game');
      return game.scene.isActive('Game') && scene?.levelDef?.id === levelId && scene.player;
    },
    id,
  );
  await page.waitForTimeout(400);
}

const toast = (page: Page) =>
  page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Hud').toast.text as string);
const placeTile = (page: Page, tx: number, ty: number) =>
  page.evaluate(
    ([x, y]) => {
      const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
      scene.player.setPosition(x * 32 + 16, y * 32 + 16);
      scene.player.body.setVelocity(0, 0);
    },
    [tx, ty],
  );

type Mock = (body: any) => { status?: number; json?: unknown; delayMs?: number } | 'abort';

async function mockHint(page: Page, handler: Mock): Promise<{ bodies: any[] }> {
  const seen = { bodies: [] as any[] };
  await page.route('**/api/hint', async (route: Route) => {
    const body = route.request().postDataJSON();
    seen.bodies.push(body);
    const out = handler(body);
    if (out === 'abort') return route.abort();
    if (out.delayMs) await new Promise((r) => setTimeout(r, out.delayMs));
    return route.fulfill({
      status: out.status ?? 200,
      contentType: 'application/json',
      body: JSON.stringify(out.json ?? {}),
    });
  });
  return seen;
}

test('H shows the authored Guide hint at once, then the model-selected AI Guide hint', async ({ page }) => {
  const seen = await mockHint(page, (body) => ({
    json: { ok: true, strategy: body.state.nearRelay ? 'cross-now' : 'press-e' },
    delayMs: 250,
  }));
  await startLevel(page, '1-3');

  await page.keyboard.press('h');
  await page.waitForTimeout(60);
  expect(await toast(page)).toBe(`Guide: ${textOf('1-3', 'first-trench', 'press-e')}`);

  await expect.poll(() => toast(page)).toBe(`AI Guide: ${textOf('1-3', 'first-trench', 'press-e')}`);
  expect(seen.bodies).toHaveLength(1);
  expect(seen.bodies[0]).toMatchObject({ levelId: '1-3', sectionId: 'first-trench' });
  expect(seen.bodies[0].state.nearRelay).toBe(false);
});

test('the chosen hint follows the player state (near a relay vs not)', async ({ page }) => {
  const seen = await mockHint(page, (body) => ({
    json: { ok: true, strategy: body.state.nearRelay ? 'cross-now' : 'press-e' },
  }));
  await startLevel(page, '1-3');
  await placeTile(page, 9, 10); // on relay A
  await page.waitForTimeout(150);
  await page.keyboard.press('h');

  // The offline pick already differs by state ("near" cue), and the model agrees.
  await expect.poll(() => toast(page)).toBe(`AI Guide: ${textOf('1-3', 'first-trench', 'cross-now')}`);
  expect(seen.bodies[0].state.nearRelay).toBe(true);
});

test('keyless / missing endpoint: the authored hint stays and gameplay continues', async ({ page }) => {
  // No mock at all: the preview server has no /api/hint, exactly like a keyless build.
  await startLevel(page, '1-3');
  await page.keyboard.press('h');
  await page.waitForTimeout(800);
  expect(await toast(page)).toMatch(/^Guide: /);

  const x0 = await page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Game').player.x);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowRight');
  const x1 = await page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Game').player.x);
  expect(x1).toBeGreaterThan(x0 + 40);
  expect(errors).toEqual([]);
});

test('blocked /api/hint (network error) keeps the authored hint', async ({ page }) => {
  await mockHint(page, () => 'abort');
  await startLevel(page, '1-4');
  await page.keyboard.press('h');
  await page.waitForTimeout(700);
  expect(await toast(page)).toBe(`Guide: ${textOf('1-4', 'ascent', 'asc-pulse')}`);
  expect(errors).toEqual([]);
});

test('invalid model output is ignored: unknown id, other-section id, junk, bad status', async ({ page }) => {
  for (const reply of [
    { json: { ok: true, strategy: 'fly-over-everything' } },
    { json: { ok: true, strategy: 'isl-pulse' } }, // valid id, wrong section
    { json: { ok: true, strategy: 42 } },
    { json: { ok: false, reason: 'throttled' }, status: 429 },
    { json: { hello: 'world' } },
  ]) {
    await page.unrouteAll();
    await mockHint(page, () => reply);
    await startLevel(page, '1-4');
    await page.keyboard.press('h');
    await page.waitForTimeout(500);
    expect(await toast(page), JSON.stringify(reply)).toBe(`Guide: ${textOf('1-4', 'ascent', 'asc-pulse')}`);
  }
});

test.describe('stale responses are rejected', () => {
  const slow: Mock = () => ({ json: { ok: true, strategy: 'press-e' }, delayMs: 1200 });

  async function pressHAndThen(page: Page, act: () => Promise<void>): Promise<void> {
    await startLevel(page, '1-3');
    await page.keyboard.press('h');
    await act();
    await page.waitForTimeout(1800);
  }

  test('after a section change (and the game keeps running meanwhile)', async ({ page }) => {
    await mockHint(page, slow);
    await pressHAndThen(page, async () => {
      await placeTile(page, 31, 10); // long-crossing
      await page.keyboard.down('ArrowRight');
      await page.waitForTimeout(300);
      await page.keyboard.up('ArrowRight');
    });
    expect(await toast(page)).not.toContain('AI Guide');
  });

  test('after a death', async ({ page }) => {
    await mockHint(page, slow);
    await pressHAndThen(page, async () => {
      await page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Game').player.setPosition(100, 3000));
    });
    expect(await toast(page)).not.toContain('AI Guide');
  });

  test('after a restart', async ({ page }) => {
    await mockHint(page, slow);
    await pressHAndThen(page, async () => {
      await page.keyboard.press('r');
    });
    expect(await toast(page)).not.toContain('AI Guide');
  });

  test('after leaving the level', async ({ page }) => {
    await mockHint(page, slow);
    await pressHAndThen(page, async () => {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Pause'));
      await page.keyboard.press('q');
    });
    const guideKeys = await page.evaluate(
      () => (window as Win).__DECODIFY__.scene.getScene('Game').input.keyboard.listenerCount('keydown-H') as number,
    );
    expect(guideKeys).toBe(0);
    expect(errors).toEqual([]);
  });
});

test('repeated deaths offer "H for a hint" without sending any request', async ({ page }) => {
  const seen = await mockHint(page, () => ({ json: { ok: true, strategy: 'press-e' } }));
  await startLevel(page, '1-3');

  for (let i = 0; i < 2; i++) {
    await page.waitForTimeout(500);
    await page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Game').player.setPosition(100, 3000));
    await page.waitForTimeout(1600); // death + restart
  }
  await expect.poll(() => toast(page)).toContain('Press H for a hint');
  expect(seen.bodies).toHaveLength(0);

  // The request happens only after the player presses H.
  await page.keyboard.press('h');
  await expect.poll(() => seen.bodies.length).toBe(1);
  expect(seen.bodies[0].state.deaths).toBe(2);
});

test('H outside the relay levels says so and sends nothing', async ({ page }) => {
  const seen = await mockHint(page, () => ({ json: { ok: true, strategy: 'press-e' } }));
  await startLevel(page, '1-1');
  await page.keyboard.press('h');
  await page.waitForTimeout(300);
  expect(await toast(page)).toContain('Signal Guide');
  expect(seen.bodies).toHaveLength(0);
});
