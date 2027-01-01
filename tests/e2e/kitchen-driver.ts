import { expect, type Page, type Locator } from '@playwright/test';
export async function holdKitchenTouch(page: Page, button: Locator, until: () => Promise<unknown>) {
  const cdp = await page.context().newCDPSession(page),
    box = await button.boundingBox();
  if (!box) throw Error('Touch control not visible');
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      {
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        id: 1,
        radiusX: 8,
        radiusY: 8,
        force: 1,
      },
    ],
  });
  try {
    await until();
  } finally {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
}
export const earnedKitchen = {
  version: 1,
  chapterOneCleared: true,
  chapterTwoCleared: true,
  chapterFourCleared: true,
  shaonDefeated: true,
  slidePunch: true,
  bestFish: 11,
  story: { helpedLocalCat: true },
};
export async function seedKitchen(page: Page, checkpoint?: unknown) {
  await page.addInitScript(
    ({ base, cp }) => {
      if (sessionStorage.getItem('kitchen-seeded')) return;
      localStorage.setItem(
        'khadok.progress.v1',
        JSON.stringify({ ...base, ...(cp ? { kitchen: cp } : {}) }),
      );
      sessionStorage.setItem('kitchen-seeded', 'yes');
    },
    { base: earnedKitchen, cp: checkpoint },
  );
}
export const kitchenUrl =
  '/?' +
  (process.env.DECODIFY_E2E_CANVAS === '1'
    ? 'renderer=canvas&'
    : process.env.DECODIFY_E2E_RENDERER === 'webgl'
      ? 'renderer=webgl&'
      : '') +
  'lang=en';
export async function openKitchen(page: Page, continueSave = false) {
  await page.goto(kitchenUrl);
  if (continueSave) await page.getByRole('button', { name: 'Continue', exact: true }).click();
  else {
    await page.getByRole('button', { name: 'New Game', exact: true }).click();
    await page.getByRole('button', { name: 'Play Chapter 5', exact: true }).click();
  }
  await page.waitForFunction(() =>
    Boolean(window.__DECODIFY__?.scene.getScene('KhadokKitchen')?.scene.isActive()),
  );
}
export async function reachFight(page: Page) {
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
    return s.state.phase === 'door';
  });
  await page.keyboard.up('ArrowRight');
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).state.phase === 'fight',
  );
}
export async function driveLadyDon(page: Page) {
  await page.keyboard.down('j');
  const history: unknown[] = [];
  let prior = '';
  let jumps = 0,
    sprints = 0,
    punches = 0;
  for (let i = 0; i < 750; i++) {
    const d = await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
      return {
        phase: s.state.phase,
        lives: s.health.remaining,
        hp: s.state.hp,
        fps: s.game.loop.actualFps,
        x: s.player.x,
        ground: s.player.body.blocked.down,
        aim: s.state.aimX,
        clock: s.state.attackClock,
        pattern: s.encounter.pattern,
        windup: s.encounter.windup,
        slideCooldown: s.player.slide.cooldownMs,
        waves: s.encounter.waves.map((w: any) => w.x),
      };
    });
    if (d.phase !== 'fight') break;
    const change = `${d.lives}/${d.pattern}`;
    if (change !== prior) {
      history.push(d);
      prior = change;
    }
    expect(d.lives, JSON.stringify(history)).toBeGreaterThan(0);
    // Leave room to read the next wave after a forward counter. Standing on
    // its spawn point would require a frame-perfect response on software GL.
    if (d.pattern !== 1 && d.clock < d.windup - 200 && d.x > 650) {
      await page.keyboard.down('ArrowLeft');
      await page.keyboard.press('Shift');
      sprints++;
      await page.waitForTimeout(260);
      await page.keyboard.up('ArrowLeft');
      continue;
    }
    if (d.pattern === 1 && d.clock < d.windup + 600 && Math.abs(d.x - d.aim) < 140) {
      const key = d.aim < 550 ? 'ArrowRight' : 'ArrowLeft';
      await page.keyboard.down(key);
      await page.keyboard.press('Shift');
      sprints++;
      await page.waitForTimeout(260);
      await page.keyboard.up(key);
    }
    // React to approaching waves, not one already safely behind the cat. A
    // punch must be requested while grounded, before a jump lifts the body.
    const distance = Math.min(
      ...d.waves.map((x: number) => x - d.x).filter((x: number) => x > -35),
    );
    if (distance < 190 && d.ground && d.slideCooldown === 0) {
      await page.keyboard.down('ArrowRight');
      await page.waitForTimeout(35);
      await page.keyboard.press('f');
      punches++;
      await page.keyboard.up('ArrowRight');
    } else if (distance < 180 && d.ground) {
      await page.keyboard.press('Space', { delay: 180 });
      jumps++;
    }
    await page.waitForTimeout(55);
  }
  await page.keyboard.up('j');
  await page.waitForFunction(() =>
    ['cornered', 'rescue', 'practice'].includes(
      (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).state.phase,
    ),
  );
  return { jumps, sprints, punches };
}
export async function escapeKitchen(page: Page) {
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).state.phase === 'practice',
  );
  await page.keyboard.press('v');
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.x > 1000,
  );
  await page.keyboard.up('ArrowRight');
  await page.waitForFunction(
    () =>
      (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.vanish.cooldownMs === 0,
  );
  await page.keyboard.press('v');
  await page.keyboard.down('ArrowRight');
  await expect(
    page.getByRole('heading', { name: 'Two cats. A second life.', exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.keyboard.up('ArrowRight');
}
