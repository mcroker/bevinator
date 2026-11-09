import { expect, test } from 'vitest';
import { PASS_DEFS } from '../../src/ext/passes';
import { shown } from '../../src/listFilter';

/* What Check and Timing put first is the sport's (its `passes`), and
   Check shows the sport's own engine's suggestions, whatever its id. */
test("Check and Timing take the sport's types and engine", () => {
  expect(PASS_DEFS.check.bigTags?.()).toEqual(['penalty', 'freeKick', 'handlingError', 'turnover']);
  expect(PASS_DEFS.rucks.bigTags?.()).toEqual(['tackle']);
  expect(['turnover', 'entry22', 'handlingError', 'penalty', 'dead'].map(k => shown('check', k))).toEqual([true, true, true, false, true]);
  expect(['by:rugby', 'by:veo'].map(k => shown('check', k))).toEqual([true, false]);
  expect(['by:rugby', 'by:veo'].map(k => shown('confirm', k))).toEqual([false, true]);
});
