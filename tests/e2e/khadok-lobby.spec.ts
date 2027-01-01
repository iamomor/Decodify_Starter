import { devices, expect, test } from '@playwright/test';
import type { GameScene } from '@/scenes/GameScene';

test('Khadok lobby uses Echo Meow, sorts parcels and saves the stamp', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    if (localStorage.getItem('khadok.progress.v1')) return;
    localStorage.setItem('khadok.progress.v1', JSON.stringify({
      version: 1, chapterOneCleared: true, bestFish: 3, story: { helpedLocalCat: true },
    }));
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 2', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await press('p');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const pausedAt = await page.evaluate(() =>
    (window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene).player.x);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(200);
  await page.keyboard.up('ArrowRight');
  expect(await page.evaluate(() =>
    (window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene).player.x)).toBe(pausedAt);
  expect(await page.evaluate(() =>
    (window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene & { streetAudio: { state: string } }).streetAudio.state)).toBe('paused');
  await expect(page.getByRole('dialog', { name: 'Paused' }).getByRole('button')).toHaveCount(5);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('slider')).toHaveCount(3);
  await page.getByRole('button', { name: 'Back to pause' }).click();
  await press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  // Pace native transitions across game frames, including focus changes after a modal.
  async function press(key: string): Promise<void> {
    await page.keyboard.press(key, { delay: 60 });
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  }

  let direction = '';
  async function walk(x: number): Promise<void> {
    const current = await page.evaluate(() =>
      (window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene).player.x);
    direction = current < x ? 'ArrowRight' : 'ArrowLeft';
    await page.keyboard.down(direction);
    await page.waitForFunction(({ x, direction }) => {
      const scene = window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene;
      if (direction === 'ArrowRight' ? scene.player.x < x : scene.player.x > x) return false;
      window.dispatchEvent(new KeyboardEvent('keyup', { code: direction }));
      return true;
    }, { x, direction });
    await page.keyboard.up(direction);
  }

  await walk(318);
  await press('e');
  await expect(page.getByRole('dialog', { name: 'Darwan Mama' })).toBeVisible();
  await page.getByRole('button', { name: 'Square 2' }).click();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Square 4' }).click();
  await page.getByRole('button', { name: 'Square 1' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await walk(662);
  await page.keyboard.down('q');
  try {
    await expect(page.getByText('The sorting room is open.', { exact: false })).toBeVisible();
  } finally { await page.keyboard.up('q'); }
  await press('Escape');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Restart lobby puzzle' }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await expect(page.getByText('Speak with Darwan Mama at the desk.')).toBeVisible();
  await walk(318);
  await press('e');
  await page.getByRole('button', { name: 'Square 4' }).click();
  await page.getByRole('button', { name: 'Square 1' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await walk(662);
  await page.keyboard.down('q');
  try {
    await expect(page.getByText('The sorting room is open.', { exact: false })).toBeVisible();
  } finally { await page.keyboard.up('q'); }
  await walk(950);
  await press('e');
  await expect(page.getByText('Carrying Cloth.', { exact: false })).toBeVisible();
  await walk(1140);
  await press('e');
  // A second pickup keeps the held parcel instead of teleporting it away.
  await expect(page.getByText('Carrying Cloth.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!).carried)).toBe(0);
  await walk(950);
  await press('e');
  await expect(page.getByText('Carrying Cloth.', { exact: false })).toBeVisible();
  await walk(1560);
  await press('e');
  await expect(page.getByText('That shelf takes Books. You are still holding Cloth.')).toBeVisible();
  await walk(1460);
  await press('e');
  await expect(page.getByText('Deliver the parcels · 1 / 3')).toBeVisible();
  await walk(1140);
  await press('e');
  await page.reload();
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 2', exact: true }).click();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  await expect(page.getByText('Carry Tea to the ● shelf. Press E to place it.')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!)))
    .toMatchObject({ paperwork: true, opened: true, sorted: [0], carried: 1 });
  await page.screenshot({ path: 'docs/khadok/chapter-02-definitive-qa/lobby-resumed-desktop.png' });
  await walk(1680);
  await press('e');
  await page.getByRole('button', { name: 'Turn the cup upside down' }).click();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Cup upright · lid on top' }).click();
  await walk(1310);
  await press('e');
  await walk(1560);
  await press('e');
  await page.getByRole('button', { name: 'Big book below · small book above' }).click();
  await expect(page.getByText('Ask Mota Ifti to inspect the parcels.')).toBeVisible();
  await walk(2035);
  await press('e');
  await page.getByRole('button', { name: '● Circle · Tea' }).click();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: '◆ Diamond · Cloth' }).click();
  await page.getByRole('button', { name: '● Circle · Tea' }).click();
  await page.getByRole('button', { name: '✦ Paw star · Books' }).click();
  await page.getByRole('button', { name: 'Stamp the form' }).click();
  await expect(page.getByText('Khadok Pounce unlocked')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!))).toMatchObject({ practice: true });
  await page.getByRole('button', { name: 'Try Pounce on the soft runner' }).click();
  for (const [index, x] of [2470, 2750, 3030].entries()) {
    await walk(x - 75);
    await expect(page.getByRole('button', { name: 'Pounce', exact: true })).toBeEnabled();
    await press('Shift');
    if (index < 2) await page.waitForFunction(mask =>
      JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!).practiceHits === mask, (1 << (index + 1)) - 1);
  }
  await expect(page.getByRole('dialog', { name: 'Chapter clear' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('khadok.lobby-checkpoint.v1'))).toBeNull();
  await press('p');
  await expect(page.getByRole('dialog', {name:'Paused',exact:true})).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('khadok.lobby-checkpoint.v1'))).toBeNull();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await expect(page.getByRole('button',{name:'Finish without practice',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Back to pause'}).click();
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Chapter clear'})).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('khadok.lobby-checkpoint.v1'))).toBeNull();
  await page.screenshot({ path: 'docs/khadok/chapter-02-definitive-qa/completion.png' });
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!)))
    .toMatchObject({ version: 1, chapterOneCleared: true, chapterTwoCleared: true, bestFish: 3 });
  expect(errors).toEqual([]);
});

test('Bangla lobby supports touch movement, pause settings and puzzle reset on mobile', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  try {
    await page.addInitScript(() => localStorage.setItem('khadok.progress.v1', JSON.stringify({
      version: 1, chapterOneCleared: true, bestFish: 0, story: { helpedLocalCat: false },
    })));
    await page.goto('/?renderer=canvas');
    await page.getByRole('button', { name: 'অধ্যায় নির্বাচন', exact: true }).tap();
    await page.getByRole('button', { name: 'দ্বিতীয় অধ্যায় খেলো' }).tap();
    await page.getByRole('button', { name: 'লবিতে ঢোকো' }).tap();
    const right = page.getByRole('button', { name: 'ডানে যাও', exact: true });
    const cdp = await context.newCDPSession(page);
    const bounds = (await right.boundingBox())!;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{
      x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2,
    }] });
    await page.waitForFunction(() =>
      (window.__DECODIFY__!.scene.getScene('KhadokLobby') as GameScene).player.x >= 315);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.getByRole('button', { name: 'দারোয়ান মামার সঙ্গে কথা বলো', exact: true }).tap();
    await expect(page.getByRole('dialog', { name: 'দারোয়ান মামা' })).toBeVisible();
    await page.screenshot({ path: 'docs/khadok/chapter-02-definitive-qa/lobby-mobile-bangla.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByRole('button', { name: 'ঘর ৪', exact:true }).tap();
    await page.getByRole('button', { name: 'ঘর ১' }).tap();
    await page.getByRole('button', { name: 'এগিয়ে চলো', exact: true }).tap();
    await page.keyboard.press('p');
    await page.getByRole('button', { name: 'সেটিংস', exact: true }).tap();
    await expect(page.getByRole('slider')).toHaveCount(3);
    await page.getByRole('button', { name: 'লবির ধাঁধা আবার শুরু করো' }).tap();
    await page.getByRole('button', { name: 'লবিতে ঢোকো' }).tap();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.lobby-checkpoint.v1')!))).toMatchObject({paperwork:false,opened:false,sorted:[],position:{x:112,y:432}});
  } finally { await context.close(); }
});
