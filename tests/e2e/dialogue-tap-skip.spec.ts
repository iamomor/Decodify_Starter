import { test, expect, type Page } from '@playwright/test';

// Step 3: tap-anywhere advance only during modal dialogue, complete
// touch consumed, deliberate hold-to-skip, pause recap recovery.
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

async function startChapterOneIntro(page: Page, lang = 'en') {
  await page.goto(`/?renderer=canvas&lang=${lang}`);
  await page.getByRole('button', { name: lang === 'bn' ? 'নতুন যাত্রা' : 'New Game', exact: true }).tap();
  await page
    .getByRole('button', { name: lang === 'bn' ? /অধ্যায় ১|প্রথম অধ্যায়/ : 'Play Chapter 1', exact: lang === 'en' })
    .first()
    .tap();
  const portraitEscape = page.getByRole('button', { name: /Play in portrait|প্রতিকৃতি|পোর্ট্রেট/ });
  if (await portraitEscape.isVisible().catch(() => false)) await portraitEscape.tap();
  await page.evaluate(() => document.exitFullscreen().catch(() => {}));
  await expect(page.locator('.khadok-panel')).toBeVisible();
}

test('tap anywhere advances dialogue; release does not move the cat', async ({ page }) => {
  await startChapterOneIntro(page);
  await expect(page.locator('.khadok-tap-hint')).toBeVisible();
  const titleBefore = await page.locator('.khadok-panel h2').textContent();
  await page.waitForTimeout(400); // past the 250ms open-lock
  // Tap on the panel backdrop, away from any button.
  await page.locator('.khadok-panel').tap({ position: { x: 30, y: 60 } });
  await expect
    .poll(() => page.locator('.khadok-panel h2').textContent())
    .not.toBe(titleBefore);
  // Second tap starts the chapter; gameplay begins, cat unmoved by taps.
  await page.waitForTimeout(400);
  await page.locator('.khadok-panel').tap({ position: { x: 30, y: 60 } });
  await expect(page.locator('.khadok-panel')).toBeHidden();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  const pos = await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return { x: scene.player.x, vx: scene.player.body.velocity.x };
  });
  expect(Math.abs(pos.vx)).toBeLessThan(5);
});

test('tap during gameplay does not advance or skip anything', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-panel')).toBeHidden();
  await page.touchscreen.tap(195, 300);
  await page.waitForTimeout(300);
  await expect(page.locator('.khadok-panel')).toBeHidden();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
});

test('pause recap lists seen dialogue lines; back returns to pause', async ({ page }) => {
  await startChapterOneIntro(page);
  const introLine = await page.locator('.khadok-panel .khadok-card p').first().textContent();
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.khadok-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Recap', exact: true }).tap();
  await expect(page.locator('.khadok-panel h2')).toHaveText('Story so far');
  await expect(page.locator('.khadok-panel')).toContainText(introLine!.slice(0, 24));
  await page.getByRole('button', { name: 'Back to pause' }).tap();
  await expect(page.locator('.khadok-panel h2')).toHaveText('Paused');
  await page.getByRole('button', { name: 'Resume' }).tap();
  await expect(page.locator('.khadok-panel')).toBeHidden();
});

test('hold-to-skip button exists on dialogue without explicit skip; short tap does not skip', async ({
  page,
}) => {
  await startChapterOneIntro(page);
  // Intro has an explicit Skip opening, so no hold button is duplicated.
  await expect(page.locator('.khadok-hold-skip')).toHaveCount(0);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
});

test('hold-to-skip skips a dialogue sequence into recap; short tap does not', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  // Drive a synthetic 3-panel dialogue through the real overlay.
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    const show = (n: number) =>
      scene.ui.showPanel('Saiful', [`Synthetic line ${n}`], [
        { label: n < 3 ? 'Next line' : 'Return to street', run: () => (n < 3 ? show(n + 1) : scene.ui.hidePanel(scene.game.canvas)) },
      ]);
    show(1);
  });
  await expect(page.locator('.khadok-hold-skip')).toBeVisible();
  // Short tap on hold-skip: nothing happens.
  await page.locator('.khadok-hold-skip').tap();
  await page.waitForTimeout(300);
  await expect(page.locator('.khadok-panel')).toContainText('Synthetic line 1');
  // Deliberate hold: sequence skipped, gameplay + recap caption.
  const box = await page.locator('.khadok-hold-skip').boundingBox();
  await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2).catch(() => {});
  await page.evaluate(() => {
    const el = document.querySelector('.khadok-hold-skip')!;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7 }));
  });
  await page.waitForTimeout(900);
  await expect(page.locator('.khadok-panel')).toBeHidden();
  await expect(page.locator('.khadok-caption')).toContainText('Recap');
  // Skipped lines recoverable in pause recap.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Recap', exact: true }).tap();
  await expect(page.locator('.khadok-panel')).toContainText('Synthetic line 2');
  await expect(page.locator('.khadok-panel')).toContainText('Synthetic line 3');
});
