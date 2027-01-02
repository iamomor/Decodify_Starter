export const hopPatterns = [[1,2,1,2],[1,2,3,2,4],[1,2,3,4,6,7]];
export function hopSequence(q:any){const o=q.order[q.answered]%2;return hopPatterns[Math.min(q.answered,2)].map(c=>((c-1+o)%8)+1);}
import { expect, type Page } from '@playwright/test';
/** Play one ekka-dokka floor: wait for Tanisha's watch phase, tap cells back. */
export async function hopFloor(page: Page, saved: (p:Page)=>Promise<any>): Promise<void> {
  await expect(page.locator('.khadok-lift-quiz')).toBeVisible({timeout:15000});
  const q=(await saved(page)).lift.quiz;
  await expect(page.locator('.khadok-ekka-cell').first()).toBeEnabled({timeout:15000});
  for(const cell of hopSequence(q))
    await page.locator(`[data-hop-cell="${cell}"]`).click();
}
