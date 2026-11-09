/* The periods a report covers: the match and each of its periods, named
   for how many there are (src/periods.ts: H1 / H2 when two). One list,
   read by the Stats window's columns, the text export, the deck and the
   Report tab, so each is named the same everywhere. */

import type { Half } from '../types';
import { periodNums, periodWords } from '../periods';

export interface Period { key: Half; name: string; short: string }

const MATCH: Period = {key: 'all', name: 'Full Match', short: 'Match'};

/** The match, then each period. */
export const reportPeriods = (): Period[] => [MATCH, ...periodNums().map(n => { const w = periodWords(n); return {key: n, name: w.name, short: w.short}; })];
export const period = (h: Half): Period => h === 'all' ? MATCH : (({name, short}) => ({key: h, name, short}))(periodWords(h));
