/* The harness, opened for a test: its panel (in an open shadow root,
   which Playwright's locators pierce), and a check that nothing logged an
   error. */

import { expect, test as base, type Page } from '@playwright/test';

/* What the harness can't help: the StreamDock pad's socket with no plugin
   running, and Google Fonts offline. */
const EXPECTED = [/127\.0\.0\.1:38731/, /fonts\.(googleapis|gstatic)\.com/, /ERR_CONNECTION_REFUSED/];

export const test = base.extend<{errors: string[]}>({
  errors: [async ({page}, use) => {
    const errors: string[] = [];
    // The app's own dev warnings ("Live Tag: no key for …") count as errors.
    page.on('console', m => { if((m.type() === 'error' || /^Live Tag:/.test(m.text())) && !EXPECTED.some(r => r.test(m.text()))) errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    await use(errors);
    expect(errors, 'console errors').toEqual([]);
  }, {auto: true}],
});
export { expect };

/** The harness's host window (`?sport=` for another sport), ready. */
export async function openHarness(page: Page, query = ''){
  await page.goto('/harness.html'+(query ? '?'+query : ''));
  await expect(panel(page).locator('.lt-views')).toBeVisible();
  // The host picks the opening pass once its cues and info are in.
  await expect(panel(page).locator('.lt-view.active')).toHaveCount(1);
  return panel(page);
}

export const panel = (page: Page) => page.locator('#host');

/** A pass by its stepper button (the views keep their old keys: track, review, rucks, stats). */
export async function goPass(page: Page, view: string){
  await panel(page).locator(`.lt-view[data-arg="${view}"]`).click();
  await expect(panel(page).locator('.app')).toHaveClass(new RegExp(`\\b${view}-view\\b`));
}

/** A key as the analyst types it, with focus off any field. */
export async function key(page: Page, k: string){
  await page.locator('#fakevideo').click();
  await page.keyboard.press(k);
}

/** The fake video's time, from the harness's readout (refreshed every
    250 ms, so read after a refresh, not straight after a key). */
export async function videoTime(page: Page){
  await page.waitForTimeout(300);
  const t = await page.locator('#fakevideo').textContent();
  return parseFloat(/video ([\d.]+)/.exec(t ?? '')?.[1] ?? 'NaN');
}
