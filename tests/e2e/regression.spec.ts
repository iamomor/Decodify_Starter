import { expect, test, type Page } from '@playwright/test';

/**
 * Browser regression tests for the movement fixes (wall clamp in Player,
 * full-power springs), moving platforms, Signal Pulse state hygiene, and the
 * 1-1 -> 1-4 progression flow.
 *
 * They drive the real game with real key presses in real time and read
 * physics state from the live scene. They prove behaviour is correct and
 * stable; they do NOT prove timing is comfortable for a human.
 */

type Win = { __DECODIFY__?: any; __kd?: number; __t?: any };

test.beforeEach(async ({ page }) => {
  // Count window keydown listeners so we can detect handlers leaking across restarts.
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

async function bootToTitle(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => Boolean((window as Win).__DECODIFY__?.isBooted));
  await expect
    .poll(() =>
      page.evaluate(() => (window as Win).__DECODIFY__.scene.isActive('Title') as boolean),
    )
    .toBe(true);
}

/** Jump straight into a level (bypasses level select). */
async function startLevel(page: Page, id: string): Promise<void> {
  await bootToTitle(page);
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

async function place(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([px, py]) => {
      const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
      scene.player.setPosition(px, py);
      scene.player.body.setVelocity(0, 0);
    },
    [x, y],
  );
}

async function waitGrounded(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const body = (window as Win).__DECODIFY__.scene.getScene('Game').player.body;
    return body.blocked.down && Math.abs(body.velocity.y) < 1;
  });
}

/** Record the player's extremes each frame from now until `readTrack`. */
async function startTrack(page: Page): Promise<void> {
  await page.evaluate(() => {
    const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
    const track = { y0: scene.player.y, minY: Infinity, maxY: -Infinity, maxX: -Infinity };
    (window as Win).__t = track;
    scene.events.on('postupdate', () => {
      track.minY = Math.min(track.minY, scene.player.y);
      track.maxY = Math.max(track.maxY, scene.player.y);
      track.maxX = Math.max(track.maxX, scene.player.x);
    });
  });
}

async function readTrack(page: Page): Promise<{ y0: number; minY: number; maxY: number; maxX: number }> {
  return page.evaluate(() => (window as Win).__t);
}

async function playerState(page: Page) {
  return page.evaluate(() => {
    const player = (window as Win).__DECODIFY__.scene.getScene('Game').player;
    return {
      x: player.x,
      y: player.y,
      grounded: player.body.blocked.down as boolean,
      dead: player.dead as boolean,
    };
  });
}

async function hold(page: Page, keys: string[], ms: number): Promise<void> {
  for (const key of keys) await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  for (const key of keys.reverse()) await page.keyboard.up(key);
}

/** Jump (hold Space for `jumpMs`) while holding `dir`; returns the rise in px. */
async function jumpRise(page: Page, dir: string | null, jumpMs: number): Promise<number> {
  await startTrack(page);
  if (dir) await page.keyboard.down(dir);
  await page.waitForTimeout(150);
  await page.keyboard.down('Space');
  await page.waitForTimeout(jumpMs);
  await page.keyboard.up('Space');
  await page.waitForTimeout(700);
  if (dir) await page.keyboard.up(dir);
  const track = await readTrack(page);
  return track.y0 - track.minY;
}

/* ------------------------------------------------------------ movement */

test.describe('movement regression', () => {
  test('jumping while pressing into a wall keeps full height (right-hand wall)', async ({ page }) => {
    await startLevel(page, '1-3');
    // Terrace platform flush against the 2-tile pillar at x=1920.
    await place(page, 1912, 275);
    await waitGrounded(page);
    const rise = await jumpRise(page, 'ArrowRight', 350);
    expect(rise).toBeGreaterThan(95); // before the fix this was ~8
  });

  test('jumping while pressing into a wall keeps full height (left-hand wall)', async ({ page }) => {
    await startLevel(page, '1-3');
    // Trench floor flush against the pillar's right face at x=1984.
    await place(page, 1993, 404);
    await waitGrounded(page);
    const rise = await jumpRise(page, 'ArrowLeft', 350);
    expect(rise).toBeGreaterThan(95);
  });

  test('running along flat ground does not stall on tile seams', async ({ page }) => {
    await startLevel(page, '1-3');
    await place(page, 100, 339);
    await waitGrounded(page);
    await startTrack(page);
    await hold(page, ['ArrowRight'], 900);
    const track = await readTrack(page);
    expect(track.maxX).toBeGreaterThan(300); // ~240px expected from x=100
    expect(track.maxY - track.minY).toBeLessThan(3);
  });

  test('crossing a powered bridge flush with the floor has no hop or bump', async ({ page }) => {
    await startLevel(page, '1-3');
    await place(page, 330, 339);
    await waitGrounded(page);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(150);
    await startTrack(page);
    await hold(page, ['ArrowRight'], 1100);
    const track = await readTrack(page);
    expect(track.maxX).toBeGreaterThan(560);
    expect(track.maxY - track.minY).toBeLessThan(3);
  });

  for (const side of ['left', 'right'] as const) {
    test(`landing with a few pixels on a platform edge still lands (${side} edge)`, async ({ page }) => {
      await startLevel(page, '1-3');
      // Terrace A spans x 576..832, top at y=288. Overlap its edge by ~3px.
      await place(page, side === 'left' ? 571 : 837, 200);
      await page.waitForFunction(() => {
        const body = (window as Win).__DECODIFY__.scene.getScene('Game').player.body;
        return body.blocked.down && Math.abs(body.velocity.y) < 1;
      });
      const state = await playerState(page);
      expect(state.y).toBeGreaterThan(272);
      expect(state.y).toBeLessThan(280); // standing on the terrace, not in the trench
    });
  }

  test('a short tap hops less than a held jump', async ({ page }) => {
    await startLevel(page, '1-3');
    await place(page, 150, 339);
    await waitGrounded(page);
    const tap = await jumpRise(page, null, 40);
    await waitGrounded(page);
    const held = await jumpRise(page, null, 400);
    expect(held).toBeGreaterThan(95);
    expect(tap).toBeLessThan(75);
    expect(held - tap).toBeGreaterThan(30);
  });
});

/* -------------------------------------------------------------- springs */

test.describe('springs', () => {
  async function springPeak(page: Page, holdJump: boolean): Promise<number> {
    await place(page, 1136, 380); // above the 1-2 spring at tile (35,14)
    await startTrack(page);
    if (holdJump) await page.keyboard.down('Space');
    await page.waitForTimeout(1500);
    if (holdJump) await page.keyboard.up('Space');
    const track = await readTrack(page);
    return track.minY;
  }

  test('1-2 spring launches the same with or without jump held, with nothing overhead', async ({ page }) => {
    await startLevel(page, '1-2');
    const noKey = await springPeak(page, false); // it keeps bouncing on the spring; fine
    const held = await springPeak(page, true);

    // Spring surface ~y=464; full launch is 1000^2/(2*1900) = 263px.
    expect(464 - noKey).toBeGreaterThan(230);
    expect(Math.abs(noKey - held)).toBeLessThan(10);

    const state = await playerState(page);
    expect(state.dead).toBe(false);
  });

  test('1-4 pit springs return a fallen player to a ledge without any jump input', async ({ page }) => {
    await startLevel(page, '1-4');
    await place(page, 400, 500); // gap-1 floor, on a spring
    await hold(page, ['ArrowLeft'], 1700);
    await waitGrounded(page);
    const left = await playerState(page);
    expect(left.y).toBeLessThan(440); // start plateau (y~435), not the pit floor (~499)
    expect(left.x).toBeLessThan(320);

    await place(page, 500, 500);
    await hold(page, ['ArrowRight'], 750); // stop on the block before running off it
    await waitGrounded(page);
    const right = await playerState(page);
    expect(right.y).toBeLessThan(380); // first block (y~371)
    expect(right.x).toBeGreaterThan(580);
  });
});

/* ------------------------------------------------------ moving platforms */

test.describe('moving platforms', () => {
  async function rideCheck(page: Page): Promise<void> {
    const sample = () =>
      page.evaluate(() => {
        const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
        const platform = scene.groups.platforms.getChildren()[0];
        return {
          px: platform.x as number,
          dx: scene.player.x - platform.x,
          grounded: scene.player.body.blocked.down as boolean,
        };
      });

    await page.evaluate(() => {
      const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
      const platform = scene.groups.platforms.getChildren()[0];
      scene.player.setPosition(platform.x, platform.body.top - 14);
      scene.player.body.setVelocity(0, 0);
    });
    await page.waitForTimeout(400);
    const a = await sample();
    await page.waitForTimeout(1100);
    const b = await sample();

    expect(a.grounded && b.grounded).toBe(true);
    expect(Math.abs(b.px - a.px)).toBeGreaterThan(15); // the platform really moved
    expect(Math.abs(b.dx - a.dx)).toBeLessThan(6); // and carried the rider with it
  }

  test('1-2 (starter) platform carries a standing rider', async ({ page }) => {
    await startLevel(page, '1-2');
    await rideCheck(page);
  });

  test('1-4 platform carries a rider and lets them step off onto the far block', async ({ page }) => {
    await startLevel(page, '1-4');
    await rideCheck(page);

    await page.waitForFunction(
      () => (window as Win).__DECODIFY__.scene.getScene('Game').groups.platforms.getChildren()[0].x >= 1925,
      null,
      { timeout: 10_000 },
    );
    await hold(page, ['ArrowRight'], 450);
    await waitGrounded(page);
    const state = await playerState(page);
    expect(state.x).toBeGreaterThan(1990); // on the far block (starts x=1984)
    expect(state.y).toBeLessThan(320);
  });
});

/* ----------------------------------------- Signal Pulse state and inputs */

test.describe('Signal Pulse lifecycle', () => {
  const bridgeStates = (page: Page) =>
    page.evaluate(() => {
      const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
      const net = scene.signals.network;
      return [...scene.signals.bridges.values()].map((bridge: any) => ({
        state: net.state(bridge.bridgeId) as string,
        solid: bridge.body.enable as boolean,
        remaining: net.remainingMs(bridge.bridgeId) as number,
      }));
    });
  const eListeners = (page: Page) =>
    page.evaluate(() =>
      (window as Win).__DECODIFY__.scene.getScene('Game').input.keyboard.listenerCount('keydown-E'),
    );
  const keydownTotal = (page: Page) => page.evaluate(() => (window as Win).__kd as number);

  async function energizeA(page: Page): Promise<void> {
    await place(page, 330, 339);
    await waitGrounded(page);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(200);
    expect((await bridgeStates(page)).some((b) => b.state === 'on' && b.solid)).toBe(true);
  }

  test('restart (R) clears relay state and does not stack handlers', async ({ page }) => {
    await startLevel(page, '1-3');
    const baseline = await keydownTotal(page);
    await energizeA(page);

    await page.keyboard.press('KeyR');
    await page.waitForTimeout(700);
    expect((await bridgeStates(page)).every((b) => b.state === 'off' && !b.solid)).toBe(true);
    expect(await eListeners(page)).toBe(1);
    expect(await keydownTotal(page)).toBe(baseline);
  });

  test('death restores initial state, costs exactly one life, and does not stack handlers', async ({ page }) => {
    await startLevel(page, '1-3');
    const baseline = await keydownTotal(page);
    await energizeA(page);

    await page.evaluate(() => {
      const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
      scene.player.setPosition(scene.player.x, scene.level.heightPx + 300);
    });
    await page.waitForTimeout(1600);
    expect((await bridgeStates(page)).every((b) => b.state === 'off' && !b.solid)).toBe(true);
    expect(await eListeners(page)).toBe(1);
    expect(await keydownTotal(page)).toBe(baseline);
    const hearts = await page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Hud').livesText.text);
    expect(hearts).toBe('♥♥♡');
  });

  test('pause freezes bridge timers; an E pressed while paused does not fire on resume', async ({ page }) => {
    await startLevel(page, '1-3');
    await energizeA(page);

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Pause'));
    const frozenA = (await bridgeStates(page))[0].remaining;
    await page.waitForTimeout(1500);
    const frozenB = (await bridgeStates(page))[0].remaining;
    expect(Math.abs(frozenA - frozenB)).toBeLessThan(30);

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !(window as Win).__DECODIFY__.scene.isActive('Pause'));
    await page.waitForTimeout(600);
    expect((await bridgeStates(page))[0].remaining).toBeLessThan(frozenB - 300);

    // Restart clean, pause, press E while paused, resume: nothing may light up.
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(700);
    await place(page, 330, 339);
    await waitGrounded(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Pause'));
    await page.keyboard.press('KeyE');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !(window as Win).__DECODIFY__.scene.isActive('Pause'));
    await page.waitForTimeout(400);
    expect((await bridgeStates(page)).every((b) => b.state === 'off')).toBe(true);
  });

  test('leaving and re-entering a level repeatedly leaves one handler and fresh state', async ({ page }) => {
    await startLevel(page, '1-3');
    const baseline = await keydownTotal(page);
    for (let i = 0; i < 3; i++) {
      await energizeA(page);
      await page.evaluate(() => {
        const game = (window as Win).__DECODIFY__;
        game.scene.stop('Hud');
        game.scene.stop('Game');
        game.scene.start('LevelSelect');
      });
      await page.waitForTimeout(300);
      await page.evaluate(() => (window as Win).__DECODIFY__.scene.start('Game', { levelId: '1-3' }));
      await waitForLevel(page, '1-3');
      expect((await bridgeStates(page)).every((b) => b.state === 'off' && !b.solid)).toBe(true);
      expect(await eListeners(page)).toBe(1);
    }
    expect(await keydownTotal(page)).toBe(baseline);
  });
});

/* ----------------------------------------------------------- progression */

test('progression 1-1 -> 1-4: results, unlocks, lives carry, game over, retry', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await bootToTitle(page);
  await page.keyboard.press('Enter'); // title -> level select
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter'); // play 1-1
  await waitForLevel(page, '1-1');

  const hearts = () =>
    page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Hud').livesText.text as string);
  const kill = async () => {
    await page.evaluate(() => {
      const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
      scene.player.setPosition(scene.player.x, scene.level.heightPx + 300);
    });
    await page.waitForTimeout(1600);
  };
  const finish = async (id: string) => {
    await page.evaluate(() => {
      const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
      scene.player.body.reset(scene.level.goal.x, scene.level.goal.y - 30);
    });
    await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Result'), null, {
      timeout: 8000,
    });
    return page.evaluate((levelId) => {
      const result = (window as Win).__DECODIFY__.scene.getScene('Result').result;
      const save = JSON.parse(localStorage.getItem('decodify.save.v1') ?? 'null');
      return { ...result, unlocked: save.unlocked as string[], best: save.best[levelId] };
    }, id);
  };

  // 1-1 -> 1-2
  let result = await finish('1-1');
  expect(result.outcome).toBe('complete');
  expect(result.unlocked).toContain('1-2');
  await page.keyboard.press('Enter');
  await waitForLevel(page, '1-2');

  // One death in 1-2 costs one life, then clear it with 2 lives.
  expect(await hearts()).toBe('♥♥♥');
  await kill();
  expect(await hearts()).toBe('♥♥♡');
  result = await finish('1-2');
  expect(result.lives).toBe(2);
  expect(result.unlocked).toContain('1-3');
  await page.keyboard.press('Enter');
  await waitForLevel(page, '1-3');
  expect(await hearts()).toBe('♥♥♡'); // lives carry between levels

  // Two more deaths in 1-3 end the run.
  await kill();
  expect(await hearts()).toBe('♥♡♡');
  await page.evaluate(() => {
    const scene = (window as Win).__DECODIFY__.scene.getScene('Game');
    scene.player.setPosition(scene.player.x, scene.level.heightPx + 300);
  });
  await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('Result'), null, {
    timeout: 8000,
  });
  const over = await page.evaluate(() => (window as Win).__DECODIFY__.scene.getScene('Result').result);
  expect(over.outcome).toBe('gameover');
  expect(over.lives).toBe(0);

  // Retry starts a fresh run with 3 lives.
  await page.keyboard.press('KeyR');
  await waitForLevel(page, '1-3');
  expect(await hearts()).toBe('♥♥♥');

  result = await finish('1-3');
  expect(result.outcome).toBe('complete');
  expect(result.unlocked).toContain('1-4');
  await page.keyboard.press('Enter');
  await waitForLevel(page, '1-4');

  result = await finish('1-4');
  expect(result.outcome).toBe('complete');
  expect(result.best).toBeTruthy();
  // Last level: Enter returns to level select instead of starting anything.
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as Win).__DECODIFY__.scene.isActive('LevelSelect'));

  expect(errors, errors.join('\n')).toEqual([]);
});
