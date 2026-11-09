/* The periods a report covers: the match and each half. One list, read by
   the Stats window's columns, the text export, the deck and the Report
   tab, so each is named the same everywhere. */

import type { Half, PeriodNum } from '../types';

export interface Period { key: Half; name: string; short: string }

export const PERIODS: Period[] = [
  {key: 'all', name: 'Full Match', short: 'Match'},
  {key: 1, name: 'Half 1', short: 'H1'},
  {key: 2, name: 'Half 2', short: 'H2'},
];
/** The halves alone, in order. */
export const HALVES = PERIODS.filter((p): p is Period & {key: PeriodNum} => p.key !== 'all');
export const period = (h: Half): Period => PERIODS.find(p => p.key === h)!;
