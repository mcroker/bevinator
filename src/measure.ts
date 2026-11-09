/* ---------------------------------------------------------------
   LOCATE (in Details, pass 4) and RUCK TIMING (Timing, pass 5) — extension
   Where things were on the pitch: penalties, either side's (where, and
   how taken), our kicks from hand (from and to), attempts at goal (from
   where, made or missed), restart kicks (where they landed) and set
   pieces (where). Details asks it of the event open in its card, with
   the rest of what the event needs; Confirm (pass 1) asks where each set
   piece was as it's confirmed. The prompt on the video says what to
   click.
---------------------------------------------------------------- */

import { changed } from './store';
import { state } from './state';
import type { TagEvent } from './types';
import { attrOf, def, isSuggested, isTimed, locateSteps, type Step } from './catalogue';
import { currentSeconds } from './clock';
import { createEvent, removeEvent, saveEdit } from './tagging';
import { patchEvent } from './sync/sync';
import { eventSeconds } from './track';
import { playClip } from './clip';
import { word } from './words';

export type { Step };
/** What each kind of moment asks for, in order: the catalogue's `locate`. */
export const stepsFor = locateSteps;

const done = (e: TagEvent, s: Step) =>
  s === 'pos' ? !!e.pos : s === 'end' ? !!e.end : s === 'option' ? !!e.attrs?.option : !!e.outcome;

/** What's still to do to place it; only against the video. */
export const pendingStep = (e: TagEvent): Step | null => e.videoTime == null ? null : stepsFor(e).find(s => !done(e, s)) ?? null;
/** Clicks on the video: where it was, where it landed. */
export const isClickStep = (s: Step | null): s is 'pos' | 'end' => s === 'pos' || s === 'end';

/* ---- kicks at goal ----
   A type's `goal` (rugby's goal kick, made by its engine's rules). */

/** A kick at goal made scores: the event its `goal` says, unless one like
    it is tagged there already. Missed takes back the one it made. On its
    outcome, wherever that's set. */
export function syncGoalPoints(g: TagEvent){
  const goal = def(g.type).goal;
  if(!goal) return;
  const make = goal.makes[g.attrs?.[goal.by] ?? goal.else] ?? goal.makes[goal.else];
  if(!make) return;
  const like = (e: TagEvent) => e.type === make.type && Object.entries(make.attrs ?? {}).every(([k, v]) => attrOf(e, k) === v);
  const own = state.events.find(e => e.link === g.id && like(e));
  if(g.outcome === 'made'){
    if(own) return;
    const t = eventSeconds(g) ?? 0;
    const tagged = state.events.some(e => like(e) && e.half === g.half && Math.abs((eventSeconds(e) ?? -1e9) - t) <= 90);
    if(!tagged) createEvent({type: make.type, half: g.half, time: g.time, videoTime: g.videoTime, link: g.id,
      ...(make.outcome ? {outcome: make.outcome} : {}), ...(make.attrs ? {attrs: {...make.attrs}} : {})});
  } else if(own) removeEvent(own.id);
}

/* ---- placing ---- */

/** The event being placed: the one open in Details, else the one a
    discrete pass's Locate asked for (`placeId`). */
const openOne = () => state.events.find(x => x.id === (state.view !== 'review' && state.placeId ? state.placeId : state.reviewId)) ?? null;

/** What the open event wants placed now, for the prompt on the video. */
export function currentStep(): {e: TagEvent; step: 'pos' | 'end'} | null {
  const e = openOne();
  const step = e ? pendingStep(e) : null;
  return e && isClickStep(step) ? {e, step} : null;
}

/** A click on the video: the open event's next place. Returns what to
    say, '' when there's more to place. */
export function measureClick(p: {x: number; y: number}): string {
  const cur = currentStep();
  if(!cur) return '';
  const pt = {x: Math.round(p.x), y: Math.round(p.y)};
  const e = cur.e;
  if(cur.step === 'pos') e.pos = pt; else e.end = pt;
  patchEvent(e.id, cur.step === 'pos' ? {pos: pt} : {end: pt});
  changed();
  return isClickStep(pendingStep(e)) ? '' : 'Placed';
}

/** A place dragged on the video (its pin, ext/video-place.ts): moved there. */
export function movePlace(id: string, which: 'pos' | 'end', p: {x: number; y: number}){
  const e = state.events.find(x => x.id === id);
  if(!e || !e[which]) return;
  const pt = {x: Math.round(p.x), y: Math.round(p.y)};
  e[which] = pt;
  patchEvent(e.id, {[which]: pt});
  changed();
}

/** Place it again: its places cleared, so the prompt asks afresh. */
export function replace(id: string){
  const e = state.events.find(x => x.id === id);
  if(!e || (!e.pos && !e.end)) return;
  delete e.pos;
  delete e.end;
  patchEvent(e.id, {pos: null, end: null});
  changed();
}

/* ---- Timing (pass 5) ----
   Each event of a `timed` type is played and what follows it timed on it
   (`dur`): U when it's over, N when none followed (its `timed.none`
   detail). Rugby's: a ruck may follow any tackle, U at the ball out; a
   ruck event (tagged, or an older build's) is timed on itself. */

export const timedList = () => state.events
  .filter(e => isTimed(e) && e.videoTime != null && !isSuggested(e))
  .sort((a, b) => a.half - b.half || a.videoTime! - b.videoTime!);
/** Its `timed.none` detail, when it says none followed. */
const noneSaid = (e: TagEvent) => { const n = def(e.type).timed?.none; return !!n && e.attrs?.[n.key] === n.value; };
export const timedDone = (e: TagEvent) => e.dur != null || noneSaid(e);

// Shift+U: what's timed started now, not at the event (a ruck formed later). Not stored: only `dur` is.
let timedStart: number | null = null;

/** Its clip: from a second before to 8 s after, time for what follows (a ruck). */
export const timedClip = (e: TagEvent) => e.videoTime == null ? null : {start: Math.max(0, e.videoTime - 1), end: e.videoTime + 8};

/** Timing: open one; `play`: its clip plays (and stops at its end). */
export function selectTimed(id: string | null, play = true){
  state.measureId = id;
  timedStart = null;
  const e = state.events.find(x => x.id === id);
  const c = e && timedClip(e);
  if(play && c) playClip(e!.id, c);
}

const openTimed = () => state.events.find(x => x.id === state.measureId && def(x.type).timed);

/** On to the next still to do. */
function nextTimed(e: TagEvent): boolean {
  const list = timedList();
  const next = list.slice(list.findIndex(x => x.id === e.id) + 1).find(x => !timedDone(x)) ?? null;
  if(next) selectTimed(next.id); else { state.measureId = null; timedStart = null; }
  changed();
  return !!next;
}

/** U: it's over (rugby: the ball is out). Shift+U: it started now (later
    than the event: the ruck formed), then U for its end. */
export function timeAfter(reset: boolean): string {
  const e = openTimed();
  if(!e) return word('timing.pick');
  const now = currentSeconds();
  if(reset){
    timedStart = now;
    return word('timing.formedSaid');
  }
  const dur = Math.max(0, Math.round((now - (timedStart ?? e.videoTime!)) * 10) / 10);
  e.dur = dur;
  patchEvent(e.id, {dur});
  const none = def(e.type).timed?.none;
  if(none && e.attrs?.[none.key]){ delete e.attrs[none.key]; saveEdit(e); }
  return word('timing.timedSaid', {secs: dur.toFixed(1)})+(nextTimed(e) ? '' : '. All done.');
}

/** N: none followed it (rugby: no ruck after the tackle). */
export function noneAfter(): string {
  const e = openTimed();
  if(!e) return word('timing.pick');
  // Where the type has the detail (a tackle; a ruck event doesn't).
  const none = def(e.type).timed?.none;
  if(none){
    e.attrs = {...e.attrs, [none.key]: none.value};
    saveEdit(e);
  }
  if(e.dur != null){ delete e.dur; patchEvent(e.id, {dur: null}); }
  return word('timing.noneSaid')+(nextTimed(e) ? '' : '. All done.');
}

