import { test, expect, type Page } from '@playwright/test';

// Step 1 final corrections: single policy source, max two dialogue-related
// text surfaces in gameplay, panel-only in dialogue, chip tap isolation,
// objective live-region announcements, keyboard operation.
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

const SURFACES =
  '.khadok-panel, .khadok-objective-chip, .khadok-caption, .khadok-talk-prompt, .khadok-tutorial, .khadok-boss-cue';

async function visibleSurfaces(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    return [...document.querySelectorAll(selector)]
      .filter((el) => {
        const node = el as HTMLElement;
        const rect = node.getBoundingClientRect();
        return !node.hidden && getComputedStyle(node).display !== 'none' && rect.width > 0;
      })
      .map((el) => el.className);
  }, SURFACES);
}

async function startChapterOne(page: Page) {
  await page.goto('/?renderer=canvas&lang=en');
  await page.getByRole('button', { name: 'New Game', exact: true }).tap();
  await page.getByRole('button', { name: 'Play Chapter 1', exact: true }).tap();
  const portraitEscape = page.getByRole('button', { name: 'Play in portrait' });
  if (await portraitEscape.isVisible().catch(() => false)) await portraitEscape.tap();
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
  // Opening dialogue panel: panel must be the ONLY text surface.
  await expect(page.locator('.khadok-panel')).toBeVisible();
  expect(await visibleSurfaces(page)).toEqual(['khadok-panel']);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
}

test('dialogue is panel-only; gameplay shows at most two text surfaces', async ({ page }) => {
  await startChapterOne(page);
  const surfaces = await visibleSurfaces(page);
  expect(surfaces.length).toBeLessThanOrEqual(2);
  expect(surfaces).toContain('khadok-objective-chip');
  const declared = await page
    .locator('.khadok-interface')
    .getAttribute('data-text-surfaces');
  expect(Number(declared)).toBe(surfaces.length);
});

test('objective chip tap is consumed: no movement, no jump, expands', async ({ page }) => {
  await startChapterOne(page);
  const chip = page.locator('.khadok-objective-chip');
  await page.waitForTimeout(700); // let the cat settle on the ground
  const before = await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return { x: scene.player.x, y: scene.player.y };
  });
  await chip.tap();
  await page.waitForTimeout(350);
  const after = await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return { x: scene.player.x, y: scene.player.y, vy: scene.player.body.velocity.y };
  });
  expect(Math.abs(after.x - before.x)).toBeLessThan(2);
  expect(Math.abs(after.y - before.y)).toBeLessThan(6);
  expect(after.vy).toBeGreaterThanOrEqual(0);
  await expect(chip).toHaveAttribute('aria-expanded', 'true');
});

test('objective changes are announced via live region; chip is keyboard operable', async ({
  page,
}) => {
  await startChapterOne(page);
  const announcer = page.locator('.khadok-visually-hidden[aria-live="polite"]');
  await expect(announcer).toHaveCount(1);
  const chipLabel = await page.locator('.khadok-objective-chip').getAttribute('aria-label');
  await expect.poll(() => announcer.textContent()).toBe(chipLabel);
  const chip = page.locator('.khadok-objective-chip');
  await chip.focus();
  await expect(chip).toBeFocused();
  const expandedBefore = await chip.getAttribute('aria-expanded');
  await page.keyboard.press('Space');
  await expect
    .poll(() => chip.getAttribute('aria-expanded'))
    .not.toBe(expandedBefore);
  // Space on the chip must not jump the cat.
  const vy = await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return scene.player.body.velocity.y;
  });
  expect(vy).toBeGreaterThanOrEqual(0);
});
