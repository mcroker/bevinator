import { test, expect, openHarness, goPass, key, panel } from './helpers';

test('a follower window follows a tag made in the host, and the pass shown', async ({page, context}) => {
  await openHarness(page);
  const follower = await context.newPage();
  await follower.goto('/harness.html?follower');
  await expect(panel(follower).locator('.lt-views')).toBeVisible();
  await goPass(page, 'tag');
  // The session's pass is every window's.
  await expect(panel(follower).locator('.lt-view.active')).toHaveAttribute('data-arg', 'tag');
  await key(page, 't');
  await expect(panel(follower).locator('.lt-mark .lm', {hasText: 'Tackle'})).toHaveCount(1);
  // And back: a tag in the follower reaches the host.
  await follower.locator('#host').click({position: {x: 5, y: 5}});
  await follower.keyboard.press('m');
  await expect(panel(page).locator('.lt-mark .lm', {hasText: 'Missed'})).toHaveCount(1);
});

for(const kind of ['stats', 'keys', 'timeline', 'control', 'list', 'map']){
  test(`the ${kind} window renders`, async ({page, context}) => {
    await openHarness(page);
    const w = await context.newPage();
    const errors: string[] = [];
    w.on('pageerror', e => errors.push(e.message));
    await w.goto('/harness.html?follower&kind='+kind);
    await expect.poll(() => w.locator('#host').evaluate(el => (el.shadowRoot ?? el).textContent?.length ?? 0)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}
