import { test, expect, type Page } from '@playwright/test';

// Step 5: ambient lines are non-blocking anchored speech bubbles;
// player keeps moving; tap dismisses; protected lines stay captions.
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

async function start(page: Page, lang = 'en') {
  await page.goto(`/?renderer=canvas&lang=${lang}`);
  await page.getByRole('button', { name: /New Game|নতুন যাত্রা/ }).tap();
  await page.getByRole('button', { name: /Play Chapter 1|প্রথম অধ্যায় খেলো/ }).tap();
  const esc = page.getByRole('button', { name: /Play in portrait|পোর্ট্রেট/ });
  if (await esc.isVisible().catch(() => false)) await esc.tap();
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
  await page.getByRole('button', { name: /Skip opening|শুরুর দৃশ্য এড়িয়ে/ }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.waitForTimeout(800);
}

test('ambient bubble is compact, anchored, movement continues, tap dismisses', async ({ page }) => {
  await start(page);
  const before = await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.sayAmbient('Mimo · "Warm scent, warm heart."', 'cat', undefined, { x: 0.7, y: 0.55 });
    return scene.player.x;
  });
  const bubble = page.locator('.khadok-caption.khadok-bubble');
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveAttribute('data-bubble', 'true');
  await expect(bubble).toHaveAttribute('data-tail', 'right');
  const box = await bubble.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeLessThan(844 * 0.32);
  expect(box!.y + box!.height).toBeLessThan(844 * 0.75); // clear of touch deck
  // Movement while bubble visible (keyboard right).
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowRight');
  const after = await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return scene.player.x;
  });
  expect(after).toBeGreaterThan(before + 10);
  await expect(bubble).toBeVisible();
  await bubble.tap();
  await expect(bubble).toBeHidden();
});

test('protected line stays caption, not bubble; Bangla bubble wraps', async ({ page }) => {
  await start(page, 'bn');
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.say('মিমো · "এটা গুরুত্বপূর্ণ কথা, মন দিয়ে শোনো।"');
  });
  const caption = page.locator('.khadok-caption');
  await expect(caption).toBeVisible();
  await expect(caption).toHaveAttribute('data-bubble', 'false');
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.clearCaption();
    scene.ui.sayAmbient('স্থানীয় বিড়াল · "গন্ধটা ওপরের দিকে যাচ্ছে, সাবধানে যাও।"', 'cat', undefined, { x: 0.3, y: 0.55 });
  });
  const bubble = page.locator('.khadok-caption.khadok-bubble');
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveAttribute('data-tail', 'left');
  const box = await bubble.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390 * 0.78);
  expect(box!.height).toBeLessThan(844 * 0.32);
});
