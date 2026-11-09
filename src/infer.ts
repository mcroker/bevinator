/* ---------------------------------------------------------------
   WHAT EVERY ENGINE SHARES — reading the evidence
   Small pure helpers over Trace's clicks and what's tagged, for any
   sport's engines (src/engines, src/sports/<sport>/engine.ts). The sport's
   own guessers are its own (rugby's: sports/rugby/guess.ts).
---------------------------------------------------------------- */

import { state } from './state';
import type { EventType, HalfNum, TagEvent, TrackMark } from './types';
import { def, isSuggested } from './catalogue';
import { eventSeconds, marksIn } from './track';
import type { Guess, Made } from './engines/types';

export const isDeadMark = (m: TrackMark) => (m.kind === 'ball' && m.value === 'dead') || m.kind === 'period';

/** A guess and why it was made, worded to follow the value ("ours,
    awarded the penalty"). */
export interface Why<T> { value: T; why: string }

/** A guess cut to what isn't answered already; null if that's nothing. */
export function blanks(e: TagEvent, g: Guess | null): Guess | null {
  if(!g) return null;
  const out: Guess = {};
  if(g.outcome && !e.outcome && def(e.type).outcomes.some(o => o.key === g.outcome)) out.outcome = g.outcome;
  for(const [k, v] of Object.entries(g.attrs ?? {})) if(!e.attrs?.[k]) (out.attrs ??= {})[k] = v;
  return out.outcome || out.attrs ? out : null;
}

/* ---- What the engines share ---- */

/** A suggested event at a mark's (or marker's) moment. */
export const made = (id: string, type: EventType, m: {half: HalfNum; time: string; t: number}, auto: Made['auto']): Made =>
  ({id, type, half: m.half, time: m.time, videoTime: m.t, auto});
/** The events that count: not suggestions (nor rejected ones). */
export const real = () => state.events.filter(e => !isSuggested(e));
/** One of these types is tagged (or taken) in this window: no suggestion is wanted for it. */
export const taggedNear = (types: string[], half: HalfNum, from: number, to: number) =>
  real().some(e => e.half === half && types.includes(e.type) && (eventSeconds(e) ?? -1e9) >= from && (eventSeconds(e) ?? 1e9) <= to);
/** Whose ball it was last, by the clicks up to t. */
export const lastPoss = (half: HalfNum, t: number) => marksIn(half).filter(m => m.kind === 'zone' && m.poss && m.t <= t).pop()?.poss;
