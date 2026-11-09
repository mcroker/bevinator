import { test, expect, openHarness, goPass, panel } from './helpers';

test('?sport=soccer boots Football: thirds in the match bar, its own Tag buttons', async ({page}) => {
  await openHarness(page, 'sport=soccer');
  await expect(panel(page).locator('.lt-nb-ball i')).toHaveCount(3);
  await goPass(page, 'tag');
  await expect(panel(page).locator('.tagbtn', {hasText: 'Shot'}).first()).toBeVisible();
  await expect(panel(page).locator('.tagbtn', {hasText: 'Ruck'})).toHaveCount(0);
});

test('rugby has four zones in the match bar', async ({page}) => {
  await openHarness(page);
  await expect(panel(page).locator('.lt-nb-ball i')).toHaveCount(4);
});
