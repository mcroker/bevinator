import { expect, test } from 'vitest';
import { PASS_DEFS } from '../../../../ext/passes';
import { shown } from '../../../../listFilter';

/* What Check and Timing put first is the sport's (its `passes`), and
   Check shows the sport's own engine's suggestions, whatever its id. */
test("Check and Timing take the sport's types and engine", () => {
  expect(PASS_DEFS.check.bigTags?.()).toEqual(['penalty', 'freeKick', 'handlingError', 'turnover']);
  expect(PASS_DEFS.rucks.bigTags?.()).toEqual(['tackle']);
  expect(['turnover', 'entry22', 'handlingError', 'penalty', 'dead'].map(k => shown('check', k))).toEqual([true, true, true, false, true]);
  expect(['by:rugby', 'by:veo'].map(k => shown('check', k))).toEqual([true, false]);
  expect(['by:rugby', 'by:veo'].map(k => shown('confirm', k))).toEqual([false, true]);
});

/* Trace's pad: the zones in the sport's order, each its end's colour and
   its own word, then (the ball dead before kick-off) the clock. */
test("Trace's pad names the sport's zones", async () => {
  const {padKeys, setView} = await import('../../../../ext/passes');
  setView('track');
  const labels = padKeys('track').slice(0, 10).map(k => k?.label ?? null);
  expect(labels.slice(0, 4)).toEqual(['Red 22', 'Red half', 'Blue half', 'Blue 22']);
  expect(labels[4]).toBe('Clock running');
});
