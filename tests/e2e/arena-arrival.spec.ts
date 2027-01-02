import { SETTINGS_KEY } from '../../src/config/game';
import { readFileSync } from 'node:fs';
const bn = JSON.parse(readFileSync('src/khadok/locales/bn.json', 'utf8'));
import { test, expect } from '@playwright/test';
import { freshRunner, CHASE_MS } from '../../src/khadok/runnerState';
const url = '/?renderer=canvas&lang=en';
const base = {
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
for (const [layout, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['landscape', { width: 915, height: 412 }],
  ['portrait', { width: 412, height: 915 }],
] as const) {
  test(`road arrival breathes, coughs, introduces Lady Don and hands off without a position snap (${layout})`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(
      (data) => {
        localStorage.setItem('khadok.progress.v1', JSON.stringify(data));
        (window as any).__arrivalPlays = [];
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          if (this.src.includes('mimo-arrival-cough'))
            (window as any).__arrivalPlays.push({ volume: this.volume, src: this.src });
          return play.call(this);
        };
      },
      { ...base, partTwo: { ...freshRunner(23), stage: 'rescue', elapsed: CHASE_MS } },
    );
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'rescue');
    await page.waitForFunction(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return s.model.state.clock > 2800;
    });
    const tired = await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return {
        lady: s.lady.visible,
        ring: s.previousBack.alpha,
        pose: s.mimo.frame.name,
        life: s.model.fight.life,
        hp: s.model.fight.hp,
        plays: (window as any).__arrivalPlays,
      };
    });
    expect(tired.lady).toBe(false);
    expect(tired.ring).toBeGreaterThan(0);
    expect(tired.pose).toBe(5);
    expect(tired.life).toBe(100);
    expect(tired.hp).toBe(120);
    expect(tired.plays).toHaveLength(1);
    expect(tired.plays[0].volume).toBeLessThan(0.5);
    await page.screenshot({ path: `docs/khadok/boli-qa/arena-${layout}-tired.png` });
    await page.keyboard.press('p');
    const frozen = await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.state.clock,
    );
    await page.waitForTimeout(250);
    expect(
      await page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.state.clock,
      ),
    ).toBe(frozen);
    expect(
      await page.evaluate(
        () =>
          (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).music.arrivalClip.paused,
      ),
    ).toBe(true);
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.waitForFunction(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return s.model.state.clock > 8500;
    });
    expect(
      await page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).lady.visible,
      ),
    ).toBe(true);
    await page.screenshot({ path: `docs/khadok/boli-qa/arena-${layout}-lady-arrival.png` });
    await page.waitForFunction(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return s.model.state.clock > 11200;
    });
    const before = await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return { x: s.mimo.x, lady: s.lady.x };
    });
    await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'finale');
    const after = await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return {
        x: s.mimo.x,
        lady: s.lady.x,
        plays: (window as any).__arrivalPlays.length,
        overflow: document.documentElement.scrollWidth - innerWidth,
        buttons: [...document.querySelectorAll('.runner-controls button')]
          .filter((b) => b.getClientRects().length)
          .map((b) => {
            const r = b.getBoundingClientRect();
            return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
          }),
      };
    });
    expect(Math.abs(after.x - before.x)).toBeLessThan(40);
    expect(Math.abs(after.lady - before.lady)).toBeLessThan(40);
    expect(after.plays).toBe(1);
    expect(after.overflow).toBe(0);
    expect(after.buttons).toHaveLength(9);
    await expect(page.getByRole('button', { name: 'Jump · ↑ / W' })).toBeEnabled();
    await page.keyboard.press(layout === 'portrait' ? 'w' : 'ArrowUp');
    await page.waitForFunction(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
      return s.model.fight.jumpHeight > 0.4 && s.mimo.y < s.scale.gameSize.height * 0.75;
    });
    for (const b of after.buttons) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(viewport.width + 1);
      expect(b.bottom).toBeLessThanOrEqual(viewport.height + 1);
      expect(b.h).toBeGreaterThanOrEqual(44);
      expect(b.w).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: `docs/khadok/boli-qa/arena-${layout}-fight.png` });
    expect(errors).toEqual([]);
  });
}

test('Bangla reduced-motion arrival resumes its saved beat and muted cough stays silent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 915, height: 412 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ data, key }) => {
      if (!sessionStorage.getItem('arrival-muted-seed')) {
        localStorage.setItem('khadok.progress.v1', JSON.stringify(data));
        sessionStorage.setItem('arrival-muted-seed', '1');
      }
      localStorage.setItem(key, JSON.stringify({ muted: true, reducedFx: true }));
      (window as any).__coughCalls = 0;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this.src.includes('mimo-arrival-cough')) (window as any).__coughCalls++;
        return play.call(this);
      };
    },
    {
      data: {
        ...base,
        partTwo: { ...freshRunner(23), stage: 'rescue', clock: 3400, elapsed: CHASE_MS },
      },
      key: SETTINGS_KEY,
    },
  );
  await page.goto('/?renderer=canvas&lang=bn');
  await page.getByRole('button', { name: bn.resumeGame, exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'rescue');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).mimo.angle,
    ),
  ).toBe(0);
  expect(await page.evaluate(() => (window as any).__coughCalls)).toBe(0);
  await page.screenshot({ path: 'docs/khadok/boli-qa/arena-landscape-bangla-reduced.png' });
  await page.keyboard.press('p');
  // Deterministic sync (Step 4B): pause() saves the exact clock.
  // Root cause of drift: clock kept advancing between the old
  // read and reload/resume under load. Assert against the saved
  // checkpoint, the actual restore source.
  const savedClock = await page.evaluate(() => {
    const clock = (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any)
      .model.state.clock;
    const saved = JSON.parse(localStorage.getItem('khadok.progress.v1')!);
    return { clock, saved: saved.partTwo.clock };
  });
  expect(savedClock.saved).toBe(savedClock.clock);
  const clock = savedClock.saved;
  await page.reload();
  await page.getByRole('button', { name: bn.resumeGame, exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'rescue');
  const restored = await page.evaluate(
    () => (window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any).model.state.clock,
  );
  // Restored beat: never rewound before the saved clock, never
  // skipped ahead to finale; forward drift is only resume frames.
  expect(restored).toBeGreaterThanOrEqual(clock);
  expect(restored).toBeLessThan(11200);
  expect(await page.evaluate(() => (window as any).__coughCalls)).toBe(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'finale');
});
