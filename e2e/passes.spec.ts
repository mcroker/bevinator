import { test, expect, openHarness, goPass, panel } from './helpers';

const PASSES = ['setup', 'confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players', 'stats'];

test('opens on Confirm: Setup is done (the fake source names the teams and date)', async ({page}) => {
  const p = await openHarness(page);
  await expect(p.locator('.lt-view.active')).toHaveAttribute('data-arg', 'confirm');
});

test('every pass opens from the stepper, and the panel never scrolls as a whole', async ({page}) => {
  await openHarness(page);
  for(const v of PASSES){
    await goPass(page, v);
    await expect(panel(page).locator(`.lt-view[data-arg="${v}"]`)).toHaveClass(/active/);
    // Setup's and Report's pages scroll in their place; the panel itself never does.
    const {sh, ch} = await panel(page).locator('.lt-panel').evaluate(el => ({sh: el.scrollHeight, ch: el.clientHeight}));
    expect(sh, v).toBeLessThanOrEqual(ch + 1);
  }
});

test('discrete passes have no tag pad on the card; continuous ones do', async ({page}) => {
  await openHarness(page);
  for(const v of ['confirm', 'check', 'review', 'rucks', 'players']){
    await goPass(page, v);
    await expect(panel(page).locator('.lt-pass')).toHaveClass(/lt-pass-discrete/);
    await expect(panel(page).locator('.lt-pass .lt-tagpad')).toHaveCount(0);
  }
  for(const v of ['track', 'tag']){
    await goPass(page, v);
    await expect(panel(page).locator('.lt-pass')).toHaveClass(/lt-pass-continuous/);
    await expect(panel(page).locator('.lt-pass .lt-tagpad')).toBeVisible();
  }
});
