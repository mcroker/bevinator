/* A match's periods, however many: the code works on periods, and "half"
   is only their name when there are two. How many there are, and every
   word for one (H1, Half-time, Q3, …), is worked out here, once.

   What's the sport's is its `periods` (sports/<sport>/data/periods.ts:
   the count, the most, when the ends change, its own words if any); the
   words by count are every sport's, here.

   The stored names stay as they were (an event's and a mark's `half`,
   `state.half`, `currentHalf`, the cue kinds `halfStart` / `halfEnd`):
   each now means the period's number, from 1. */

import { state } from './state';
import { getVideo } from './session/video';
import { sport } from './sports';
import type { PeriodNum } from './types';

/** How many periods the match has: the source's, once it gives each a
    start (Veo's periods, or its Half start markers), else the sport's
    usual count; never fewer than a period anything was marked or tagged in. */
export function periodCount(): number {
  const source = getVideo()?.periodStarts?.length ?? 0;
  let most = source > 1 ? source : sport().periods.count;
  for(const m of state.marks) if(m.half > most) most = m.half;
  for(const e of state.events) if(e.half > most) most = e.half;
  return most;
}

/** The most periods a match of the sport can have (extra time: `periods.max`). */
export const periodMax = (): number => sport().periods.max ?? sport().periods.count;

/** Every period's number, in order. */
export const periodNums = (count = periodCount()): PeriodNum[] => Array.from({length: count}, (_, i) => i + 1);

export interface PeriodWords {
  /** In a column or a button: H1, Q3, P2. */
  short: string;
  /** In a heading: Half 1, Quarter 3, Period 2. */
  name: string;
  /** Its whistle at the start: H1 start. */
  start: string;
  /** Its whistle at the end: Half-time, Full-time, End of Q1. */
  end: string;
  /** What one is called in a sentence: half, quarter, period. */
  noun: string;
}

/** The words for period `n` of `count`: the sport's own if it has them
    (its `periods.words`), else by the count, as every sport names them:
    halves when there are two, quarters when four, else periods. */
export function periodWords(n: PeriodNum, count = periodCount()): PeriodWords {
  const own = sport().periods.words;
  if(own) return own(n, count);
  const last = n >= count;
  if(count === 2) return {short: 'H'+n, name: 'Half '+n, start: 'H'+n+' start', end: last ? 'Full-time' : 'Half-time', noun: 'half'};
  if(count === 4) return {short: 'Q'+n, name: 'Quarter '+n, start: 'Q'+n+' start', end: last ? 'Full-time' : n === 2 ? 'Half-time' : 'End of Q'+n, noun: 'quarter'};
  return {short: 'P'+n, name: 'Period '+n, start: 'P'+n+' start', end: last ? 'Full-time' : 'End of P'+n, noun: 'period'};
}

/** The period a moment is in, from each period's start: session/video.ts periodOf. */
export { periodOf } from './session/video';

/** The sport's usual words for a period, for text that doesn't wait for
    the match (its usual count: two halves, H1). */
export const usualWords = (n: PeriodNum): PeriodWords => periodWords(n, sport().periods.count);
/** "H1 attack": which way we attack in the first period, named for the sport's. */
export const firstAttack = () => usualWords(1).short+' attack';
/** When the ends change, in words: "the second half swaps", "the ends change each quarter". */
export function endsWord(): string {
  const w = usualWords(2);
  return sport().periods.swapEnds === 'half' ? 'the ends change at half-time' : w.noun === 'half' ? 'the second half swaps' : 'the ends change each '+w.noun;
}
/** Every period's short name, joined: "H1 or H2", "Q1, Q2, Q3 or Q4". */
export function periodList(join = 'or', count = periodCount()): string {
  const s = periodNums(count).map(n => periodWords(n, count).short);
  return s.length > 1 ? s.slice(0, -1).join(', ')+' '+join+' '+s[s.length - 1] : s.join('');
}

/** Whether the teams play towards the other end from the first period's in
    period `n`: every period by default, or only after half-time (a sport
    with quarters whose ends change at the half: `periods.swapEnds`). */
export function endsSwapped(n: PeriodNum, count = periodCount()): boolean {
  return sport().periods.swapEnds === 'half' ? n > count / 2 : n % 2 === 0;
}
