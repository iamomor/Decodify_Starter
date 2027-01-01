import { expect, test } from '@playwright/test';

// Menu dedupe: "New Game" / "নতুন যাত্রা" is the single journey entry and
// opens chapter select in every save state; there is no separate
// Chapters / অধ্যায় নির্বাচন button duplicating that output.
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

test('English: one journey entry opens chapter select, no duplicate Chapters button', async ({
  page,
}) => {
  await page.goto('/?renderer=canvas&lang=en');
  await expect(page.getByRole('button', { name: 'New Game', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chapters', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'New Game', exact: true }).tap();
  await expect(page.getByRole('heading', { name: 'Chapters' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play Chapter 1', exact: true })).toBeEnabled();
  await expect(page.locator('button[data-locked="true"]')).toHaveCount(5);
  await page.getByRole('button', { name: 'Back to title' }).tap();
  await expect(page.getByRole('button', { name: 'New Game', exact: true })).toBeVisible();
});

test('Bangla: one journey entry opens chapter select, no duplicate button', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'khadok.progress.v1',
      JSON.stringify({ version: 1, chapterOneCleared: true, bestFish: 3 }),
    );
  });
  await page.goto('/?renderer=canvas&lang=bn');
  await expect(page.getByRole('button', { name: 'নতুন যাত্রা', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'অধ্যায় নির্বাচন', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'নতুন যাত্রা', exact: true }).tap();
  await expect(page.getByRole('heading', { name: 'অধ্যায় নির্বাচন' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'প্রথম অধ্যায় খেলো', exact: true })).toBeEnabled();
  // Chapter 2 unlocked by seeded progress: resume path stays reachable.
  await expect(page.locator('button[data-locked="true"]')).toHaveCount(4);
  await page.getByRole('button', { name: 'মূল মেনুতে ফেরো' }).tap();
  await expect(page.getByRole('button', { name: 'নতুন যাত্রা', exact: true })).toBeVisible();
});
