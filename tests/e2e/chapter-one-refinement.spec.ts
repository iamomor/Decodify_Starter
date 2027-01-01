import { expect, test, devices } from '@playwright/test';
import { rhythmTap } from './rhythm-driver';
async function street(page: any) {
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 1', exact: true }).click();
  await page.getByRole('button', { name: 'Skip opening' }).click();
  await page.waitForFunction(() =>
    Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down),
  );
}
test('minimal HUD, five-choice pause (with mute) and real independent audio/settings persist without resuming', async ({
  page,
}) => {
  await street(page);
  await expect(page.getByRole('button', { name: 'Interact', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hint', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Move right' })).toBeHidden();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button')).toHaveCount(5);
  await expect(page.getByRole('slider')).toHaveCount(0);
  const before = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return [s.player.x, s.player.y, s.trail.phase, s.rhythm.hits];
  });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  for (const [name, value] of [
    ['Music', '21'],
    ['Ambience', '37'],
    ['Sound effects', '62'],
  ])
    await page.getByRole('slider', { name, exact: true }).fill(value);
  await page.waitForTimeout(500);
  const mix = await page.evaluate(() => {
    const s = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return {
      music: s.streetAudio.music.gain.value,
      ambience: s.streetAudio.ambience.gain.value,
      effects: s.streetAudio.drum.gain.value,
      mode: s.mode,
      body: [s.player.x, s.player.y, s.trail.phase, s.rhythm.hits],
      saved: JSON.parse(localStorage.getItem('khadok.mix.v1')!),
    };
  });
  expect(mix.mode).toBe('paused');
  expect(mix.body).toEqual(before);
  expect(mix.saved).toEqual({ music: 0.21, ambience: 0.37, effects: 0.62 });
  // Read live DSP gains while audible; Chromium may suspend automation in a silent graph.
  await page.getByRole('button', { name: 'Back to pause' }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('Khadok') as any).streetAudio.music.gain.value,
      ),
    )
    .toBeCloseTo(0.21, 2);
  const live = await page.evaluate(() => {
    const a = (window.__DECODIFY__!.scene.getScene('Khadok') as any).streetAudio;
    return [a.ambience.gain.value, a.drum.gain.value];
  });
  expect(live[0]).toBeCloseTo(0.37, 2);
  expect(live[1]).toBeCloseTo(0.62, 2);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Master mute · Off' }).click();
  await expect(page.getByRole('button', { name: 'Master mute · On' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Visual effects · On' }).click();
  expect(
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('Khadok') as any,
        n = s.children.list.length;
      s.burst(200, 400, 0xffcc66, 5);
      return s.children.list.length - n;
    }),
  ).toBe(0);
  await page.getByRole('button', { name: 'Visual effects · Off' }).click();
  expect(
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('Khadok') as any,
        n = s.children.list.length;
      s.burst(200, 400, 0xffcc66, 5);
      return s.children.list.length - n;
    }),
  ).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Visual effects · On' }).click();
  await page.getByRole('button', { name: 'Reduce motion · Off' }).click();
  await page.getByRole('button', { name: 'Ambient captions · On' }).click();
  await page.getByRole('button', { name: 'Untimed assistance · Off' }).click();
  await page.getByRole('button', { name: 'Back to pause' }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('Khadok') as any).mode),
  ).toBe('playing');
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('Khadok') as any).streetAudio.out.gain.value,
    ),
  ).toBeLessThan(0.001);
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('Khadok') as any).birds.visible),
  ).toBe(false);
  await page.evaluate(() =>
    (window.__DECODIFY__!.scene.getScene('Khadok') as any).player.body.reset(2650, 432),
  );
  await expect(page.getByRole('button', { name: 'E Talk to Saiful' })).toBeVisible();
  // Step 1 policy: prompt + protected caption may show (2 surfaces max);
  // the objective chip yields instead of stacking a third surface.
  await expect(page.locator('.khadok-interface')).toHaveAttribute('data-text-surfaces', /^(1|2)$/);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Master mute · On' }).click();
  await expect(page.getByRole('slider', { name: 'Music', exact: true })).toHaveValue('21');
  await page.getByRole('button', { name: 'Back to pause' }).click();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.__DECODIFY__!.scene.getScene('Khadok') as any).streetAudio.out.gain.value,
      ),
    )
    .toBeGreaterThan(0.4);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Language: বাংলা' }).click();
  await expect(page.getByRole('heading', { name: 'সেটিংস ও সহায়তা' })).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window.__DECODIFY__!.scene.getScene('Khadok') as any).signs.find(
          (s: any) => s.key === 'saiful',
        ).view.text,
    ),
  ).toBe('সাইফুল');
  expect(
    await page.evaluate(() => (window.__DECODIFY__!.scene.getScene('Khadok') as any).mode),
  ).toBe('paused');
  await page.reload();
  await page.getByRole('button', { name: 'সেটিংস ও সহায়তা' }).click();
  await expect(page.getByRole('slider', { name: 'সংগীত', exact: true })).toHaveValue('21');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.accessibility.v1')!)),
  ).toEqual({ assisted: true, captions: false, effects: false });
});
test('sound trail exits safely, wrong choices preserve progress, and pause/settings retain the step', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('khadok.street-checkpoint.v1')) localStorage.setItem('khadok.street-checkpoint.v1', JSON.stringify({tile:{x:78,y:13},fish:[],helpedLocalCat:false,solvedRhythm:false}));
  });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.waitForFunction(() => Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down));
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => {const s=window.__DECODIFY__!.scene.getScene('Khadok') as any;if(s.player.x<2650)return false;window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));return true;});
  await page.keyboard.up('ArrowRight');await page.keyboard.press('e');
  await page.getByRole('button',{name:'Next line'}).click();
  await page.getByRole('button',{name:'Try Saiful’s sound trail'}).click();
  await page.getByRole('button',{name:'Start guided practice'}).click();
  await page.locator('button[data-sound="bell"]').click();
  await expect(page.locator('.khadok-trail-feedback')).toContainText('Your correct steps are safe');
  const state=()=>page.evaluate(()=>{const s=window.__DECODIFY__!.scene.getScene('Khadok') as any;return [s.trail.phase,s.trail.practice,s.rhythm.hits,s.rhythm.misses];});
  await page.keyboard.press('p');
  const frozen=await state();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.waitForTimeout(350);expect(await state()).toEqual(frozen);
  await page.getByRole('button',{name:'Back to pause'}).click();
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  await rhythmTap(page); // unscored practice
  await rhythmTap(page); // first scored step
  await page.locator('button[data-sound="bowl"]').click(); // next is bell
  expect(await state()).toEqual(['input',false,1,1]);
  await page.keyboard.press('Escape');
  await expect(page.locator('.khadok-panel')).toBeHidden();
  const before=await page.evaluate(()=>(window.__DECODIFY__!.scene.getScene('Khadok') as any).player.x);
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(x=>(window.__DECODIFY__!.scene.getScene('Khadok') as any).player.x<x-20,before);
  await page.keyboard.up('ArrowLeft');
  await page.reload();await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.waitForFunction(()=>Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player));
  expect(await page.evaluate(()=>{const s=window.__DECODIFY__!.scene.getScene('Khadok') as any;return [s.rhythm.hits,s.rhythm.misses];})).toEqual([1,1]);
});
test('mobile credits retain exact hierarchy and a single shared affiliation', async ({
  browser,
}) => {
  const context = await browser.newContext(devices['Pixel 7']);
  const page = await context.newPage();
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Credits', exact: true }).tap();
  const text = (await page.locator('.khadok-credits').textContent())!;
  const names = [
    'A Work from Team',
    'WeCantCode',
    'Developed by',
    'Md. Iftee Raiyan',
    'Alongside',
    'Mohd. Omor Faruk',
    'Ahnaf Chowdhury',
    'Apurbo Kumar Shill',
    'Department of Computer Science and Engineering',
    'East West University',
    'Bangladesh',
  ];
  let last = -1;
  for (const name of names) {
    const index = text.indexOf(name);
    expect(index).toBeGreaterThan(last);
    last = index;
  }
  await expect(page.getByText('East West University', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to title' }).tap();
  await expect(page.getByRole('button', { name: 'New Game', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await context.close();
});

test('Chapter 1 completion survives reload and Continue opens the correct Chapter 2 opening', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('completion-fixture')) {
      localStorage.setItem(
        'khadok.street-checkpoint.v1',
        JSON.stringify({
          tile: { x: 139, y: 13 },
          fish: [0, 1, 2, 3, 4],
          helpedLocalCat: true,
          solvedRhythm: true,
          gateOpened: true,
          bells: 3,
          mastered: true,
        }),
      );
      sessionStorage.setItem('completion-fixture', '1');
    }
  });
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(() =>
    Boolean((window.__DECODIFY__?.scene.getScene('Khadok') as any)?.player?.body.blocked.down),
  );
  await page.evaluate(() =>
    (window.__DECODIFY__!.scene.getScene('Khadok') as any).player.body.reset(5290, 432),
  );
  // The portal now advances automatically; the reward no longer requires a button.
  await expect(page.getByRole('dialog', { name: 'Darwan Mama’s Department' })).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!)),
  ).toMatchObject({ chapterOneCleared: true, bestFish: 5, story: { helpedLocalCat: true } });
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Darwan Mama’s Department' })).toBeVisible();
  await page.getByRole('button', { name: 'Enter the lobby' }).click();
  // The earned ability is contextual in the minimal lobby HUD, rather than
  // permanently occupying the entrance. Approach its mounted bell normally.
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => {
    const s=window.__DECODIFY__!.scene.getScene('KhadokLobby') as any;
    if(s.player.x<620)return false;
    window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));return true;
  });
  await page.keyboard.up('ArrowRight');
  await expect(page.getByRole('button', { name: 'Echo Meow', exact: true })).toBeVisible();
});
