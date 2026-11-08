/* ---------------------------------------------------------------
   STAT ROWS
   What the stats views show, as config: sections of rows, each a label
   and how to show its number (and the detail under it) from computeStats.
   The Report tab draws them as tiles for the half on show, the Stats
   window as a table of H1 | H2 | Match. The numbers are all stats.ts's;
   here is only how they read. The sections are the sport's
   (sports/rugby/statRows.ts).
---------------------------------------------------------------- */

import type { Stats } from './types';
import type { BarTone } from './sports';
import { sportLogic } from './sports/logic';

export interface StatRow {
  key: string;
  label: string;
  value: (s: Stats) => string | number;
  sub?: (s: Stats) => string;
  /** A long value, drawn smaller. */
  small?: boolean;
  /** A bar of shares, left to right, each with its tone and a label for
      the part (shown in it when there's room). */
  bar?: (s: Stats) => BarPart[] | null;
}

/** Ours blue, theirs red; the lighter ones the halves outside the 22s. */
export type { BarTone };
export interface BarPart { pct: number; tone: BarTone; label: string; }

export interface StatSection { title: string; note?: string; rows: StatRow[]; }

/** The sport's sections (sports/rugby/statRows.ts). */
export const STAT_SECTIONS: StatSection[] = sportLogic().statSections;
