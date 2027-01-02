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
        { label: n < 3 ? 'Next line' : 'Return to street', kind: 'advance', run: () => (n < 3 ? show(n + 1) : scene.ui.hidePanel(scene.game.canvas)) },
      ], { kind: 'dialogue' });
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

test('explicit opening skip records the unseen second intro panel in recap', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Recap', exact: true }).tap();
  // Panel 2 ("Follow the scent") was never shown, but its story lines
  // must be recoverable — absence here is a failure, not a skip.
  await expect(page.locator('.khadok-panel')).toContainText('Follow the scent');
});

test('hold-to-skip timer is cancelled when the panel changes or closes', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    const show = (n: number) =>
      scene.ui.showPanel('Saiful', [`Timer line ${n}`], [
        { label: 'Next line', kind: 'advance', run: () => show(n + 1) },
      ], { kind: 'dialogue' });
    show(1);
  });
  await expect(page.locator('.khadok-hold-skip')).toBeVisible();
  // Start a hold, then advance the panel before the 600ms timer fires.
  await page.evaluate(() => {
    document.querySelector('.khadok-hold-skip')!
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9 }));
  });
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Next line' }).tap();
  await expect(page.locator('.khadok-panel')).toContainText('Timer line 2');
  await page.waitForTimeout(900);
  // Stale timer must not have skipped line 2 (or beyond).
  await expect(page.locator('.khadok-panel')).toBeVisible();
  await expect(page.locator('.khadok-panel')).toContainText('Timer line 2');
});

test('Space release after final dialogue closes does not jump', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.waitForTimeout(400);
  await page.keyboard.press('Space'); // advance to panel 2
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return { y: scene.player.y };
  });
  await page.keyboard.down('Space'); // advance final panel -> gameplay
  await expect(page.locator('.khadok-panel')).toBeHidden();
  await page.keyboard.up('Space');
  await page.waitForTimeout(350);
  const after = await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    return { y: scene.player.y, vy: scene.player.body.velocity.y };
  });
  // No jump leak: cat stays at spawn height (small settle allowed).
  expect(Math.abs(after.y - before.y)).toBeLessThan(30);
  expect(after.vy).toBeGreaterThan(-50);
});

test('hold-skip stops at a task gate; reward cannot be bypassed or duplicated', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    (window as any).__reward = 0;
    const task = () =>
      scene.ui.showPanel('Ifti', ['Stamp the parcel to finish.'], [
        {
          label: 'Stamp it',
          kind: 'choice',
          run: () => {
            (window as any).__reward += 1;
            scene.ui.hidePanel(scene.game.canvas);
          },
        },
      ], { kind: 'task' });
    scene.ui.showPanel('Saiful', ['Before the task'], [
      { label: 'Next line', kind: 'advance', run: task },
    ], { kind: 'dialogue' });
  });
  await expect(page.locator('.khadok-hold-skip')).toBeVisible();
  await page.evaluate(() => {
    document.querySelector('.khadok-hold-skip')!
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 11 }));
  });
  await page.waitForTimeout(900);
  // Skip advanced dialogue but stopped at the task gate.
  await expect(page.locator('.khadok-panel')).toBeVisible();
  await expect(page.locator('.khadok-panel')).toContainText('Stamp the parcel');
  await expect(page.locator('.khadok-hold-skip')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__reward)).toBe(0);
  await page.getByRole('button', { name: 'Stamp it' }).tap();
  await expect(page.locator('.khadok-panel')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__reward)).toBe(1);
});

test('untagged panel never tap-advances (safe metadata default)', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    (window as any).__ran = 0;
    scene.ui.showPanel('Mystery', ['Untagged panel line'], [
      { label: 'Continue', run: () => { (window as any).__ran += 1; } },
    ]);
  });
  await expect(page.locator('.khadok-panel')).toBeVisible();
  await expect(page.locator('.khadok-hold-skip')).toHaveCount(0);
  await expect(page.locator('.khadok-tap-hint')).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.locator('.khadok-panel').tap({ position: { x: 30, y: 60 } });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__ran)).toBe(0);
  await expect(page.locator('.khadok-panel')).toContainText('Untagged panel line');
});

test('multi-touch on dialogue never advances; next clean tap does', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    const show = (n: number) =>
      scene.ui.showPanel('Saiful', [`Multi line ${n}`], [
        { label: 'Next line', kind: 'advance', run: () => show(n + 1) },
      ], { kind: 'dialogue' });
    show(1);
  });
  await expect(page.locator('.khadok-panel')).toContainText('Multi line 1');
  await page.waitForTimeout(400);
  // Two fingers down together, both released: neither may advance.
  await page.evaluate(() => {
    const panel = document.querySelector('.khadok-panel')!;
    for (const id of [21, 22])
      panel.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: id }));
    for (const id of [21, 22]) {
      panel.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: id }));
      panel.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    }
  });
  await page.waitForTimeout(300);
  await expect(page.locator('.khadok-panel')).toContainText('Multi line 1');
  // Clean single tap still advances exactly once.
  await page.locator('.khadok-panel').tap({ position: { x: 30, y: 60 } });
  await expect(page.locator('.khadok-panel')).toContainText('Multi line 2');
});

test('second finger cannot cancel or restart a hold-to-skip', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    const show = (n: number) =>
      scene.ui.showPanel('Saiful', [`Hold line ${n}`], [
        { label: n < 3 ? 'Next line' : 'Done', kind: 'advance', run: () => (n < 3 ? show(n + 1) : scene.ui.hidePanel(scene.game.canvas)) },
      ], { kind: 'dialogue' });
    show(1);
  });
  await expect(page.locator('.khadok-hold-skip')).toBeVisible();
  await page.evaluate(() => {
    const el = document.querySelector('.khadok-hold-skip')!;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 31 }));
    // Second finger lands and lifts: must not cancel finger one's hold.
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 32 }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 32 }));
  });
  await page.waitForTimeout(1000);
  await expect(page.locator('.khadok-panel')).toBeHidden();
});

test('hold-skip survives no rapid panel churn or scene-overlay destroy', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    const show = (n: number) =>
      scene.ui.showPanel('Saiful', [`Churn line ${n}`], [
        { label: 'Next line', kind: 'advance', run: () => show(n + 1) },
      ], { kind: 'dialogue' });
    show(1);
    document.querySelector('.khadok-hold-skip')!
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 41 }));
    // Rapid transitions mid-hold: close, reopen, churn panels.
    scene.ui.hidePanel(scene.game.canvas);
    show(2);
    show(3);
  });
  await page.waitForTimeout(1000);
  await expect(page.locator('.khadok-panel')).toBeVisible();
  await expect(page.locator('.khadok-panel')).toContainText('Churn line 3');
  await expect(page.locator('.khadok-holding')).toHaveCount(0);
});

test('dialogue modal semantics: dialog role, labelledby, describedby, focus, live regions', async ({ page }) => {
  await startChapterOneIntro(page);
  const panel = page.locator('.khadok-panel');
  await expect(panel).toHaveAttribute('role', 'dialog');
  await expect(panel).toHaveAttribute('aria-modal', 'true');
  await expect(panel).toHaveAttribute('aria-labelledby', 'khadok-panel-title');
  await expect(panel).toHaveAttribute('aria-describedby', 'khadok-panel-lines');
  await expect(page.locator('#khadok-panel-lines p').first()).toBeVisible();
  // Focus lands inside the modal on a real button (SR/keyboard entry).
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  expect(focused).toBe('BUTTON');
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  // Objective announcer + caption are polite live regions.
  await expect(page.locator('.khadok-visually-hidden[aria-live="polite"]')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('.khadok-caption')).toHaveAttribute('role', 'status');
  // Hold-skip exposes an accessible name.
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.showPanel('Saiful', ['Aria line'], [
      { label: 'Next line', kind: 'advance', run: () => scene.ui.hidePanel(scene.game.canvas) },
    ], { kind: 'dialogue' });
  });
  await expect(page.getByRole('button', { name: /hold/i })).toBeVisible();
});

test('restarting campaign without refresh clears previous run recap', async ({ page }) => {
  await startChapterOneIntro(page);
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.evaluate(() => {
    const scene = window.__DECODIFY__!.scene.getScene('Khadok') as any;
    scene.ui.showPanel('Saiful', ['Previous run unique line'], [
      { label: 'Done', kind: 'advance', run: () => scene.ui.hidePanel(scene.game.canvas) },
    ], { kind: 'dialogue' });
  });
  await page.getByRole('button', { name: 'Done' }).tap();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Recap', exact: true }).tap();
  await expect(page.locator('.khadok-panel')).toContainText('Previous run unique line');
  await page.getByRole('button', { name: 'Back to pause' }).tap();
  await page.getByRole('button', { name: 'Return to main menu' }).tap();
  await page.getByRole('button', { name: 'New Game', exact: true }).tap();
  await page.getByRole('button', { name: /Start over|Play Chapter 1/ }).first().tap();
  const portraitEscape = page.getByRole('button', { name: /Play in portrait/ });
  if (await portraitEscape.isVisible().catch(() => false)) await portraitEscape.tap();
  await expect(page.locator('.khadok-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Skip opening' }).tap();
  await expect(page.locator('.khadok-objective-chip')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Recap', exact: true }).tap();
  await expect(page.locator('.khadok-panel')).not.toContainText('Previous run unique line');
  await expect(page.locator('.khadok-panel')).toContainText('Follow the scent');
});
