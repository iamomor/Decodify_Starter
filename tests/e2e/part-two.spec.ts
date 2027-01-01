import { test, expect, devices } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  freshRunner,
  CHASE_MS,
  HELICOPTER,
  runnerRow,
  planeRows,
} from '../../src/khadok/runnerState';
const url =
  '/?' +
  (process.env.DECODIFY_E2E_CANVAS === '1'
    ? 'renderer=canvas&'
    : process.env.DECODIFY_E2E_RENDERER === 'webgl'
      ? 'renderer=webgl&'
      : '') +
  'lang=en';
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
async function open(page: any, cp: any) {
  await page.addInitScript(
    ({ base, cp }: any) => {
      if (sessionStorage.getItem('runner-seeded')) return;
      localStorage.setItem('khadok.progress.v1', JSON.stringify({ ...base, partTwo: cp }));
      sessionStorage.setItem('runner-seeded', '1');
    },
    { base: earned, cp },
  );
  await page.goto(url);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.khadok-runner').waitFor();
}
const read = async (page: any) => {
  await page.waitForFunction(() =>
    Boolean((window.__DECODIFY__?.scene.getScene('KhadokPartTwo') as any)?.model),
  );
  return page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
    return {
      ...s.model.snapshot(),
      x: s.model.x,
      jump: s.model.jumpMs,
      duck: s.model.duckMs,
      failed: s.model.failed,
      life: s.model.fight.life,
    };
  });
};
test('live language changes refresh runner controls, progress labels and pause without replacing the scene', async ({
  page,
}) => {
  await open(page, { ...freshRunner(83), stage: 'chase', fish: 9 });
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Language: বাংলা', exact: true }).click();
  const bn = JSON.parse(await readFile('src/khadok/locales/bn.json', 'utf8'));
  await page.getByRole('button', { name: bn.backToPause, exact: true }).click();
  await page.getByRole('button', { name: bn.resume, exact: true }).click();
  await expect(page.locator('.runner-hud>button')).toHaveText(bn.pause);
  await expect(page.locator('[data-action="punch"]')).toHaveText(bn.runnerShortpunch);
  await expect(page.locator('[data-action="punch"]')).toHaveAttribute('aria-label', bn.slideAction);
  await expect(page.locator('.runner-hud progress').first()).toHaveAttribute(
    'aria-label',
    bn.runnerProgress,
  );
  await expect(page.locator('.khadok-runner')).toHaveCount(1);
  expect((await read(page)).fish).toBe(9);
});

test('approaching child and tom-tom sprites retain their aspect and readable scale beside the cats', async ({
  browser,
  baseURL,
}) => {
  for (const kind of ['shehzad', 'tanim']) {
    const row = Array.from({ length: 60 }, (_, id) => runnerRow(63, id)).find((r) =>
      r.lanes.some((h) => h.kind === kind),
    )!;
    const context = await browser.newContext({ baseURL }),
      page = await context.newPage();
    try {
      await open(page, {
        ...freshRunner(63),
        stage: 'chase',
        elapsed: row.at - 1800,
        lastRow: row.id - 1,
        lane: row.safe,
      });
      await page.waitForFunction(
        (key) => {
          const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
          return s.pool.some(
            (o: any) =>
              o.visible &&
              o.texture.key === key &&
              o.displayHeight > s.mimo.displayHeight * (key === 'runner.children' ? 1.65 : 1.4),
          );
        },
        kind === 'tanim' ? 'runner.tomtom' : 'runner.children',
      );
      const ratio = await page.evaluate((kind) => {
        const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
        const o = s.pool
          .filter(
            (o: any) =>
              o.visible &&
              o.texture.key === (kind === 'tanim' ? 'runner.tomtom' : 'runner.children'),
          )
          .sort((a: any, b: any) => b.displayHeight - a.displayHeight)[0];
        return {
          height: o.displayHeight / s.mimo.displayHeight,
          width: o.displayWidth / s.mimo.displayWidth,
          aspect: o.displayWidth / o.displayHeight,
        };
      }, kind);
      if (kind === 'tanim') {
        expect(ratio.width).toBeGreaterThan(1.5);
        expect(ratio.aspect).toBeCloseTo(1);
      } else {
        expect(ratio.height).toBeGreaterThan(1.6);
        expect(ratio.aspect).toBeCloseTo(0.6);
      }
    } finally {
      await context.close();
    }
  }
});
test('unchanged runner warnings do not repeatedly mutate screen-reader live regions', async ({
  page,
}) => {
  await open(page, { ...freshRunner(4), stage: 'chase' });
  await page.waitForTimeout(250);
  const mutations = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let count = 0;
        const observer = new MutationObserver((records) => (count += records.length));
        document
          .querySelectorAll('.khadok-runner [role="status"]')
          .forEach((node) =>
            observer.observe(node, { childList: true, characterData: true, subtree: true }),
          );
        setTimeout(() => {
          observer.disconnect();
          resolve(count);
        }, 500);
      }),
  );
  expect(mutations).toBeLessThanOrEqual(2);
});
test('runner music respects the independent slider, saved mix and master mute without stacking players', async ({
  page,
}) => {
  await open(page, { ...freshRunner(39), stage: 'chase' });
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('slider', { name: 'Music', exact: true }).fill('21');
  await page.getByRole('button', { name: /^Master mute/ }).click();
  await page.getByRole('button', { name: 'Back to pause', exact: true }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect
    .poll(() => page.locator('audio[data-khadok-track="street"]').evaluate((a: any) => a.paused))
    .toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.mix.v1')!).music)).toBe(
    0.21,
  );
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /^Master mute/ }).click();
  await page.getByRole('button', { name: 'Back to pause', exact: true }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect
    .poll(() => page.locator('audio[data-khadok-track="street"]').evaluate((a: any) => a.paused))
    .toBe(false);
  const tracks = await page
    .locator('audio[data-khadok-track]')
    .evaluateAll((els: any[]) => els.map((a) => a.dataset.khadokTrack));
  expect(new Set(tracks).size).toBe(tracks.length);
  expect(
    Number(await page.locator('audio[data-khadok-track="street"]').getAttribute('data-mix-gain')),
  ).toBeLessThan(0.07);
});
test('Tuktuki remains visible beside Mimo in all three lanes rather than disappearing behind his silhouette', async ({
  page,
}) => {
  await open(page, { ...freshRunner(51), stage: 'chase' });
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowRight']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(1000);
    const cats = await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return {
        x: s.mimo.x,
        friendX: s.tuki.x,
        depthGap: Math.abs(s.mimo.y - s.tuki.y) / s.scale.gameSize.height,
        visible: s.tuki.visible,
        left: s.tuki.getBounds().left,
        right: s.tuki.getBounds().right,
        w: s.scale.gameSize.width,
      };
    });
    expect(cats.visible).toBe(true);
    expect(cats.depthGap).toBeLessThan(0.08);
    expect(cats.x - cats.friendX).toBeGreaterThan(cats.w * 0.07);
    expect(cats.left).toBeGreaterThanOrEqual(0);
    expect(cats.right).toBeLessThan(cats.w);
  }
});
test('a missing runner plate offers recovery and Escape cannot dismiss the error into an empty game', async ({
  page,
}) => {
  await page.route(/runner-roof-v3.*\.webp/, (route) => route.abort());
  await open(page, { ...freshRunner(41), stage: 'chase', fish: 18 });
  await expect(
    page.getByRole('heading', { name: 'The chapter could not open. Try again.', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await page.unroute(/runner-roof-v3.*\.webp/);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'chase');
  expect((await read(page)).fish).toBe(18);
});
test('Part II remains earned; montage uses authored animated shots and skip enters one saved runner with quiet music', async ({
  page,
}) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play Part II', exact: true })).toBeDisabled();
  await page.evaluate(
    (base) => localStorage.setItem('khadok.progress.v1', JSON.stringify(base)),
    earned,
  );
  await page.reload();
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Part II', exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'montage');
  expect(
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return (
        s.cinema.root.visible &&
        s.textures.exists('cinema.market') &&
        !s.textures.exists('runner.memory.5')
      );
    }),
  ).toBe(true);
  await page.getByRole('button', { name: 'Skip scene · Enter', exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'intro');
  await page.getByRole('button', { name: 'Skip scene · Enter', exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'chase');
  await expect(page.locator('.khadok-runner')).toHaveCount(1);
  expect((await read(page)).montageSeen).toBe(true);
  await page.waitForTimeout(1000);
  const audio = await page
    .locator('audio[data-khadok-track="street"]')
    .evaluate((a: any) => ({ paused: a.paused, gain: Number(a.dataset.mixGain) }));
  expect(audio.paused).toBe(false);
  expect(audio.gain).toBeGreaterThan(0);
  expect(audio.gain).toBeLessThan(0.2);
});
test('native lane, jump, duck and earned abilities respond; pause freezes clocks and reload keeps fish/cooldowns', async ({
  page,
}) => {
  await open(page, { ...freshRunner(14), stage: 'chase' });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(180);
  expect((await read(page)).x).toBeGreaterThan(0.8);
  // Observe actual animated frames. A remote software-GPU read may arrive
  // after the jump apex, so a single later sample cannot measure jump height.
  await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
    s.jumpReview = { lift: 0, frames: 0 };
    const sample = () => {
      if (s.model.jumpMs > 0) {
        s.jumpReview.frames++;
        s.jumpReview.lift = Math.max(s.jumpReview.lift, s.point(s.model.x, 0.91).y - s.mimo.y);
      }
    };
    s.events.on('postupdate', sample);
    s.events.once('shutdown', () => s.events.off('postupdate', sample));
  });
  await page.keyboard.press('Space', { delay: 100 });
  await page.waitForTimeout(200);
  const leap = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
    return { ...s.jumpReview, width: s.scale.gameSize.width };
  });
  expect(leap.frames).toBeGreaterThan(0);
  expect(leap.lift).toBeGreaterThan(leap.width * 0.1);
  await page.keyboard.press('ArrowDown');
  expect((await read(page)).duck).toBeGreaterThan(0);
  await page.keyboard.press('q');
  await page.keyboard.press('Shift');
  await page.keyboard.press('f');
  await page.keyboard.press('v');
  await page.keyboard.press('p');
  const before = await read(page);
  await page.waitForTimeout(250);
  expect((await read(page)).elapsed).toBe(before.elapsed);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('slider')).toHaveCount(3);
  await page.getByRole('button', { name: 'Back to pause', exact: true }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.keyboard.press('p');
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const after = await read(page);
  expect(after.elapsed).toBeGreaterThanOrEqual(before.elapsed);
  expect(after.cooldowns.vanish).toBeGreaterThan(0);
  expect(after.fish).toBe(before.fish);
});
test('pressure failure has a safe checkpoint retry without erasing fish or returning to Part I', async ({
  page,
}) => {
  await open(page, {
    ...freshRunner(9),
    stage: 'chase',
    elapsed: 92200,
    lastRow: 28,
    fish: 36,
    pressure: 100,
  });
  await expect(page.getByRole('heading', { name: 'Caught on camera!', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Retry checkpoint', exact: true }).click();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(150);
  const s = await read(page);
  expect(s.elapsed).toBeLessThan(92200);
  expect(s.fish).toBe(36);
  expect(s.failed).toBe(false);
  expect(s.lane).toBe(-1);
});
test('mobile portrait and landscape have real touch targets, swipe and safe orientation pause', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL }),
    page = await context.newPage();
  try {
    await open(page, { ...freshRunner(21), stage: 'chase' });
    await page.locator('[data-action="right"]').tap();
    await page.waitForTimeout(180);
    expect((await read(page)).lane).toBe(1);
    await page.locator('[data-action="jump"]').tap();
    expect((await read(page)).jump).toBeGreaterThan(0);
    const touch = await context.newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 270, y: 350 }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 180, y: 350 }],
    });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => (await read(page)).lane).toBe(0);
    await page.evaluate(() => document.exitFullscreen().catch(() => {}));
    await page.setViewportSize({ width: 915, height: 412 });
    await expect(page.getByRole('heading', { name: 'Paused', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Resume', exact: true }).tap();
    for (const button of await page.locator('.runner-controls button:visible').all()) {
      const r = await button.boundingBox();
      expect(r!.height).toBeGreaterThanOrEqual(44);
      expect(r!.x).toBeGreaterThanOrEqual(0);
      expect(r!.x + r!.width).toBeLessThanOrEqual(916);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  } finally {
    await context.close();
  }
});

test('a legacy finale checkpoint restores the same phase and keeps the campaign rewards', async ({
  page,
}) => {
  await open(page, {
    ...freshRunner(91),
    stage: 'finale',
    elapsed: CHASE_MS,
    lastRow: 175,
    bossPhase: 1,
    bossTargets: 2,
    fish: 87,
  });
  await expect(page.locator('.runner-caption')).toContainText('Jab then kick');
  await page.keyboard.press('p');
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const s = await read(page);
  expect(s.bossPhase).toBe(1);
  expect(s.bossTargets).toBe(2);
  expect(s.fish).toBe(87);
  const old = await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!));
  expect(old.chapterOneCleared && old.chapterTwoCleared && old.vanish && old.slidePunch).toBe(true);
  expect(old.bestFish).toBe(11);
});
test('helicopter telegraph and foam sequence stay readable with reduced effects and resume in the same route', async ({
  page,
}) => {
  await open(page, {
    ...freshRunner(19),
    stage: 'chase',
    elapsed: HELICOPTER.start - 2000,
    lastRow: Math.floor((HELICOPTER.start - 2000 - 10500) / 2850),
  });
  await expect(page.locator('.runner-warning')).toContainText('helicopter');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).heli.visible,
    ),
  ).toBe(true);
  await page.keyboard.press('p');
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  expect((await read(page)).elapsed).toBeGreaterThan(HELICOPTER.start - 2100);
  await page.keyboard.press('Shift');
  expect((await read(page)).cooldowns.pounce).toBeGreaterThan(0);
});
test('midnight arrival, keyboard duel and saved shared ending', async ({ page }) => {
  test.setTimeout(120000);
  if (process.env.DECODIFY_E2E_RENDERER === 'webgl')
    await page.setViewportSize({ width: 800, height: 450 });
  await open(page, { ...freshRunner(5), stage: 'rescue', elapsed: CHASE_MS, lastRow: 91 });
  await expect(page.locator('.runner-caption')).toContainText('out of breath');
  await page.keyboard.press('Enter');
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'finale');
  // Software WebGL can take longer than the guard window for a Playwright round trip.
  // Dispatch through the canvas on animation frames. Canvas runs use native Playwright presses.
  if (process.env.DECODIFY_E2E_RENDERER === 'webgl') {
    await page.evaluate(async () => {
      const scene = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      const f = scene.model.fight;
      while (!f.victory && f.life && f.time < 45000) {
        const code =
          f.next < (f.heavy ? 300 : 520)
            ? 'KeyL'
            : f.move || f.next < 650
              ? ''
              : f.gap > 0.175
                ? f.cooldown.slide
                  ? 'ArrowRight'
                  : 'KeyF'
                : f.combo % 2
                  ? 'KeyK'
                  : 'KeyJ';
        if (code)
          for (const type of ['keydown', 'keyup'])
            scene.game.canvas.dispatchEvent(
              new KeyboardEvent(type, { code, bubbles: true, cancelable: true }),
            );
        await new Promise(requestAnimationFrame);
      }
      if (!f.victory) throw Error('Duel lost or stalled');
    });
  } else
    for (let i = 0; i < 300; i++) {
      const info = await page.evaluate(() => {
        const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
        const f = s.model.fight;
        return {
          life: f.life,
          heavy: f.heavy,
          next: f.next,
          gap: f.gap,
          move: f.move,
          combo: f.combo,
          victory: f.victory,
          slide: f.cooldown.slide,
        };
      });
      if (info.victory) break;
      expect(info.life).toBeGreaterThan(0);
      if (info.next < (info.heavy ? 315 : 570)) await page.keyboard.press('l');
      else if (!info.move) {
        if (info.next > 630)
          await page.keyboard.press(
            info.gap > 0.175 ? (info.slide ? 'ArrowRight' : 'f') : info.combo % 2 ? 'k' : 'j',
          );
      }
      await page.waitForTimeout(85);
    }
  await expect(page.locator('.runner-caption')).toContainText('You win');
  await expect(page.locator('.runner-caption')).toContainText('courage');
  await expect(page.locator('.runner-caption')).toContainText('drumstick');
  await expect(page.locator('.cox-film canvas')).toBeVisible({ timeout: 25000 });
  await page.getByRole('button', { name: 'Skip ending' }).click();
  await expect(
    page.getByRole('heading', { name: 'Mission Murgi: everyone gets a share', exact: true }),
  ).toBeVisible();
  const s = await read(page);
  expect(s.bossPhase).toBe(3);
  expect(s.meat).toBe('shared');
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Mission Murgi: everyone gets a share', exact: true }),
  ).toBeVisible();
});

test('paper plane boards both cats and restores the flight on Continue', async ({ page }) => {
  const row = runnerRow(43, planeRows(43)[0]);
  await open(page, {
    ...freshRunner(43),
    stage: 'chase',
    elapsed: row.at - 1300,
    lastRow: row.id - 1,
    lane: row.safe,
  });
  await expect.poll(async () => (await read(page)).takeoff).toBe(row.at);
  await page.keyboard.press('p');
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect.poll(async () => (await read(page)).takeoff).toBe(row.at);
  const info = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
    return [s.back.texture.key, s.mimo.frame.name, s.tuki.frame.name, s.lady.visible];
  });
  expect(info.map(String)).toEqual(['runner.plate.8', '1', '3', 'false']);
});
test('helicopter clears street actors and switches the music then lands', async ({ page }) => {
  await open(page, {
    ...freshRunner(43),
    stage: 'chase',
    elapsed: 196000,
    lastRow: 65,
    takeoff: runnerRow(43, 44).at,
  });
  const scene = () =>
    page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return [
        s.lady.visible,
        s.heli.visible,
        s.music.forcedTheme,
        s.pool.filter((i: any) => i.visible).length,
      ];
    });
  await expect.poll(scene).toEqual([false, true, 'boss', 0]);
  await expect
    .poll(async () => (await scene()).slice(0, 3), { timeout: 10000 })
    .toEqual([true, false, 'street']);
  expect((await read(page)).takeoff).toBeUndefined();
});
test('ground pursuit defeat can reload directly into a controllable checkpoint', async ({
  page,
}) => {
  await open(page, {
    ...freshRunner(43),
    stage: 'chase',
    elapsed: 151000,
    lastRow: 49,
    pressure: 100,
    fish: 27,
  });
  await expect(page.locator('.runner-retry')).toContainText('airplane mode');
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.khadok-runner').waitFor();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await read(page)).lane).toBe(1);
  const s = await read(page);
  expect(s.failed).toBe(false);
  expect(s.pressure).toBeLessThan(20);
  expect(s.fish).toBe(27);
});

test('touch duel retries the phase and follows Mimo through dash, slide and vanish', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    deviceScaleFactor: 1,
    baseURL,
  });
  try {
    const page = await context.newPage();
    await open(page, {
      ...freshRunner(5),
      stage: 'finale',
      elapsed: CHASE_MS,
      lastRow: 91,
      bossHp: 80,
      bossPhase: 1,
      pressure: 99,
      fish: 25,
    });
    await page.getByRole('button', { name: 'Retry checkpoint', exact: true }).tap();
    const state = await read(page);
    expect(state.life).toBe(100);
    expect(state.fish).toBe(25);
    expect(state.bossPhase).toBe(1);
    for (const action of ['pounce', 'punch', 'vanish']) {
      const b = page.locator('[data-action="' + action + '"]');
      await b.tap();
      await expect(b).toBeDisabled({ timeout: 900 });
      await page.waitForTimeout(680);
    }
    expect(
      await page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.fight.follower,
      ),
    ).toBeGreaterThan(0.14);
  } finally {
    await context.close();
  }
});

test('touch credits use ending music, pause, save and replay the gift', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL });
  try {
    const page = await ctx.newPage();
    await open(page, {
      ...freshRunner(4),
      stage: 'ending',
      elapsed: CHASE_MS,
      clock: 19000,
      bossPhase: 3,
      bossHp: 0,
      meat: 'shared',
    });
    await expect(page.locator('.cox-film canvas')).toBeVisible();
    const song = page.locator('audio[data-khadok-track="ending"]');
    await expect
      .poll(() => song.evaluate((a: HTMLAudioElement) => a.currentTime))
      .toBeGreaterThan(130);
    await page.locator('.runner-hud button').tap();
    const paused = (await read(page)).clock;
    await page.waitForTimeout(250);
    expect((await read(page)).clock).toBe(paused);
    await page.reload();
    await page.getByRole('button', { name: 'Continue', exact: true }).tap();
    await expect(page.locator('.cox-film canvas')).toBeVisible();
    expect((await read(page)).clock).toBeGreaterThanOrEqual(paused);
    await page.locator('.runner-skip').tap();
    await page.getByRole('button', { name: 'Replay the ending' }).tap();
    await expect(page.locator('.runner-caption')).toContainText('You win');
    await expect(page.locator('.runner-caption')).toContainText('courage');
    await expect(page.locator('.runner-caption')).toContainText('drumstick');
    expect((await read(page)).meat).toBe('shared');
  } finally {
    await ctx.close();
  }
});

test('the final credit fades into a durable ending without any input', async ({ page }) => {
  await open(page, {
    ...freshRunner(4),
    stage: 'ending',
    elapsed: CHASE_MS,
    clock: 55200,
    bossPhase: 3,
    bossHp: 0,
    meat: 'shared',
  });
  await expect(page.locator('.cox-film strong')).toContainText('Thank you');
  await expect(
    page.getByRole('heading', { name: 'Mission Murgi: everyone gets a share' }),
  ).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.cox-film canvas')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Replay the ending' })).toBeVisible();
  expect((await read(page)).clock).toBe(60000);
});

test('runner checkpoint retry and full replay preserve earned campaign abilities', async ({
  page,
}) => {
  await open(page, { ...freshRunner(4), stage: 'chase', elapsed: 61000, lastRow: 18, fish: 27 });
  await page.keyboard.press('p');
  await expect(page.locator('.khadok-pause-fact')).toBeVisible();
  await page.getByRole('button', { name: 'Retry checkpoint', exact: true }).click();
  let s = await read(page);
  expect(s.fish).toBe(27);
  expect(s.elapsed).toBeLessThan(61000);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Replay the run from the start', exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'montage');
  s = await read(page);
  expect(s.elapsed).toBe(0);
  expect(s.fish).toBe(0);
  const progress = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('khadok.progress.v1')!),
  );
  expect(progress.slidePunch && progress.vanish && progress.chapterFiveCleared).toBe(true);
  await expect(page.locator('.khadok-runner')).toHaveCount(1);
});
