import { test, expect, devices } from '@playwright/test';
import { freshKitchen } from '../../src/khadok/kitchenState';
import {
  seedKitchen,
  openKitchen,
  reachFight,
  driveLadyDon,
  escapeKitchen,
  kitchenUrl,
  earnedKitchen,
  holdKitchenTouch,
} from './kitchen-driver';
test('rescue hands control back without snapping either cat to a new mark', async ({ page }) => {
  await seedKitchen(page, {
    ...freshKitchen(),
    phase: 'rescue',
    hp: 6,
    clock: 4800,
    position: { x: 470, y: 435 },
  });
  await openKitchen(page, true);
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).state.phase === 'practice',
  );
  const actors = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
    return { mimo: s.player.x, tuki: s.tuki.x };
  });
  expect(actors.mimo).toBeCloseTo(470, 0);
  expect(actors.tuki).toBeGreaterThan(600);
});
test('replaying and pausing preserves full kitchen scale; companion turns smoothly and dance cancels on movement', async ({
  page,
}) => {
  await seedKitchen(page, {
    ...freshKitchen(),
    phase: 'roof',
    hp: 6,
    position: { x: 340, y: 435 },
  });
  await openKitchen(page, true);
  await page.getByRole('button', { name: 'Replay the kitchen chapter', exact: true }).click();
  await reachFight(page);
  await page.keyboard.press('p');
  const back = await page.evaluate(() => {
    const b = (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).back;
    return { frame: b.frame.name, width: b.displayWidth, height: b.displayHeight };
  });
  expect(back).toEqual({ frame: '__BASE', width: 1280, height: 540 });
  await page.getByRole('button', { name: 'Return to main menu', exact: true }).click();
  await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('khadok.progress.v1')!);
    p.kitchen = { ...p.kitchen, phase: 'roof', hp: 6, lives: 3, position: { x: 360, y: 435 } };
    localStorage.setItem('khadok.progress.v1', JSON.stringify(p));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Walk together on the rooftop', exact: true }).click();
  await page.getByRole('button', { name: 'Little victory dance · B', exact: true }).click();
  await page.waitForTimeout(850);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).danceMs,
    ),
  ).toBeGreaterThan(0);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(900);
  await page.keyboard.up('ArrowRight');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).danceMs,
    ),
  ).toBe(0);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(1000);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(900);
  const follower = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
    return {
      gap: Math.abs(s.tuki.x - s.player.x),
      velocity: s.companion.velocity,
      frame: s.tuki.frame.name,
    };
  });
  expect(follower.gap).toBeLessThan(115);
  expect(Math.abs(follower.velocity)).toBeLessThan(25);
  expect(follower.frame).toBe(0);
  await page.getByRole('button', { name: 'Little victory dance · B', exact: true }).click();
  await page.keyboard.press('Space', { delay: 20 });
  await page.waitForTimeout(100);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).danceMs,
    ),
  ).toBe(0);
});
test('Chapter 5 is earned only after the lift and direct handoff initializes one saved kitchen', async ({
  page,
}) => {
  await page.goto(kitchenUrl);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play Chapter 5', exact: true })).toBeDisabled();
  await page.evaluate(
    (base) =>
      localStorage.setItem(
        'khadok.progress.v1',
        JSON.stringify({
          ...base,
          lift: {
            version: 1,
            stage: 3,
            symbols: 3,
            waves: 3,
            lives: 3,
            keepsake: true,
            position: { x: 780, y: 435 },
            pounceCooldown: 0,
            slideCooldown: 0,
          },
        }),
      ),
    earnedKitchen,
  );
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Fifth floor reached', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Follow the scent · Chapter 5', exact: true }).click();
  await page.waitForFunction(() =>
    Boolean(window.__DECODIFY__?.scene.getScene('KhadokKitchen')?.scene.isActive()),
  );
  await expect(page.locator('.khadok-interface')).toHaveCount(1);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).kitchen.phase,
    ),
  ).toBe('approach');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).back.frame.name,
    ),
  ).toBe('__BASE');
});
test('normal native play reaches fridge, survives Lady Don, saves Tuktuki rescue and escapes without defeating her', async ({
  page,
}) => {
  test.setTimeout(100000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await seedKitchen(page);
  await openKitchen(page);
  await reachFight(page);
  await expect(page.locator('.khadok-boss-hud')).toContainText('Lady Don');
  await expect(page.locator('.khadok-boss-hud progress')).toHaveAttribute('max', '12');
  const actions = await driveLadyDon(page);
  expect(actions.jumps + actions.punches).toBeGreaterThan(0);
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).state.phase === 'practice',
  );
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!));
  expect(before.vanish).toBe(true);
  expect(before.kitchen.hp).toBe(6);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Vanish · V', exact: true }).first()).toBeVisible();
  await escapeKitchen(page);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!));
  expect(save).toMatchObject({
    vanish: true,
    chapterFiveCleared: true,
    bestFish: 11,
    kitchen: { phase: 'roof', hp: 6 },
  });
  await page.getByRole('button', { name: 'Walk together on the rooftop', exact: true }).click();
  const x = await page.evaluate(
    () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).tuki.x,
  );
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowRight');
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).tuki.x),
  ).toBeGreaterThan(x);
  expect(errors).toEqual([]);
});
test('three real broom hits show retry; reload and retry restore visible controllable cats and three hearts', async ({
  page,
}) => {
  test.setTimeout(50000);
  await seedKitchen(page, { ...freshKitchen(), phase: 'fight', position: { x: 340, y: 435 } });
  await openKitchen(page, true);
  await expect(
    page.getByRole('heading', { name: 'Mimo needs a breather', exact: true }),
  ).toBeVisible({ timeout: 20000 });
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Mimo needs a breather', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Retry checkpoint', exact: true }).click();
  await expect(page.locator('.khadok-lives')).toHaveAttribute('aria-label', 'Hearts 3 / 3');
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(300);
  await page.keyboard.up('ArrowRight');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.x,
    ),
  ).toBeGreaterThan(200);
});
test('mobile rotation safely pauses Vanish, touch resumes escape and settings keep the ride frozen', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(60000);
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL }),
    page = await context.newPage();
  try {
    await seedKitchen(page, {
      ...freshKitchen(),
      phase: 'practice',
      hp: 6,
      position: { x: 360, y: 435 },
    });
    await openKitchen(page, true);
    await expect(page.locator('.khadok-rotate-tip')).toBeVisible();
    await page.getByRole('button', { name: 'Vanish', exact: true }).first().tap();
    await page.evaluate(() => document.exitFullscreen().catch(() => {}));
    await page.setViewportSize({ width: 915, height: 412 });
    await expect(page.getByRole('heading', { name: 'Paused', exact: true })).toBeVisible();
    const clock = await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.vanish.remainingMs,
    );
    await page.waitForTimeout(300);
    expect(
      await page.evaluate(
        () =>
          (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.vanish.remainingMs,
      ),
    ).toBe(clock);
    await page.getByRole('button', { name: 'Settings', exact: true }).tap();
    await expect(page.getByRole('slider', { name: 'Music', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Back to pause', exact: true }).tap();
    await page.getByRole('button', { name: 'Resume', exact: true }).tap();
    const buttons = page.locator(
      '.khadok-vanish-action,.khadok-pounce-action,.khadok-slide-action',
    );
    for (const b of await buttons.all()) {
      const box = await b.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await holdKitchenTouch(
      page,
      page.getByRole('button', { name: 'Move right', exact: true }),
      () =>
        page.waitForFunction(
          () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.x > 1000,
        ),
    );
    await page.waitForFunction(
      () =>
        (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.vanish.cooldownMs ===
        0,
    );
    await page.getByRole('button', { name: 'Vanish', exact: true }).first().tap();
    await holdKitchenTouch(
      page,
      page.getByRole('button', { name: 'Move right', exact: true }),
      () => page.getByRole('heading', { name: 'Two cats. A second life.', exact: true }).waitFor(),
    );
  } finally {
    await context.close();
  }
});
test('earned Vanish remains available on kitchen replay and survives reload before the ambush', async ({
  page,
}) => {
  await seedKitchen(page, {
    ...freshKitchen(),
    phase: 'roof',
    hp: 6,
    position: { x: 340, y: 435 },
  });
  await openKitchen(page, true);
  await page.getByRole('button', { name: 'Replay the kitchen chapter', exact: true }).click();
  await expect(page.locator('.khadok-kitchen')).toHaveAttribute('data-kitchen-phase', 'approach');
  await page.getByRole('button', { name: 'Vanish · V', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).vanish),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).state.phase,
    ),
  ).toBe('approach');
});
test('failed Lady Don art retries the earned kitchen and preserves the older collection', async ({
  page,
}) => {
  await seedKitchen(page);
  let allow = false;
  await page.route('**/lady-don-actions-v2*', (route) => {
    if (!allow) {
      return route.abort();
    }
    return route.continue();
  });
  await openKitchen(page);
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  allow = true;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.locator('.khadok-kitchen')).toHaveAttribute('data-kitchen-phase', 'approach');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).bestFish),
  ).toBe(11);
});

test('story skip advances one cinematic beat and cannot bypass combat or unlock Vanish early', async ({
  page,
}) => {
  await seedKitchen(page, { ...freshKitchen(), phase: 'door', position: { x: 760, y: 435 } });
  await openKitchen(page, true);
  await page.getByRole('button', { name: 'Skip scene · Enter', exact: true }).click();
  await expect(page.locator('.khadok-kitchen')).toHaveAttribute('data-kitchen-phase', 'fight');
  await page.keyboard.press('Enter');
  await expect(page.locator('.khadok-kitchen')).toHaveAttribute('data-kitchen-phase', 'fight');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!).vanish),
  ).not.toBe(true);
});

test('holding fish before pause does not resume firing until a fresh key press', async ({
  page,
}) => {
  await seedKitchen(page, { ...freshKitchen(), phase: 'fight', position: { x: 340, y: 435 } });
  await openKitchen(page, true);
  await page.keyboard.down('j');
  await page.waitForTimeout(100);
  await page.keyboard.press('p');
  const serial = await page.evaluate(
    () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).shotSerial,
  );
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.waitForTimeout(500);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).shotSerial,
    ),
  ).toBe(serial);
  await page.keyboard.up('j');
  await page.keyboard.press('j');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).shotSerial,
    ),
  ).toBeGreaterThan(serial);
});
test('settings cards are readable and all audio/accessibility/save controls fit desktop and rotated mobile sizes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(kitchenUrl);
  await page.getByRole('button', { name: 'Settings & accessibility', exact: true }).click();
  const view = page.locator('.khadok-settings');
  expect((await view.boundingBox())!.width).toBeGreaterThan(700);
  await expect(view.locator('.khadok-difficulty-choices [aria-pressed="true"]')).toHaveCount(1);
  const choiceColors = await view
    .locator('.khadok-difficulty-choices button')
    .evaluateAll((buttons) =>
      buttons.map((button) => ({
        selected: button.getAttribute('aria-pressed') === 'true',
        color: getComputedStyle(button).backgroundColor,
      })),
    );
  expect(choiceColors.find((choice) => choice.selected)!.color).not.toBe(
    choiceColors.find((choice) => !choice.selected)!.color,
  );
  await expect(page.getByRole('slider')).toHaveCount(3);
  const music = page.getByRole('slider', { name: 'Music', exact: true });
  await music.focus();
  await music.press('Home');
  await music.press('ArrowRight');
  await expect(music).toHaveValue('1');
  for (const viewport of [
    { width: 412, height: 839 },
    { width: 915, height: 412 },
  ]) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    for (const field of await view.locator('fieldset').all()) {
      const box = await field.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    }
  }
  await page.reload();
  await page.getByRole('button', { name: 'Settings & accessibility', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Music', exact: true })).toHaveValue('1');
});
for (const phase of ['door', 'cornered', 'rescue', 'escape', 'roof'] as const)
  test(`saved ${phase} checkpoint restores its own chapter and does not grant an early boss victory`, async ({
    page,
  }) => {
    const cp = {
      ...freshKitchen(),
      phase,
      hp: phase === 'door' ? 12 : 6,
      clock: phase === 'rescue' ? 2800 : 200,
      position: { x: phase === 'escape' ? 900 : 340, y: 435 },
    };
    await seedKitchen(page, cp);
    await openKitchen(page, true);
    await expect(page.locator('.khadok-kitchen')).toBeVisible();
    if (phase === 'rescue') await expect(page.locator('.khadok-caption')).toContainText('Tuktuki:');
    const s = await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
      return {
        visible: s.cat.visible,
        alpha: s.cat.alpha,
        hp: s.state.hp,
        chapter: JSON.parse(localStorage.getItem('khadok.progress.v1')!).chapterFiveCleared,
      };
    });
    expect(s.visible).toBe(true);
    expect(s.alpha).toBeGreaterThan(0);
    expect(s.hp).toBeGreaterThanOrEqual(6);
    expect(s.chapter === true).toBe(phase === 'roof');
  });

test('the fifth-floor doorway starts Chapter 5 through normal movement', async ({ page }) => {
  await page.addInitScript(
    (base) =>
      localStorage.setItem(
        'khadok.progress.v1',
        JSON.stringify({
          ...base,
          lift: {
            version: 1,
            stage: 3,
            symbols: 3,
            waves: 3,
            lives: 3,
            keepsake: true,
            position: { x: 780, y: 435 },
            pounceCooldown: 0,
            slideCooldown: 0,
          },
        }),
      ),
    earnedKitchen,
  );
  await page.goto(kitchenUrl);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Try Scent Sense on this floor' }).click();
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(
    () => (window.__DECODIFY__!.scene.getScene('KhadokLift') as any).player.x > 1000,
  );
  await page.keyboard.up('ArrowRight');
  await expect(page.locator('.khadok-talk-prompt')).toContainText('Chapter 5');
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__DECODIFY__?.scene.isActive('KhadokKitchen'));
  expect(
    await page.evaluate(() => !!JSON.parse(localStorage.getItem('khadok.progress.v1')!).kitchen),
  ).toBe(true);
});

test('rooftop onward route starts memories and reaches the chase without another menu', async ({
  page,
}) => {
  await seedKitchen(page, {
    ...freshKitchen(),
    phase: 'roof',
    hp: 6,
    position: { x: 980, y: 435 },
  });
  await openKitchen(page, true);
  await page.getByRole('button', { name: 'Walk together on the rooftop', exact: true }).click();
  const labels = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
    return s.roofRest.root.list
      .filter((o: any) => o.type === 'Text')
      .map((o: any) => ({
        width: o.frame.width * o.scaleX,
        height: o.frame.height * o.scaleY,
        resolution: o.style.resolution,
      }));
  });
  expect(labels).toHaveLength(2);
  for (const label of labels) {
    expect(label.width).toBeLessThan(600);
    expect(label.height).toBeLessThan(80);
    expect(label.resolution).toBe(1);
  }
  await page.keyboard.down('ArrowRight');
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'montage');
  await page.keyboard.up('ArrowRight');
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'chase', {
    timeout: 38000,
  });
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!));
  expect(save.chapterFiveCleared).toBe(true);
  expect(save.vanish).toBe(true);
  expect(save.bestFish).toBe(11);
});

test('smoke rescue progresses from surprise to shielding and coughing rather than surrender', async ({
  page,
}) => {
  await seedKitchen(page, {
    ...freshKitchen(),
    phase: 'rescue',
    hp: 6,
    clock: 2200,
    position: { x: 470, y: 435 },
  });
  await openKitchen(page, true);
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
    return s.mother.texture.key === 'khadok.kitchen.smoke' && s.mother.frame.name === 1;
  });
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
    return s.mother.frame.name === 2;
  });
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
    return s.state.phase === 'practice' && s.mother.frame.name === 3;
  });
  await page.screenshot({ path: 'docs/khadok/boli-qa/smoke-reaction-final.png' });
});

test('normal rooftop arrival waits for informed choice, then starts montage (Step 4B)', async ({
  page,
}) => {
  await seedKitchen(page, {
    ...freshKitchen(),
    phase: 'escape',
    hp: 6,
    position: { x: 1120, y: 435 },
    vanishMs: 2000,
    vanishCooldown: 5000,
  });
  await openKitchen(page, true);
  await page.keyboard.down('ArrowRight');
  await expect(
    page.getByRole('heading', { name: 'Two cats. A second life.', exact: true }),
  ).toBeVisible();
  await page.keyboard.up('ArrowRight');
  // No auto-depart: arrival + boundary readable until player chooses.
  await expect(page.locator('.khadok-card')).toContainText('Rooftop. Catch your breath');
  await page.waitForTimeout(5000);
  await expect(page.locator('.khadok-card')).toContainText('follow the paw prints');
  await page.getByRole('button', { name: 'Memories, then Part II →', exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'montage', {
    timeout: 15000,
  });
  await expect(page.locator('.khadok-runner')).toHaveCount(1);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('khadok.progress.v1')!).partTwo.stage,
    ),
  ).toBe('montage');
});
