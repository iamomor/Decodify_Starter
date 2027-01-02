import { test, expect, type Page } from '@playwright/test';
import { seedKitchen, openKitchen } from './kitchen-driver';
import { freshKitchen } from '../../src/khadok/kitchenState';

// Panel geometry + attack visibility. Unconditional assertions only:
// absence of the card/caption/attack is a FAILURE, never a skip.
// Primary viewports are mobile landscape 915x412 and portrait
// 390x844; desktop 1440x900 is additional, not a substitute.

const phase = process.env.PANEL_PHASE ?? 'after';
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `../panel-screenshots/${phase}-${name}.png` });

async function expectCompactBox(
  page: Page,
  selector: string,
  viewport: { width: number; height: number },
  maxHeightRatio: number,
) {
  const el = page.locator(selector);
  await expect(el, `${selector} must be present and visible`).toBeVisible();
  const box = await el.boundingBox();
  expect(box, `${selector} must have geometry`).not.toBeNull();
  expect(box!.width).toBeGreaterThan(40);
  expect(box!.height).toBeGreaterThan(10);
  expect(box!.height).toBeLessThan(viewport.height * maxHeightRatio);
  expect(box!.x).toBeGreaterThanOrEqual(-2);
  expect(box!.y).toBeGreaterThanOrEqual(-2);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 2);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 2);
  return box!;
}

/**
 * Count pixels that became strongly redder between a no-telegraph
 * baseline screenshot and an attack screenshot, in the floor region
 * where telegraphs render. Automated visibility evidence for Lady
 * Don attacks, immune to background wood/clothing colours.
 */
async function reddenedPixels(
  page: Page,
  baseline: Buffer,
  region: { x: number; y: number; width: number; height: number },
): Promise<number> {
  const current = await page.screenshot();
  return page.evaluate(
    async ({ base64Before, base64After, region }) => {
      const load = async (base64: string) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + base64;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return { ctx, width: image.width, height: image.height };
      };
      const before = await load(base64Before);
      const after = await load(base64After);
      const scaleX = after.width / innerWidth;
      const scaleY = after.height / innerHeight;
      const rect = {
        x: Math.max(0, Math.floor(region.x * scaleX)),
        y: Math.max(0, Math.floor(region.y * scaleY)),
        width: Math.min(after.width, Math.ceil(region.width * scaleX)),
        height: Math.min(after.height, Math.ceil(region.height * scaleY)),
      };
      const a = before.ctx.getImageData(rect.x, rect.y, rect.width, rect.height).data;
      const b = after.ctx.getImageData(rect.x, rect.y, rect.width, rect.height).data;
      let count = 0;
      for (let i = 0; i < b.length; i += 4) {
        const redShift = b[i] - a[i] - (b[i + 2] - a[i + 2]);
        if (redShift > 35 && b[i] > 120) count += 1;
      }
      return count;
    },
    {
      base64Before: baseline.toString('base64'),
      base64After: current.toString('base64'),
      region,
    },
  );
}

for (const viewport of [
  { width: 915, height: 412, label: 'landscape' },
  { width: 390, height: 844, label: 'portrait' },
  { width: 1440, height: 900, label: 'desktop' },
] as const) {
  test(`caption compact + Lady Don attacks visible, kitchen ${viewport.label}`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize(viewport);
    await seedKitchen(page, { ...freshKitchen(), phase: 'fight', position: { x: 340, y: 435 } });
    await openKitchen(page, true);
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
      s.ui.say('Mimo: Right where we left off. Let’s be careful this time.');
    });
    await page.waitForTimeout(400);
    const box = await expectCompactBox(page, '.khadok-caption', viewport, 0.35);
    console.log(`KITCHEN ${viewport.label} caption box`, JSON.stringify(box));
    await shot(page, `kitchen-${viewport.label}`);

    // Baseline danger-colour pixels (clothing/fridge) before forcing
    // attacks; each telegraph must add a clear delta over baseline.
    const attackRegion =
      viewport.label === 'portrait'
        ? {
            x: viewport.width * 0.05,
            y: viewport.height * 0.38,
            width: viewport.width * 0.9,
            height: viewport.height * 0.3,
          }
        : {
            x: viewport.width * 0.12,
            y: viewport.height * 0.62,
            width: viewport.width * 0.55,
            height: viewport.height * 0.38,
          };
    // Force a no-telegraph baseline (recovering, no waves) in the
    // same scene/positions, so the delta isolates attack rendering.
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
      s.player.body.reset(340, 435);
      const apply = () => {
        s.encounter.waves = [];
        s.encounter.recovering = true;
        s.encounter.attacking = false;
        s.paint(performance.now());
      };
      apply();
      (window as any).__freeze = setInterval(apply, 16);
    });
    await page.waitForTimeout(250);
    const baselineShot = await page.screenshot();
    await page.evaluate(() => clearInterval((window as any).__freeze));

    // Attack visibility with automated pixel assertions per phase.
    for (const [name, setup] of [
      ['attack-warning', `s.state.cycle=0; s.state.attackClock=400; s.encounter.waves=[]; s.encounter.fired=true;`],
      ['attack-wave', `s.state.cycle=0; s.state.attackClock=1100; s.encounter.waves=[{x:620,previousX:640}]; s.encounter.fired=true;`],
      ['attack-overhead', `s.state.cycle=1; s.state.attackClock=1200; s.state.aimX=520; s.encounter.waves=[]; s.encounter.fired=true;`],
    ] as const) {
      await page.evaluate((code) => {
        const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
        s.player.body.reset(340, 435);
        const apply = () => { eval(code); s.paint(performance.now()); };
        apply();
        (window as any).__freeze = setInterval(apply, 16);
      }, setup);
      await page.waitForTimeout(300);
      await shot(page, `${name}-${viewport.label}`);
      const pixels = await reddenedPixels(page, baselineShot, attackRegion);
      console.log(`${name} ${viewport.label} reddened pixels vs baseline`, pixels);
      expect(
        pixels,
        `${name} telegraph must visibly redden the floor region over baseline`,
      ).toBeGreaterThan(80);
      await page.evaluate(() => clearInterval((window as any).__freeze));
    }

    await page.keyboard.press('p');
    await page.waitForTimeout(400);
    const card = await expectCompactBox(page, '.khadok-panel .khadok-card', viewport, 0.9);
    console.log(`PAUSE ${viewport.label} card box`, JSON.stringify(card));
    await shot(page, `pause-${viewport.label}`);
  });
}

for (const viewport of [
  { width: 915, height: 412, label: 'landscape' },
  { width: 390, height: 844, label: 'portrait' },
] as const) {
  test(`caption compact in lift quiz ride ${viewport.label}`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('quiz-seed')) return;
      localStorage.setItem('khadok.progress.v1', JSON.stringify({
        version: 1, chapterOneCleared: true, chapterTwoCleared: true, bestFish: 7,
        story: { helpedLocalCat: true },
        stairs: { version: 1, stage: 8, slalom: 7, bells: 2, tokens: 0, finalPounce: false,
          finalEcho: false, cooldown: 0, position: { x: 1450, y: 467 },
          boss: { hp: 0, started: true, learned: true, defeated: true } },
      }));
      sessionStorage.setItem('quiz-seed', '1');
    });
    await page.goto('/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + 'lang=en');
    await page.getByRole('button', { name: 'New Game', exact: true }).click();
    await page.getByRole('button', { name: 'Play Chapter 4', exact: true }).click();
    await page.getByRole('button', { name: /Ride with Skeleton Tanisha/i }).first().click();
    await page.waitForFunction(() =>
      Boolean(window.__DECODIFY__?.scene.getScene('KhadokLift')?.scene.isActive()),
    );
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokLift') as any;
      s.ui.say('Skeleton Tanisha: Come in, fish boss. I’ve got the door!');
    });
    await page.waitForTimeout(400);
    // Caption MUST be visible and compact — absence fails the test.
    const box = await expectCompactBox(page, '.khadok-caption', viewport, 0.4);
    console.log(`LIFT ${viewport.label} caption box`, JSON.stringify(box));
    await shot(page, `lift-${viewport.label}`);
  });
}

for (const [lang, w, h, label] of [
  ['en', 390, 844, 'ch1-en-portrait'],
  ['bn', 390, 844, 'ch1-bn-portrait'],
  ['en', 915, 412, 'ch1-en-landscape'],
  ['bn', 915, 412, 'ch1-bn-landscape'],
] as const) {
  test(`chapter 1 dialogue card present and compact ${label}`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + `lang=${lang}`);
    await page.locator('.khadok-menu nav button').first().click();
    await page.waitForTimeout(800);
    await page.locator('.khadok-menu nav button, .khadok-card button').first().click();
    // Dialogue card MUST appear — absence fails, never silently passes.
    const card = page.locator('.khadok-panel .khadok-card');
    await expect(card, 'chapter 1 dialogue card must be present').toBeVisible({ timeout: 20000 });
    const box = await expectCompactBox(page, '.khadok-panel .khadok-card', { width: w, height: h }, 0.85);
    console.log(label, 'card box', JSON.stringify(box));
    await expect(page.locator('.khadok-panel .khadok-card p').first()).toBeVisible();
    await shot(page, label);
  });
}

test('long Bangla caption wraps, caps and scrolls without covering the stage', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedKitchen(page, { ...freshKitchen(), phase: 'fight', position: { x: 340, y: 435 } });
  await page.goto('/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + 'lang=bn');
  await page.getByRole('button', { name: 'যেখানে থেমেছিলে', exact: true }).click();
  await page.waitForFunction(() =>
    Boolean(window.__DECODIFY__?.scene.getScene('KhadokKitchen')?.scene.isActive()),
  );
  await page.waitForTimeout(600);
  const longBn =
    'মিমো: এই লম্বা বাংলা লাইনটা পরীক্ষা করছে যে ক্যাপশন বাক্সটা মোড়ানো, সীমাবদ্ধ এবং স্ক্রলযোগ্য থাকে কিনা, ' +
    'যাতে পুরো পর্দা ঢেকে না যায় এবং চরিত্রগুলো দেখা যায়। '.repeat(4);
  await page.evaluate((text) => {
    const s = window.__DECODIFY__!.scene.getScene('KhadokKitchen') as any;
    s.ui.say(text);
  }, longBn);
  await page.waitForTimeout(400);
  const box = await expectCompactBox(page, '.khadok-caption', { width: 390, height: 844 }, 0.4);
  const metrics = await page.locator('.khadok-caption').evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    overflowY: getComputedStyle(el).overflowY,
    text: el.textContent ?? '',
  }));
  console.log('LONG BN caption', JSON.stringify({ box, metrics: { ...metrics, text: metrics.text.slice(0, 40) } }));
  expect(metrics.text).toContain('মিমো');
  expect(box.height).toBeLessThanOrEqual(844 * 0.32 + 24); // 32dvh cap + padding tolerance
  await shot(page, 'long-bn-caption');
});

test('enlarged accessibility text keeps dialogue card on-screen without cutoff', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + 'lang=bn');
  // Simulate browser/OS enlarged text (no in-app large-text setting):
  // root font scaling is what accessibility zoom does to rem layout.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  await page.locator('.khadok-menu nav button').first().click();
  await page.waitForTimeout(800);
  await page.locator('.khadok-menu nav button, .khadok-card button').first().click();
  const card = page.locator('.khadok-panel .khadok-card');
  await expect(card, 'dialogue card must be present at enlarged text').toBeVisible({ timeout: 20000 });
  const box = await expectCompactBox(page, '.khadok-panel .khadok-card', { width: 390, height: 844 }, 0.92);
  console.log('ENLARGED TEXT card box', JSON.stringify(box));
  const actions = page.locator('.khadok-panel .khadok-actions button');
  await expect(actions.first()).toBeVisible();
  await shot(page, 'enlarged-text-bn');
});

test('in-app reduced-effects setting disables panel and hold-skip animation', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 915, height: 412 });
  await page.addInitScript(() => {
    localStorage.setItem('decodify.settings.v1', JSON.stringify({ muted: false, reducedFx: true }));
  });
  await page.goto('/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + 'lang=en');
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 1', exact: true }).click();
  const panel = page.locator('.khadok-panel');
  await expect(panel).toBeVisible({ timeout: 20000 });
  await expect(panel).toHaveAttribute('data-motion', 'false');
  const animation = await page.locator('.khadok-panel .khadok-card').evaluate(
    (el) => getComputedStyle(el).animationName,
  );
  expect(animation).toBe('none');
  // Hold-skip progress transition also disabled by the in-app setting.
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.showPanel('Saiful', ['Reduced motion line'], [
      { label: 'Next line', kind: 'advance', run: () => {} },
    ], { kind: 'dialogue' });
    document.querySelector('.khadok-hold-skip')!.classList.add('khadok-holding');
  });
  const transition = await page.locator('.khadok-hold-skip').evaluate((el) =>
    getComputedStyle(el, '::after').transitionDuration,
  );
  expect(['0s', '0ms']).toContain(transition);
  await shot(page, 'reduced-motion-in-app');
});
