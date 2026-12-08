import { expect, test, type Page } from '@playwright/test';

/**
 * R5 polish: audio and effects must never affect gameplay, M / V toggles work,
 * relay feedback is explicit, and repeated restarts / pauses / menu trips leave
 * no extra handlers, scenes or errors behind.
 */

type Win = { __DECODIFY__?: any; __kd?: number };

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const w = window as unknown as Win;
    w.__kd = 0;
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    window.addEventListener = ((type: string, ...rest: any[]) => {
      if (type === 'keydown') w.__kd = (w.__kd ?? 0) + 1;
      return (add as any)(type, ...rest);
    }) as typeof window.addEventListener;
    window.removeEventListener = ((type: string, ...rest: any[]) => {
      if (type === 'keydown') w.__kd = (w.__kd ?? 0) - 1;
      return (remove as any)(type, ...rest);
    }) as typeof window.removeEventListener;
  });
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
  await waitForLevel(page, id);
}

async function waitForLevel(page: Page, id: string): Promise<void> {
  await page.waitForFunction((levelId) => {
    const game = (window as Win).__DECODIFY__;
    const scene = game.scene.getScene('Game');
    return game.scene.isActive('Game') && scene?.levelDef?.id === levelId && scene.player;
  }, id);
  await page.waitForTimeout(250);
}

const keyCount = (page: Page) => page.evaluate(() => (window as Win).__kd ?? 0);
const toastText = (page: Page) =>
  page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Hud').toast.text as string);

test('game runs with no AudioContext at all', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).AudioContext = undefined;
    (window as any).webkitAudioContext = undefined;
  });
  await startLevel(page, '1-3');
  await page.keyboard.press('Space');
  await page.keyboard.press('e');
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('M mutes and V reduces effects; both persist and show in HUD and pause', async ({ page }) => {
  await startLevel(page, '1-1');
  const hud = () =>
    page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Hud').prefsText.text as string);
  expect(await hud()).toBe('♪ ON  FX FULL');

  await page.keyboard.press('m');
  await page.keyboard.press('v');
  expect(await hud()).toBe('♪ OFF  FX LOW');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('decodify.settings.v1')!));
  expect(stored).toEqual({ muted: true, reducedFx: true });

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Pause'));
  const pauseTexts = await page.evaluate(() =>
    (window as Win).__DECODIFY__.scene
      .getScene('Pause')
      .children.list.filter((c: any) => c.type === 'Text')
      .map((c: any) => c.text as string),
  );
  expect(pauseTexts.some((t: string) => t.includes('sound: OFF') && t.includes('REDUCED'))).toBe(true);

  await page.reload();
  await page.waitForFunction(() => (window as Win).__DECODIFY__?.isBooted);
  const again = await page.evaluate(() => JSON.parse(localStorage.getItem('decodify.settings.v1')!));
  expect(again).toEqual({ muted: true, reducedFx: true });
});

test('E with no relay in reach explains itself; in reach it energizes the channel', async ({ page }) => {
  await startLevel(page, '1-3');
  await page.evaluate(() => {
    const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
    scene.player.setPosition(60, 200);
  });
  await page.keyboard.press('e');
  await page.waitForTimeout(400);
  expect(await toastText(page)).toContain('No relay in range');

  const bridgeOn = await page.evaluate(async () => {
    const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
    const relay = [...scene.signals.relays.values()][0] as any;
    scene.player.setPosition(relay.x, relay.y);
    scene.player.body.setVelocity(0, 0);
    return relay.channel as string;
  });
  await page.keyboard.press('e');
  await page.waitForTimeout(400);
  expect(await toastText(page)).toContain(`Channel ${bridgeOn} energized`);
});

test('reduced effects removes particles; full effects shows them', async ({ page }) => {
  await startLevel(page, '1-3');
  const emitters = () =>
    page.evaluate(
      () =>
        (window as Win).__DECODIFY__.scene
          .getScene('Game')
          .children.list.filter((c: any) => c.type === 'ParticleEmitter').length as number,
    );
  const pulseAtRelay = () =>
    page.evaluate(() => {
      const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
      const relay = [...scene.signals.relays.values()][0] as any;
      scene.player.setPosition(relay.x, relay.y);
      scene.player.body.setVelocity(0, 0);
    });

  await page.keyboard.press('v'); // -> reduced
  await pulseAtRelay();
  await page.keyboard.press('e');
  await page.waitForTimeout(150);
  expect(await emitters()).toBe(0);

  await page.keyboard.press('v'); // -> full
  await page.waitForTimeout(300);
  await page.keyboard.press('e');
  await page.waitForTimeout(150);
  expect(await emitters()).toBeGreaterThan(0);
});

test('HUD text stays inside the viewport, including a long toast', async ({ page }) => {
  await startLevel(page, '1-4');
  await page.evaluate(() => {
    (window as Win).__DECODIFY__.scene.getScene('Hud').showToast(
      'No relay in range. Step inside a relay\'s glowing circle, then press E. '.repeat(2),
    );
  });
  await page.waitForTimeout(400);
  const boxes = await page.evaluate(() => {
    const hud = (window as Win).__DECODIFY__.scene.getScene('Hud');
    return hud.children.list
      .filter((c: any) => c.type === 'Text' && c.text)
      .map((c: any) => {
        const b = c.getBounds();
        return { text: c.text as string, x: b.x, y: b.y, r: b.right, b: b.bottom };
      });
  });
  expect(boxes.length).toBeGreaterThan(4);
  for (const box of boxes) {
    expect(box.x, box.text).toBeGreaterThanOrEqual(0);
    expect(box.y, box.text).toBeGreaterThanOrEqual(0);
    expect(box.r, box.text).toBeLessThanOrEqual(960);
    expect(box.b, box.text).toBeLessThanOrEqual(540);
  }
});

test('repeated restarts, pauses and menu trips leave no handlers, scenes or errors', async ({ page }) => {
  await startLevel(page, '1-3');
  const baseline = await keyCount(page);

  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('r');
    await page.waitForTimeout(350);
  }
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Pause'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !(window as Win).__DECODIFY__.scene.isActive('Pause'));
  }
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Pause'));
    await page.keyboard.press('q');
    await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('LevelSelect'));
    // Stop the menu first, as the real LevelSelect does when it starts a level.
    await page.evaluate(() => {
      const game = (window as Win).__DECODIFY__;
      game.scene.stop('LevelSelect');
      game.scene.start('Game', { levelId: '1-3' });
    });
    await waitForLevel(page, '1-3');
  }

  const state = await page.evaluate(() => {
    const m = (window as Win).__DECODIFY__.scene;
    return {
      active: m.getScenes(true).map((s: any) => s.scene.key).sort(),
      keyE: m.getScene('Game').input.keyboard.listenerCount('keydown-E'),
    };
  });
  expect(state.active).toEqual(['Game', 'Hud']);
  expect(state.keyE).toBe(1);
  expect(await keyCount(page)).toBe(baseline);
  expect(errors).toEqual([]);
});
