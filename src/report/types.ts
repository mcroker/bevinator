/* A report is a template: blocks in order, each shown in the outputs it's
   for. The blocks are every sport's (report/render.ts and the renderers
   draw them); the sport fills them with its metrics and lists its reports
   (its code's `reports`). No report works anything out: the numbers
   are stats.ts's and players.ts's, their words report/metric.ts's. */

import type { Half, PeriodNum } from '../types';
import type { Needs } from './needs';

/** Where a report goes: the Report tab, the Stats window, the text
    export, the PowerPoint deck. */
export type Output = 'view' | 'window' | 'text' | 'deck';

/** A heading and its metrics, by key (report/metric.ts). */
export interface SectionDef {
  title: string;
  note?: string;
  metrics: string[];
  /** Drawn compactly where room is short (the deck). */
  dense?: boolean;
}

export type Block =
  /** The names and the score (and each side's line under its name). */
  | {kind: 'head'}
  /** The summary typed on the Report tab. */
  | {kind: 'summary'}
  /** The observations drafted from the numbers (observations.ts). */
  | {kind: 'observations'}
  /** Sections of metrics, in columns where there's room (the deck); for
      `period`, else for each period the output covers: the one on show
      (view), side by side (window), each in turn (text). */
  | {kind: 'stats'; period?: Half; columns: SectionDef[][]}
  /** Two periods side by side (H1 v H2). */
  | {kind: 'compare'; periods: [PeriodNum, PeriodNum]; columns: SectionDef[][]}
  /** Every named player's numbers (players.ts). */
  | {kind: 'players'}
  /** One player: their numbers per period and the events naming them. */
  | {kind: 'player'}
  /** The maps drawn from the events, as chosen for the deck. */
  | {kind: 'maps'}
  /** Every event in match order. */
  | {kind: 'eventLog'};

/** A block, and the outputs it's for (all of the report's, without `in`). */
export type Placed = Block & {in?: Output[]};

export interface ReportDef {
  id: string;
  name: string;
  /** What it's for, in the picker's tip. */
  tip: string;
  /** What the workflow must capture for it to be offered. */
  needs?: Needs;
  /** Where it can go. */
  outputs: Output[];
  blocks: Placed[];
}
