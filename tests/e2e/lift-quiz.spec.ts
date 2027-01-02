import { test, expect, devices, type Page } from '@playwright/test';
import { liftQuestions } from '../../src/khadok/liftQuiz';
import {readFileSync}from'node:fs';
const bn=JSON.parse(readFileSync('src/khadok/locales/bn.json','utf8'));
const en=JSON.parse(readFileSync('src/khadok/locales/en.json','utf8'));
const url = '/?' + (process.env.DECODIFY_E2E_CANVAS === '1' ? 'renderer=canvas&' : '') + 'lang=en';
test('animated K.O. keeps a compact landscape reward and honors reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 915, height: 412 });
  await page.addInitScript(() =>
    localStorage.setItem(
      'khadok.progress.v1',
      JSON.stringify({
        version: 1,
        chapterOneCleared: true,
        chapterTwoCleared: true,
        bestFish: 7,
        story: { helpedLocalCat: true },
        stairs: {
          version: 1,
          stage: 8,
          slalom: 7,
          bells: 2,
          tokens: 0,
          finalPounce: false,
          finalEcho: false,
          cooldown: 0,
          lives: 3,
          position: { x: 1450, y: 467 },
          boss: { hp: 0, started: true, learned: true, defeated: true },
        },
      }),
    ),
  );
  await page.goto(url);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Shaon defeated!', exact: true })).toBeVisible();
  await expect(page.locator('.khadok-ko-title span')).toHaveCount(2);
  await expect(page.locator('[data-boss-ko="true"] .khadok-actions button')).toHaveCount(3);
  const box = await page.locator('[data-boss-ko="true"] .khadok-card').boundingBox();
  expect(box!.height).toBeLessThan(412);
  expect(box!.width).toBeLessThan(915);
  expect(
    await page
      .locator('.khadok-ko-title span')
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('khadok-ko-stamp');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await page
      .locator('.khadok-ko-title span')
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none');
});
async function enter(page: Page, lang = 'en') {
  const copy = lang === 'bn' ? bn : en;
  await page.addInitScript(() => {
    if (sessionStorage.getItem('quiz-seed')) return;
    localStorage.setItem(
      'khadok.progress.v1',
      JSON.stringify({
        version: 1,
        chapterOneCleared: true,
        chapterTwoCleared: true,
        bestFish: 7,
        story: { helpedLocalCat: true },
        stairs: {
          version: 1,
          stage: 8,
          slalom: 7,
          bells: 2,
          tokens: 0,
          finalPounce: false,
          finalEcho: false,
          cooldown: 0,
          position: { x: 1450, y: 467 },
          boss: { hp: 0, started: true, learned: true, defeated: true },
        },
      }),
    );
    sessionStorage.setItem('quiz-seed', '1');
  });
  await page.goto(url.replace('lang=en', `lang=${lang}`));
  await page.getByRole('button', { name: copy.newGame, exact: true }).click();
  await page.getByRole('button', { name: copy.playChapterFour, exact: true }).click();
  // Step 4: welcome caption, ride begins without a boarding panel.
  await expect(page.locator('.khadok-caption')).toContainText(copy.quizLiftWelcome);
}
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('khadok.progress.v1')!));
test('solid doors close before cabin cutaway; lift events pause, acknowledge and persist without health loss', async ({
  page,
}) => {
  test.setTimeout(60000);
  await enter(page);
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__?.scene.getScene('KhadokLift') as any;
    return s?.state?.quiz?.phase === 'closing' && s.state.quiz.elapsed < 600;
  });
  const doorState = () =>
    page.evaluate(() => {
      const s = window.__DECODIFY__!.scene.getScene('KhadokLift') as any;
      return {
        gap: s.doorPanels[1].x - s.doorPanels[0].x,
        alpha: s.doorPanels[0].alpha,
        visible: s.doorPanels[0].visible,
        depth: s.doorPanels[0].depth,
        catDepth: s.cat.depth,
        phase: s.state.quiz.phase,
      };
    });
  const before = await doorState();
  await page.waitForTimeout(250);
  const after = await doorState();
  expect(after.phase).toBe('closing');
  expect(after.gap).toBeLessThan(before.gap);
  expect(after.alpha).toBe(1);
  expect(after.depth).toBeGreaterThan(after.catDepth);
  await expect(page.locator('.khadok-lift-event')).toBeVisible();
  expect((await doorState()).visible).toBe(false);
  expect(
    await page.evaluate(() =>
      (window.__DECODIFY__!.scene.getScene('KhadokLift') as any).groups.platforms.getLength(),
    ),
  ).toBe(0);
  const q = (await saved(page)).lift.quiz;
  expect(q.events).toHaveLength(3);
  await page.keyboard.press('p');
  await expect(page.locator('.khadok-lift-event')).toHaveCount(0);
  const paused = await saved(page);
  await page.waitForTimeout(250);
  expect((await saved(page)).lift.quiz.elapsed).toBe(paused.lift.quiz.elapsed);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.locator('.khadok-lift-event')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.locator('.khadok-lift-event')).toBeDisabled();
  const acknowledged = await saved(page);
  expect(acknowledged.lift.quiz.eventDone).toContain(0);
  expect(acknowledged.lift.lives).toBe(3);
  expect(acknowledged.bestFish).toBe(7);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
  const restored = await saved(page);
  expect(restored.lift.quiz.events).toEqual(q.events);
  expect(restored.lift.quiz.eventDone).toContain(0);
  await answer(page);
  await answer(page);
  await answer(page);
  await expect(
    page.getByRole('heading', { name: 'Fifth floor reached', exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Fifth floor reached', exact: true }),
  ).toBeVisible();
  expect((await doorState()).visible).toBe(false);
});
async function answer(page: Page) {
  await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
  const data = await saved(page),
    q = data.lift.quiz,
    question = liftQuestions[q.order[q.answered]];
  await page.getByRole('button', { name: question.answers[0].en, exact: true }).click();
}
test('lift quiz rides with Tanisha, retains deck/reload and correct work through wrong answers, then replays a different deck', async ({
  page,
}) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('quiz-seed'))
      localStorage.setItem('khadok.lift-last-deck.v1', '{"invalid":true}');
  });
  await enter(page);
  await expect(page.locator('.khadok-lift-quiz')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.khadok-quiz-feedback')).toBeHidden();
  await expect(page.locator('.khadok-lift-quiz h2')).toBeVisible();
  await expect(page.locator('[data-quiz-slot]')).toHaveCount(3);
  const initial = await saved(page),
    q = initial.lift.quiz,
    question = liftQuestions[q.order[0]];
  await page.getByRole('button', { name: question.answers[1].en, exact: true }).click();
  await expect(page.locator('.khadok-quiz-feedback')).toContainText('Nice try');
  await expect(page.getByRole('button', { name: question.answers[1].en, exact: true })).toBeDisabled();
  await page.getByRole('button', { name: question.answers[2].en, exact: true }).click();
  await expect(page.locator('.khadok-quiz-feedback')).toContainText(question.hint.en);
  expect((await saved(page)).lift.quiz.answered).toBe(0);
  await page.getByRole('button', { name: 'Skeleton Tanisha, a hint?', exact: true }).click();
  await expect(page.locator('.khadok-quiz-feedback')).toContainText(question.hint.en);
  await expect(
    page.getByRole('button', { name: 'Skeleton Tanisha, a hint?', exact: true }),
  ).toBeFocused();
  await page.keyboard.press('p');
  const paused = await page.evaluate(
    () => (window.__DECODIFY__!.scene.getScene('KhadokLift') as any).state.quiz.elapsed,
  );
  await page.waitForTimeout(200);
  expect(
    await page.evaluate(
      () => (window.__DECODIFY__!.scene.getScene('KhadokLift') as any).state.quiz.elapsed,
    ),
  ).toBe(paused);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
  await expect(page.locator('[data-quiz-slot][aria-disabled=true]')).toHaveCount(2);
  await page.keyboard.press(String(q.choices[0].indexOf(0) + 1));
  await expect(page.locator('.khadok-lift-quiz')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
  await expect(page.locator('[data-quiz-slot][aria-disabled=true]')).toHaveCount(0);
  expect((await saved(page)).lift.quiz.order).toEqual(q.order);
  expect((await saved(page)).lift.quiz.answered).toBe(1);
  await answer(page);
  await answer(page);
  await expect(
    page.getByRole('heading', { name: 'Fifth floor reached', exact: true }),
  ).toBeVisible();
  expect(await saved(page)).toMatchObject({
    bestFish: 7,
    chapterFourCleared: true,
    lift: { quiz: { answered: 3, phase: 'done' }, waves: 3 },
  });
  await page.getByRole('button', { name: 'Ride again · new questions', exact: true }).click();
  await page.waitForFunction(() => {
    const s = window.__DECODIFY__?.scene.getScene('KhadokLift') as any;
    return s?.state?.quiz && s.state.quiz.answered === 0;
  });
  expect((await saved(page)).lift.quiz.order).not.toEqual(q.order);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('khadok.lift-last-deck.v1')!)))
    .toEqual((await saved(page)).lift.quiz.order);
  expect(errors).toEqual([]);
});
test('mobile portrait and landscape quiz stays compact and supports touch answers and pause', async ({
  browser,
  baseURL,
}) => {
  const c = await browser.newContext({baseURL, ...devices['Pixel 7'], reducedMotion: 'reduce' }),
    page = await c.newPage();
  try {
    await enter(page);
    await expect(page.locator('.khadok-lift-quiz')).toBeVisible();
    for (const size of [
      { width: 412, height: 839 },
      { width: 915, height: 412 },
    ]) {
      await page.evaluate(() => document.exitFullscreen().catch(() => {}));
      await page.setViewportSize(size);
      const box = await page.locator('.khadok-lift-quiz').boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(size.width + 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height + 1);
      expect(box!.height).toBeLessThan(size.height * 0.68);
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    }
    await answer(page);
    await answer(page);
    await answer(page);
    await expect(
      page.getByRole('heading', { name: 'Fifth floor reached', exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  } finally {
    await c.close();
  }
});

test('every saved/new question and translated reply fits small portrait and landscape with the exact character identity', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  for (const lang of ['bn', 'en']) {
    const context = await browser.newContext({
        baseURL,
        viewport: { width: 360, height: 640 },
        reducedMotion: 'reduce',
      }),
      page = await context.newPage();
    try {
      await enter(page, lang);
      await expect(page.locator('.khadok-lift-quiz')).toBeVisible({ timeout: 15000 });
      // This case measures DOM text, not gameplay. Leave live rendering to the
      // other cases so software WebGL readbacks cannot starve the layout sweep.
      await page.evaluate(()=>window.__DECODIFY__!.loop.sleep());
      for (const viewport of [
        { width: 360, height: 640 },
        { width: 915, height: 412 },
      ]) {
        await page.setViewportSize(viewport);
        for (let id = 0; id < liftQuestions.length; id++) {
          // A content-layout fixture, not a claimed normal campaign playthrough.
          await page.evaluate((id) => {
            const s = window.__DECODIFY__!.scene.getScene('KhadokLift') as any;
            const q = s.state.quiz;
            q.phase = 'question';
            q.answered = 0;
            q.order = [id, (id + 1) % 24, (id + 2) % 24];
            q.choices = [
              [0, 1, 2],
              [0, 1, 2],
              [0, 1, 2],
            ];
            s.quizFeedback = '';
            s.quizSignature = '';
            s.renderQuiz();
          }, id);
          const bounds = await page.locator('.khadok-lift-quiz').boundingBox();
          expect(bounds!.x).toBeGreaterThanOrEqual(0);
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width + 1);
          expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height + 1);
          for (let slot = 0; slot < 3; slot++) {
            const b = page.locator(`[data-quiz-slot="${slot}"]`);
            await expect(b).toHaveAccessibleName(
              liftQuestions[id].answers[slot][lang as 'bn' | 'en'],
            );
            expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          }
          await expect(page.locator('.khadok-quiz-hint')).toContainText(
            lang === 'bn' ? 'স্কেলেটন তানিশা' : 'Skeleton Tanisha',
          );
          await page.evaluate(
            (hint) => {
              const s = window.__DECODIFY__!.scene.getScene('KhadokLift') as any;
              s.quizFeedback = hint;
              s.renderQuiz();
            },
            liftQuestions[id].hint[lang as 'bn' | 'en'],
          );
          const withHint = await page.locator('.khadok-lift-quiz').boundingBox();
          expect(withHint!.y + withHint!.height).toBeLessThanOrEqual(viewport.height + 1);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    } finally {
      await context.close();
    }
  }
});
