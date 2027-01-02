import { expect, type Page } from '@playwright/test';
/** Play Kanamachhi through real DOM input: listen phase, then touch the marked sound. */
export async function rhythmTap(page: Page, untimed = false): Promise<void> {
  const next = page.locator('.khadok-trail-next');
  if (await next.isVisible()) await next.click();
  await expect(page.locator('.khadok-kanamachhi')).toHaveAttribute('data-phase', 'input', { timeout: 10000 });
  const step = page.locator('.khadok-trail-sequence [aria-current="step"]');
  await expect(step).toBeVisible();
  if (untimed) await page.locator('.khadok-sound-trail > button').last().click();
  const sound = await step.getAttribute('data-sound');
  await page.locator(`button[data-sound="${sound}"]`).click();
}
export async function startRhythm(page: Page, untimed = false): Promise<void> {
  await page.locator('.khadok-trail-next').click();
  await rhythmTap(page, untimed);
}
