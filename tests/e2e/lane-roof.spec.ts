import { test, expect, devices } from '@playwright/test';
import { freshRunner } from '../../src/khadok/runnerState';
import { seedKitchen, openKitchen, kitchenUrl } from './kitchen-driver';
import { freshKitchen } from '../../src/khadok/kitchenState';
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
const renderer =
  process.env.DECODIFY_E2E_CANVAS === '1'
    ? 'canvas'
    : process.env.DECODIFY_E2E_RENDERER === 'webgl'
      ? 'webgl'
      : 'auto';
test('both running cats stay within the selected lane during desktop and touch steering', async ({
  browser,
  baseURL,
}) => {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
        baseURL,
        ...(mobile
          ? { ...devices['Pixel 7'], deviceScaleFactor: 1 }
          : { viewport: { width: 1440, height: 900 } }),
      }),
      page = await context.newPage();
    try {
      await page.addInitScript(
        ({ earned, cp }) =>
          localStorage.setItem('khadok.progress.v1', JSON.stringify({ ...earned, partTwo: cp })),
        { earned, cp: { ...freshRunner(21), stage: 'chase' } },
      );
      await page.goto('/?lang=en' + (renderer === 'auto' ? '' : '&renderer=' + renderer));
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
      await page.locator('.khadok-runner').waitFor();
      for (const dir of ['left', 'right', 'right', 'left']) {
        if (mobile) await page.locator(`[data-action="${dir}"]`).tap();
        else await page.keyboard.press(dir === 'left' ? 'ArrowLeft' : 'ArrowRight');
        await page.waitForFunction(() => {
          const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any;
          return Math.abs(s.model.state.lane - s.model.x) < 0.4;
        });
        const info = await page.evaluate(() => {
          const box = (o: any) => {
            const r = o.getBounds();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          };
          const s = window.__DECODIFY__!.scene.getScene('KhadokPartTwo') as any,
            left = s.point(s.model.x - 0.5, 0.91).x,
            right = s.point(s.model.x + 0.5, 0.91).x;
          return {
            left,
            right,
            mimo: box(s.mimo),
            tuki: box(s.tuki),
            angle: s.mimo.angle,
            frame: s.mimo.frame.name,
            w: s.scale.gameSize.width,
          };
        });
        for (const cat of [info.mimo, info.tuki]) {
          expect(cat.x).toBeGreaterThan(info.left);
          expect(cat.x + cat.width).toBeLessThan(info.right);
          expect(cat.width).toBeLessThan((info.right - info.left) * 0.45);
        }
        expect(Math.abs(info.angle)).toBeLessThan(1);
        expect(info.tuki.x + info.tuki.width).toBeLessThan(info.mimo.x);
      }
    } finally {
      await context.close();
    }
  }
});
test('fresh Chapter 5 has no early Vanish or dancing; rescued kitchen teaches escape and roof owns celebration', async ({
  page,
}) => {
  await seedKitchen(page);
  await openKitchen(page);
  await expect(page.locator('.khadok-vanish-action')).toBeHidden();
  await expect(page.locator('.khadok-dance-action')).toBeHidden();
  await page.keyboard.press('v');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).player.vanish.active,
    ),
  ).toBe(false);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Return to main menu', exact: true }).click();
  await page.evaluate(
    (cp) => {
      const p = JSON.parse(localStorage.getItem('khadok.progress.v1')!);
      p.kitchen = cp;
      localStorage.setItem('khadok.progress.v1', JSON.stringify(p));
    },
    { ...freshKitchen(), phase: 'practice', hp: 6, position: { x: 470, y: 435 } },
  );
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.khadok-kitchen').waitFor();
  await expect(page.locator('.khadok-vanish-action')).toBeVisible();
  await expect(page.locator('.khadok-dance-action')).toBeHidden();
  await page.keyboard.press('b');
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).danceMs,
    ),
  ).toBe(0);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Return to main menu', exact: true }).click();
  await page.evaluate(
    (cp) => {
      const p = JSON.parse(localStorage.getItem('khadok.progress.v1')!);
      p.kitchen = cp;
      localStorage.setItem('khadok.progress.v1', JSON.stringify(p));
    },
    { ...freshKitchen(), phase: 'roof', hp: 6, position: { x: 420, y: 435 } },
  );
  await page.goto(kitchenUrl);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Walk together on the rooftop', exact: true }).click();
  await expect(page.locator('.khadok-dance-action')).toBeVisible();
  expect(
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
      return (
        s.back.texture.key === 'khadok.kitchen.roof' && s.roofRest.root.visible && !s.mother.visible
      );
    }),
  ).toBe(true);
  await page.locator('.khadok-dance-action').click();
  await expect.poll(() => page.evaluate(
    () => (window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any).danceMs,
  )).toBeGreaterThan(0);
  await page.keyboard.press('e');
  await page.getByRole('button', { name: 'Memories, then Part II →', exact: true }).click();
  await expect(page.locator('.khadok-runner')).toHaveAttribute('data-stage', 'montage');
});
