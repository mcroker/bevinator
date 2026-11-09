/* ---------------------------------------------------------------
   METRICS
   Each number a report shows, defined once: its label, how its value and
   the line under it read from computeStats, what it means (the glossary),
   whether more is better, and what the workflow must capture for it. The
   tiles, the Stats window, the text export and the deck all show these,
   so a stat reads the same in each. The numbers themselves are stats.ts's;
   here is only how they read. Every sport's metrics are report/common.ts's;
   the sport adds its own (sports/rugby/metrics.ts).
---------------------------------------------------------------- */

import type { BarTone } from '../sports/types';
import type { MatchStats } from '../types';
import type { Needs } from './needs';
import { meetsNeeds } from './needs';
import { commonMetrics } from './common';
import { sportLogic } from '../sports/logic';

/** A share in a bar: its %, its colour, its name. */
export interface BarPart { pct: number; tone: BarTone; label: string }

export interface Metric<S = MatchStats> {
  key: string;
  label: string;
  /** A shorter label, for a narrow column (the deck's H1 v H2). */
  short?: string;
  value: (s: S) => string | number;
  /** The line under the value, for one period's numbers. */
  sub?: (s: S) => string;
  /** What it measures, in a few words, where there is no one period's
      line to show (the deck's H1 v H2). */
  about?: string;
  /** What it measures, in full (the glossary). */
  define?: string;
  /** More is good (pos) or bad (neg): the deck colours it. */
  tone?: 'pos' | 'neg';
  /** A long value, drawn smaller. */
  small?: boolean;
  /** A breakdown of the metric before it (each kick outcome): drawn small. */
  minor?: boolean;
  /** A bar of shares, left to right (shown in it when there's room). */
  bar?: (s: S) => BarPart[] | null;
  /** What the workflow must capture for it to be shown. */
  needs?: Needs;
}

let byKey: Map<string, Metric> | null = null;
/** Every metric, by key: every sport's, then the sport's own. Made on
    first use, as the sport's are read through sportLogic(). */
function registry(){
  if(!byKey){
    byKey = new Map();
    for(const m of [...commonMetrics(), ...sportLogic().metrics]){
      if(byKey.has(m.key)) throw new Error('Two metrics named '+m.key);
      byKey.set(m.key, m);
    }
  }
  return byKey;
}

/** A metric by key; an unknown key is a mistake in a report's definition. */
export function metric(key: string): Metric {
  const m = registry().get(key);
  if(!m) throw new Error('No metric '+key);
  return m;
}
export const allMetrics = () => [...registry().values()];

/** The metrics of a list the workflow can answer. */
export const shown = (keys: string[]) => keys.map(metric).filter(m => meetsNeeds(m.needs));
