import { test, expect, openHarness, goPass, key, panel, videoTime } from './helpers';

test('Space plays and pauses the video', async ({page}) => {
  await openHarness(page);
  await goPass(page, 'tag');
  await expect(page.locator('#fakevideo')).toContainText('(paused)');
  await key(page, 'Space');
  await expect(page.locator('#fakevideo')).not.toContainText('(paused)');
  const t = await videoTime(page);
  await expect.poll(() => videoTime(page)).toBeGreaterThan(t);
  await key(page, 'Space');
  await expect(page.locator('#fakevideo')).toContainText('(paused)');
});

test("Tag's keys tag at the video's time; Undo last takes it back", async ({page}) => {
  await openHarness(page);
  await goPass(page, 'tag');
  const p = panel(page);
  const rows = p.locator('.lt-mark .lm', {hasText: 'Tackle'});
  await expect(rows).toHaveCount(0);
  await key(page, 't');
  await expect(rows).toHaveCount(1);
  await key(page, 'p');
  await expect(p.locator('.lt-mark .lm', {hasText: 'Pass'})).toHaveCount(1);
  await p.getByRole('button', {name: 'Undo last'}).click();
  await expect(p.locator('.lt-mark .lm', {hasText: 'Pass'})).toHaveCount(0);
  await expect(rows).toHaveCount(1);
});

test("More… opens the rest of Tag's buttons in the pop-up, pausing the video; Esc closes it", async ({page}) => {
  await openHarness(page);
  await goPass(page, 'tag');
  const p = panel(page);
  await key(page, 'Space');
  await p.getByRole('button', {name: 'More…'}).click();
  const pop = p.locator('.lt-addpop');
  await expect(pop.locator('.tagbtn', {hasText: 'Lineout'})).toBeVisible();
  await expect(page.locator('#fakevideo')).toContainText('(paused)');
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  // It was playing when it opened, so it plays on.
  await expect(page.locator('#fakevideo')).not.toContainText('(paused)');
});
