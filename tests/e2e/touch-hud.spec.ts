import { test, expect, type Page } from '@playwright/test';

// Step 2: touch HUD cleanup. Touch players see no keyboard
// instructions, caption >= 15px, chip >= 14px, intro card never
// overlaps the touch controls and is <= 40% of landscape height;
// switching to a keyboard brings the key hints back (hybrid).
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

async function startChapterOne(page: Page, lang: 'en' | 'bn' = 'en') {
  const labels =
    lang === 'en'
      ? { newGame: 'New Game', play: 'Play Chapter 1', portrait: 'Play in portrait', skip: 'Skip opening' }
      : { newGame: 'নতুন যাত্রা', play: 'প্রথম অধ্যায় খেলো', portrait: 'পোর্ট্রেটেই খেলব', skip: 'শুরুর দৃশ্য এড়িয়ে যাও' };
  await page.goto(`/?renderer=canvas&lang=${lang}`);
  await page.getByRole('button', { name: labels.newGame, exact: true }).tap();
  await page.getByRole('button', { name: labels.play, exact: true }).tap();
  const escape = page.getByRole('button', { name: labels.portrait });
  if (await escape.isVisible().catch(() => false)) await escape.tap();
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
  await expect(page.locator('.khadok-panel')).toBeVisible();
  return labels;
}

async function cardGeometry(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector('.khadok-panel:not([hidden]) .khadok-card')!;
    const touch = document.querySelector('.khadok-touch')!;
    const c = card.getBoundingClientRect();
    const t = touch.getBoundingClientRect();
    return {
      cardHeightPct: (100 * c.height) / innerHeight,
      overlapPx: Math.max(0, Math.min(c.bottom, t.bottom) - Math.max(c.top, t.top)),
      cardScrolls: card.scrollHeight > card.clientHeight + 1,
    };
  });
}

test('portrait touch: intro card clears controls, readable caption/chip, touch tutorial only', async ({
  page,
}) => {
  const labels = await startChapterOne(page, 'bn');
  const geometry = await cardGeometry(page);
  expect(geometry.overlapPx).toBe(0);
  expect(geometry.cardScrolls).toBe(false);
  await expect(page.locator('html')).toHaveAttribute('data-hint-mode', 'touch');

  await page.getByRole('button', { name: labels.skip }).tap();
  await expect(page.locator('.khadok-caption')).toBeVisible();
  const sizes = await page.evaluate(() => {
    const caption = getComputedStyle(document.querySelector('.khadok-caption')!);
    const chip = getComputedStyle(document.querySelector('.khadok-objective-chip')!);
    return {
      captionPx: parseFloat(caption.fontSize),
      captionLineHeight: parseFloat(caption.lineHeight) / parseFloat(caption.fontSize),
      chipPx: parseFloat(chip.fontSize),
      chipLineHeight: parseFloat(chip.lineHeight) / parseFloat(chip.fontSize),
    };
  });
  expect(sizes.captionPx).toBeGreaterThanOrEqual(15);
  expect(sizes.chipPx).toBeGreaterThanOrEqual(14);
  expect(sizes.captionLineHeight).toBeCloseTo(1.5, 1);
  expect(sizes.chipLineHeight).toBeCloseTo(1.5, 1);

  // The tutorial surface itself is CSS-hidden in Chapter 1's minimal
  // HUD (pre-existing), but its wording must still follow the input:
  // touch help selected, keyboard help display:none, and no keyboard
  // instruction visible anywhere in the HUD.
  const tutorialDisplay = await page.evaluate(() => ({
    keyboard: getComputedStyle(document.querySelector('.khadok-keyboard-help')!).display,
    touch: getComputedStyle(document.querySelector('.khadok-touch-help')!).display,
  }));
  expect(tutorialDisplay).toEqual({ keyboard: 'none', touch: 'inline' });
  const hudText = await page.locator('.khadok-hud').innerText();
  expect(hudText).not.toMatch(/A \/ D|স্পেস|E চাপ/);
});

test('hybrid switch: keyboard shows key hints, touch hides them again', async ({ page }) => {
  const labels = await startChapterOne(page);
  await page.getByRole('button', { name: labels.skip }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  // Put a keyboard-worded objective in the chip.
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.updateObjectiveKey('echoObjective');
  });
  const chip = page.locator('.khadok-objective-chip');
  await expect(chip).toHaveAttribute(
    'aria-label',
    'Reach the Scent Gate. Tap the call button by the brass plate.',
  );

  await page.keyboard.press('ArrowRight');
  await expect(page.locator('html')).toHaveAttribute('data-hint-mode', 'keyboard');
  await expect(chip).toHaveAttribute(
    'aria-label',
    'Reach the Scent Gate. Press E or Q by the brass plate.',
  );

  await page.locator('.khadok-touch-right button').nth(1).tap();
  await expect(page.locator('html')).toHaveAttribute('data-hint-mode', 'touch');
  await expect(chip).toHaveAttribute(
    'aria-label',
    'Reach the Scent Gate. Tap the call button by the brass plate.',
  );
});

test('landscape touch: intro card is at most 40% of screen height and clears controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 915, height: 412 });
  await startChapterOne(page, 'bn');
  const geometry = await cardGeometry(page);
  expect(geometry.cardHeightPct).toBeLessThanOrEqual(40);
  expect(geometry.overlapPx).toBe(0);
  expect(geometry.cardScrolls).toBe(false);
});

test('desktop keyboard: keyboard tutorial and objective wording unchanged', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    isMobile: false,
    hasTouch: false,
  });
  const page = await context.newPage();
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'New Game', exact: true }).click();
  await page.getByRole('button', { name: 'Play Chapter 1', exact: true }).click();
  await expect(page.locator('.khadok-panel')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-hint-mode', 'keyboard');
  await page.getByRole('button', { name: 'Skip opening' }).click();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  const tutorialDisplay = await page.evaluate(() => ({
    keyboard: getComputedStyle(document.querySelector('.khadok-keyboard-help')!).display,
    touch: getComputedStyle(document.querySelector('.khadok-touch-help')!).display,
  }));
  expect(tutorialDisplay).toEqual({ keyboard: 'inline', touch: 'none' });
  await expect(page.locator('.khadok-keyboard-help')).toContainText('Space jumps.');
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.updateObjectiveKey('echoObjective');
  });
  await expect(page.locator('.khadok-objective-chip')).toHaveAttribute(
    'aria-label',
    'Reach the Scent Gate. Press E or Q by the brass plate.',
  );
  await context.close();
});

test('input-mode switch re-words silently; task and language changes announce', async ({ page }) => {
  const labels = await startChapterOne(page);
  await page.getByRole('button', { name: labels.skip }).tap();
  const chip = page.locator('.khadok-objective-chip');
  const announcer = page.locator('.khadok-visually-hidden[aria-live="polite"]');
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.updateObjectiveKey('echoObjective');
  });
  const touchWording = 'Reach the Scent Gate. Tap the call button by the brass plate.';
  const keyboardWording = 'Reach the Scent Gate. Press E or Q by the brass plate.';
  await expect(chip).toHaveAttribute('aria-label', touchWording);
  // Task change announces exactly the new objective.
  await expect.poll(() => announcer.textContent()).toBe(touchWording);

  // Modifier-only keys do not flip a touch player to keyboard hints.
  await page.keyboard.press('Shift');
  await page.keyboard.press('Control');
  await page.keyboard.press('Alt');
  await expect(page.locator('html')).toHaveAttribute('data-hint-mode', 'touch');
  await expect(chip).toHaveAttribute('aria-label', touchWording);

  // Real gameplay key: wording + label update, live region untouched
  // (same task must not be re-announced on hybrid devices).
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('html')).toHaveAttribute('data-hint-mode', 'keyboard');
  await expect(chip).toHaveAttribute('aria-label', keyboardWording);
  await page.waitForTimeout(300);
  expect(await announcer.textContent()).toBe(touchWording);

  // Back to touch: still silent.
  await page.locator('.khadok-touch-right button').nth(1).tap();
  await expect(chip).toHaveAttribute('aria-label', touchWording);
  await page.waitForTimeout(300);
  expect(await announcer.textContent()).toBe(touchWording);

  // Intentional language change announces in the new language. The
  // scene re-asserts its real objective after refreshLanguage(), so
  // the announcement is the Bangla street objective.
  await page.getByRole('button', { name: 'Pause', exact: true }).tap();
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  await page.getByRole('button', { name: /বাংলা/ }).tap();
  await expect
    .poll(() => announcer.textContent())
    .toBe('সাইফুলকে খুঁজে শাটারের জন্য কানামাছি খেলো।');
  await expect(chip).toHaveAttribute(
    'aria-label',
    'সাইফুলকে খুঁজে শাটারের জন্য কানামাছি খেলো।',
  );
});
