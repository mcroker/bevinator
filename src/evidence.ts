/* ---------------------------------------------------------------
   EVIDENCE — what a sport's suggestion rules read
   Track's clicks and dead balls, Veo's markers, what's tagged, and where
   the camera looked, put as questions any sport's rules ask: the next
   click after a moment, the whistle it belongs to, how play restarted,
   whose ball it was. The rules themselves are the sport's
   (sports/rugby/rules.ts); the engine that runs them is infer.ts.
---------------------------------------------------------------- */

import { state } from './state';
import type { EventType, HalfNum, TagEvent, TrackMark } from './types';
import { isSuggested } from './catalogue';
import { ZONES, attacksLeft, contextAt, eventSeconds, marksIn, whistleEvent } from './track';

export const AFTER = 15;   // seconds: the next click has to come within this
export const NEAR = 3;     // seconds: an event this close to a whistle is that whistle

export const isDead = (m: TrackMark) => (m.kind === 'ball' && m.value === 'dead') || m.kind === 'period';
export const isLive = (m: TrackMark) => m.kind === 'zone' || (m.kind === 'ball' && m.value === 'live');
export const other = (t: 'us' | 'opp'): 'us' | 'opp' => t === 'us' ? 'opp' : 'us';
/** A zone's place from the end we attack: 0 is the first, smaller is further up. */
export const up = (z?: string) => ZONES.findIndex(x => x.key === z);

/** The first position clicked after t, if it comes soon and before the
    ball goes dead again. */
export function nextPosition(half: HalfNum, t: number, within = AFTER): TrackMark | null {
  for(const m of marksIn(half)){
    if(m.t <= t) continue;
    if(m.t - t > within) return null;
    if(m.kind === 'zone') return m;
    if(isDead(m)) return null;
  }
  return null;
}

/** The dead-ball mark a moment belongs to: the latest whistle at or
    before t, while the ball is still dead. */
export function deadMarkAt(half: HalfNum, t: number): TrackMark | null {
  if(contextAt(t, half).ball !== 'dead') return null;
  return marksIn(half).filter(m => m.t <= t && isDead(m)).pop() ?? null;
}

/** The offence a whistle was for (a penalty, free kick or handling
    error), found by time however it was tagged (track.ts whistleEvent). */
export const eventAtWhistle = (dead: TrackMark): TagEvent | undefined => whistleEvent(dead);

/** How a dead spell ended: the first restart after it. */
export function restartAfter(dead: TrackMark): TrackMark | null {
  return marksIn(dead.half).find(m => m.t > dead.t && isLive(m)) ?? null;
}

/* ---- Guessers ----
   Pure functions from the evidence (Track, Veo's markers, what's tagged)
   to a value and the reason for it. The boxes over the video show the
   guess and its reason; the rules store it as a suggestion. */

/** A guess and why it was made, worded to follow the value ("ours,
    awarded the penalty"). */
export interface Why<T> { value: T; why: string }

/** What a fill rule guesses for an event: its outcome and details. */
export type Guess = {outcome?: string; attrs?: Record<string, string>};

/** An event a make rule makes: a suggestion, so it has an `auto`. */
export type Made = TagEvent & {auto: NonNullable<TagEvent['auto']>};

/** The events that aren't suggestions. */
export const real = () => state.events.filter(e => !isSuggested(e));
/** Whether any of these types was tagged (not suggested) in a stretch of a half. */
export const taggedNear = (types: string[], half: HalfNum, from: number, to: number) =>
  real().some(e => e.half === half && types.includes(e.type) && (eventSeconds(e) ?? -1e9) >= from && (eventSeconds(e) ?? 1e9) <= to);
/** Whose ball it was last, by the clicks up to t. */
export const lastPoss = (half: HalfNum, t: number) => marksIn(half).filter(m => m.kind === 'zone' && m.poss && m.t <= t).pop()?.poss;

/* Where the follow-cam looked (the Veo tab sets it once Veo's camera data
   has loaded: 0 at the camera's left dead-ball line, 1 at its right).
   Elsewhere (the web build, a detached window, the harness) it's null. */
let cameraLook: ((t: number) => number | null) | null = null;
export const setCameraLook = (fn: typeof cameraLook) => { cameraLook = fn; };

/* A score comes at the end the camera has followed play to, so that end
   says who scored it: ours if it's the end we attack (state.camera.attack,
   swapped for the second half). Averaged over a few seconds round the
   moment, and only when it's clearly one end (outside the middle 40%). */
const LOOK_FROM = -5, LOOK_TO = 2, LOOK_EDGE = 0.3;
export function cameraSide(half: HalfNum, t: number): Why<'us' | 'opp'> | undefined {
  if(!cameraLook || !state.camera.attack) return undefined;
  const at: number[] = [];
  for(let s = t + LOOK_FROM; s <= t + LOOK_TO; s += 0.5){ const f = cameraLook(s); if(f != null && isFinite(f)) at.push(f); }
  if(at.length < 4) return undefined;
  const f = at.reduce((a, b) => a + b, 0) / at.length;
  // 0 at the line we attack, 1 at the one we defend (maps' attack-up).
  const left = attacksLeft(state.camera.attack === 'left', half);
  const up = left ? f : 1 - f;
  const value = up < LOOK_EDGE ? 'us' : up > 1 - LOOK_EDGE ? 'opp' : undefined;
  if(!value) return undefined;
  // Said in full, so a wrong side can be traced: the half it was read in is the usual culprit.
  const cam = f < 0.5 ? 'left' : 'right';
  const noH2 = half === 1 && !marksIn(2).some(m => m.kind === 'period' && m.value === 'start');
  return {value, why: 'the camera faced its '+cam+' end, the end we '+(value === 'us' ? 'attack' : 'defend')+' in H'+half
    +' (we attack camera-'+(left ? 'left' : 'right')+')'+(noH2 ? '; no H2 start is marked, so every marker counts as H1' : '')};
}

/** An app-made event, at a mark's moment. */
export const made = (id: string, type: EventType, m: {half: HalfNum; time: string; t: number}, auto: Made['auto']): Made =>
  ({id, type, half: m.half, time: m.time, videoTime: m.t, auto});

/* ---- A sport's rules, as the engine (infer.ts) runs them ----
   Each is named (`id`, stored as `auto.rule`) and says why (`why`, which
   Review shows). */

/** Makes events for real (not suggestions) once: a goal kick for Locate. */
export interface RealRule { id: string; why: string; make: (out: TagEvent[]) => void }
/** Guesses blanks on an event that was tagged. A type takes the first that applies. */
export interface FillRule { id: string; why: string; applies: (e: TagEvent) => boolean; guess: (e: TagEvent) => Guess | null }
/** Makes suggested events from the evidence. */
export interface MakeRule {
  id: string; why: string; make: (out: Made[]) => void;
  /** Made from Veo's markers: with none of them read yet, its suggestions
      are kept (unknown, not gone), and they're never matched to an
      earlier build's by source. */
  fromVeo?: true;
  /** Its reason for one event, when the event says more than `why`. */
  reason?: (e: TagEvent) => string | undefined;
}

/** A sport's suggestion rules, and its ranking of why the ball went dead. */
export interface SportRules<S extends string = string> {
  fill: FillRule[];
  make: MakeRule[];
  real: RealRule[];
  /** Why a dead ball went dead: every reason the evidence allows, most likely first (Check). */
  deadReasons(dead: TrackMark): Why<S>[];
}
