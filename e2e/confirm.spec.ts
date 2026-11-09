import { test, expect, openHarness, key, panel } from './helpers';

const todo = async (page: import('@playwright/test').Page) =>
  parseInt(await panel(page).locator('.lt-confirm h3 span').first().textContent() ?? 'NaN');

test('the halves come first, then Enter accepts the open item and moves on', async ({page}) => {
  const p = await openHarness(page);
  await expect(p.locator('.lt-halves')).toBeVisible();
  await expect(p.locator('.rv-current .rv-l')).toHaveText('Half start');
  const before = await todo(page);
  await key(page, 'Enter');
  await expect.poll(() => todo(page)).toBe(before - 1);
  await expect(p.locator('.lt-halves li').first()).not.toContainText('to confirm');
});

test('‹ › step through every item, done or not', async ({page}) => {
  const p = await openHarness(page);
  await expect(p.locator('.rv-pos')).toHaveText(/^1 of \d+$/);
  await key(page, 'Shift+ArrowRight');
  await expect(p.locator('.rv-pos')).toHaveText(/^2 of \d+$/);
  await key(page, 'Shift+ArrowLeft');
  await expect(p.locator('.rv-pos')).toHaveText(/^1 of \d+$/);
});

test("Esc rejects Veo's suggestion, and it stays out of the count", async ({page}) => {
  const p = await openHarness(page);
  // Past the halves, to the first of Veo's set pieces (the lineout at 300 s).
  for(let i = 0; i < 6 && !/Lineout/.test(await p.locator('.rv-current .rv-l').textContent() ?? ''); i++) await key(page, 'Shift+ArrowRight');
  await expect(p.locator('.rv-current .rv-l')).toContainText('Lineout');
  const before = await todo(page);
  await key(page, 'Escape');
  await expect.poll(() => todo(page)).toBe(before - 1);
});
