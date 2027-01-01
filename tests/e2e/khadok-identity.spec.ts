import { expect, test } from '@playwright/test';
import { startRhythm, rhythmTap } from './rhythm-driver';

test('retired campaign URL opens five-option Khadok menu with exact credits', async ({ page }) => {
  await page.goto('/?campaign=decodify&renderer=canvas&lang=en');
  await expect(page).toHaveTitle('Journey of Mimo Tuktuki Khadok');
  await expect(page.locator('.khadok-menu nav button')).toHaveCount(6);
  expect(await page.evaluate(() => Object.keys(window.__DECODIFY__!.scene.keys))).not.toContain(
    'LevelSelect',
  );
  await page.getByRole('button', { name: 'Credits', exact: true }).click();
  for (const name of [
    'WeCantCode',
    'Md. Iftee Raiyan',
    'Mohd. Omor Faruk',
    'Ahnaf Chowdhury',
    'Apurbo Kumar Shill',
  ])
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByText('East West University', { exact: true })).toHaveCount(1);
  await expect(page.locator('.khadok-menu')).not.toContainText('Play original');
});

test('nearby dialogue dismisses on walking away and rhythm resumes after exit and reload', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('khadok.street-checkpoint.v1'))
      localStorage.setItem(
        'khadok.street-checkpoint.v1',
        JSON.stringify({
          tile: { x: 78, y: 13 },
          fish: [],
          helpedLocalCat: false,
          solvedRhythm: false,
        }),
      );
  });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(() =>
    Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down),
  );
  // Fixture places Mimo on safe ground; native input drives the actual interaction.
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    if (s.player.x < 2650) return false;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
    return true;
  });
  await page.keyboard.up('ArrowRight');
  await expect(page.locator('.khadok-caption')).toContainText('Mimo! Want me to open the shutter?');
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    if (s.player.x > 2500) return false;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft' }));
    return true;
  });
  await page.keyboard.up('ArrowLeft');
  await expect(page.locator('.khadok-caption')).toBeHidden();
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    if (s.player.x < 2650) return false;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
    return true;
  });
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('e');
  await page.getByRole('button', { name: 'Next line' }).click();
  await page.getByRole('button', { name: 'Try Saiful’s sound trail' }).click();
  await startRhythm(page, true);
  for (let i = 0; i < 5; i++) await rhythmTap(page, true);
  await page.getByRole('button', { name: 'Return to street' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(() =>
    Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down),
  );
  expect(
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('Khadok') as any;
      return [s.rhythm.round, s.rhythm.hits, s.usedUntimed];
    }),
  ).toEqual([1, 2, true]);
});

test('a fresh campaign locks all later chapters; earned progress opens only its next route', async ({
  page,
}) => {
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await expect(page.locator('button[data-locked="true"]')).toHaveCount(5);
  for (const button of await page.locator('button[data-locked="true"]').all())
    await expect(button).toBeDisabled();
  await page.screenshot({ path: 'docs/khadok/boli-qa/chapter-locks-final.png' });
  await page.evaluate(() =>
    localStorage.setItem(
      'khadok.progress.v1',
      JSON.stringify({ version: 1, chapterOneCleared: true, bestFish: 4 }),
    ),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await expect(page.locator('button[data-locked="true"]')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Play Chapter 2', exact: true })).toBeEnabled();
  const rewards = [
    { chapterTwoCleared: true },
    { shaonDefeated: true, slidePunch: true },
    { chapterFourCleared: true },
    { chapterFiveCleared: true, vanish: true },
  ];
  for (let i = 0; i < rewards.length; i++) {
    await page.evaluate((reward) => {
      const p = JSON.parse(localStorage.getItem('khadok.progress.v1')!);
      localStorage.setItem('khadok.progress.v1', JSON.stringify({ ...p, ...reward }));
    }, rewards[i]);
    await page.reload();
    await page.getByRole('button', { name: 'Chapters', exact: true }).click();
    await expect(page.locator('button[data-locked="true"]')).toHaveCount(3 - i);
  }
});
