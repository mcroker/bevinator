import { test, expect, openHarness, goPass, key, panel, videoTime } from './helpers';

/** Paused, on to at least this second with → (5 s a press): no wall-clock playing. */
async function stepTo(page: import('@playwright/test').Page, t: number){
  for(let i = 0; i < 40 && await videoTime(page) < t; i++) await key(page, 'ArrowRight');
  expect(await videoTime(page)).toBeGreaterThanOrEqual(t);
}

test('Trace: dead ball before the half starts; D makes it dead, R restarts it', async ({page}) => {
  await openHarness(page);
  await goPass(page, 'track');
  const ball = panel(page).locator('.lt-nb-ball');
  await expect(ball).toHaveClass(/\bdead\b/);
  // Into the first half (Veo's half start is at 60 s): live, nobody's ball yet.
  await stepTo(page, 70);
  await expect(ball).not.toHaveClass(/\bdead\b/);
  await key(page, 'd');
  await expect(ball).toHaveClass(/\bdead\b/);
  await expect(panel(page).locator('.lt-mark .lm', {hasText: 'Ball dead'}).first()).toBeVisible();
  await key(page, 'r');
  await expect(ball).not.toHaveClass(/\bdead\b/);
});

test('← → move the video 5 s and never past its start', async ({page}) => {
  await openHarness(page);
  await goPass(page, 'track');
  await stepTo(page, 10);
  const t = await videoTime(page);
  await key(page, 'ArrowLeft');
  await expect.poll(() => videoTime(page)).toBeCloseTo(t - 5, 0);
  for(let i = 0; i < 20; i++) await key(page, 'ArrowLeft');
  await expect.poll(() => videoTime(page)).toBe(0);
});
