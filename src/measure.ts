/* ---------------------------------------------------------------
   LOCATE (pass 4) and RUCK TIMING (pass 5) — extension
   A guided queue of the moments whose place on the pitch matters: our
   penalties (where, and what we chose), kicks from hand (from and to),
   attempts at goal (from where, made or missed) and restart kicks (where
   they landed). Each plays from just before; the prompt on the video
   says what to click or choose next.
---------------------------------------------------------------- */

import { changed } from './store';
import { state } from './state';
import type { EventType, TagEvent } from './types';
import { attrOf, eventLabel, isSuggested } from './catalogue';
import { currentSeconds, playVideo, seekVideo } from './clock';
import { createEvent, log, removeEvent, saveEdit } from './tagging';
import { patchEvent } from './sync/sync';
import { contextAt, eventSeconds, isExternal, marksIn } from './track';

export type Step = 'pos' | 'end' | 'option' | 'result';

/** What each kind of moment asks for, in order. */
export function stepsFor(e: TagEvent): Step[] {
  if(e.type === 'penalty' && attrOf(e, 'side') === 'opp' && !e.needs?.includes('side')) return ['pos', 'option'];
  if(e.type === 'kick' && attrOf(e, 'by') !== 'opp') return ['pos', 'end'];
  if(e.type === 'goalKick') return ['pos', 'result'];
  if(e.type === 'kickOff' || e.type === 'dropOut') return ['end'];
  return [];
}

const done = (e: TagEvent, s: Step) =>
  s === 'pos' ? !!e.pos : s === 'end' ? !!e.end : s === 'option' ? !!e.attrs?.option : !!e.outcome;

export const pendingStep = (e: TagEvent): Step | null => stepsFor(e).find(s => !done(e, s)) ?? null;

/** Every moment to place, in match order (against the video only). */
export function locateList(): TagEvent[] {
  ensureGoalKicks();
  return state.events
    .filter(e => e.videoTime != null && stepsFor(e).length)
    .sort((a, b) => a.half - b.half || a.videoTime! - b.videoTime!);
}

export const toLocate = () => locateList().filter(e => pendingStep(e));

/* ---- goal kicks ---- */

/** A conversion attempt for each of our tries, and a penalty attempt for
    each of our penalties taken as a shot, made once. Timed at Veo's
    conversion marker when there is one, else a little after. */
function ensureGoalKicks(){
  const linked = new Set(state.events.filter(e => e.type === 'goalKick' && e.link).map(e => e.link));
  for(const e of state.events.slice()){
    const kind = e.type === 'ourTry' ? 'conversion'
      : e.type === 'penalty' && attrOf(e, 'side') === 'opp' && ['shot', 'shotMissed'].includes(e.attrs?.option ?? e.auto?.attrs?.option ?? '') ? 'penalty' : '';
    const t = eventSeconds(e);
    if(!kind || linked.has(e.id) || t === null || isSuggested(e)) continue;
    const veo = marksIn(e.half).find(m => isExternal(m) && m.label === 'Conversion' && m.t > t && m.t - t < 240);
    const at = veo?.t ?? t + (kind === 'conversion' ? 60 : 30);
    // A shot known to have missed comes already answered.
    const missed = (e.attrs?.option ?? e.auto?.attrs?.option) === 'shotMissed';
    createEvent({type: 'goalKick', half: e.half, time: veo?.time ?? e.time, videoTime: missed ? t + 2 : at, attrs: {kind}, link: e.id, ...(missed ? {outcome: 'missed'} : {})});
  }
}

/* A goal kick made scores: our conversion or penalty goal, unless one is
   tagged there already. Missed takes back the one it made. */
function syncGoalPoints(g: TagEvent){
  const scoring: EventType = g.attrs?.kind === 'penalty' ? 'ourPen' : 'ourConv';
  const own = state.events.find(e => e.link === g.id && e.type === scoring);
  if(g.outcome === 'made'){
    const t = eventSeconds(g) ?? 0;
    const tagged = state.events.some(e => e.type === scoring && e.half === g.half && Math.abs((eventSeconds(e) ?? -1e9) - t) <= 90);
    if(!tagged) createEvent({type: scoring, half: g.half, time: g.time, videoTime: g.videoTime, link: g.id});
  } else if(own) removeEvent(own.id);
}

/* ---- the queue ---- */

let first: {x: number; y: number} | null = null;

/** Open a moment to place: it plays from just before. */
export function selectMeasure(id: string | null){
  state.measureId = id;
  first = null;
  const e = state.events.find(x => x.id === id);
  if(e?.videoTime != null){ seekVideo(e.videoTime - 2); playVideo(); }
}

/** The next moment still to place, after the open one (round to the start). */
export function nextToMeasure(): TagEvent | null {
  const list = locateList();
  const at = list.findIndex(e => e.id === state.measureId);
  return list.slice(at + 1).find(e => pendingStep(e)) ?? list.find(e => e.id !== state.measureId && pendingStep(e)) ?? null;
}

function finish(e: TagEvent): string {
  const label = eventLabel(e);
  const next = nextToMeasure();
  if(next) selectMeasure(next.id); else state.measureId = null;
  changed();
  return label+(next ? '' : '. All placed.');
}

const openOne = () => state.events.find(x => x.id === state.measureId) ?? null;

/** What the open moment wants now, for the prompt on the video. */
export function currentStep(): {e: TagEvent; step: Step} | null {
  const e = openOne();
  const step = e ? pendingStep(e) : null;
  return e && step ? {e, step} : null;
}

/** A click on the video: the open moment's next place. */
export function measureClick(p: {x: number; y: number}): string {
  const cur = currentStep();
  if(!cur || (cur.step !== 'pos' && cur.step !== 'end')) return cur ? 'Choose on the video first.' : 'Pick one from the list.';
  const pt = {x: Math.round(p.x), y: Math.round(p.y)};
  const e = cur.e;
  if(cur.step === 'pos') e.pos = pt; else e.end = pt;
  patchEvent(e.id, cur.step === 'pos' ? {pos: pt} : {end: pt});
  return pendingStep(e) ? (changed(), '') : finish(e);
}

/** A choice on the video: a penalty's option, or a goal kick made / missed. */
export function measureChoose(value: string): string {
  const cur = currentStep();
  if(!cur) return '';
  const e = cur.e;
  if(cur.step === 'option'){
    e.attrs = {...e.attrs, option: value};
    if(e.auto?.attrs?.option){ delete e.auto.attrs.option; if(!Object.keys(e.auto.attrs).length) delete e.auto; }
    saveEdit(e);
    patchEvent(e.id, {auto: e.auto ?? null});
  } else if(cur.step === 'result'){
    e.outcome = value;
    saveEdit(e);
    syncGoalPoints(e);
  }
  return pendingStep(e) ? (changed(), '') : finish(e);
}

/** Esc: leave this one and go on. */
export function skipMeasure(): string {
  first = null;
  const next = nextToMeasure();
  if(next) selectMeasure(next.id); else state.measureId = null;
  changed();
  return '';
}

export const measuring = () => first !== null;
export function cancelMeasure(){ first = null; }

/* ---- rucks (pass 5) ----
   A ruck may follow any tackle, so pass 5 plays each tackle made and times
   the ruck on it: R when the ball comes out, N when there was no ruck.
   Older builds tagged ruck events; those are timed the same way. */

export const ruckList = () => state.events
  .filter(e => (e.type === 'ruck' || (e.type === 'tackle' && e.outcome !== 'missed')) && e.videoTime != null && !isSuggested(e))
  .sort((a, b) => a.half - b.half || a.videoTime! - b.videoTime!);
export const ruckDone = (e: TagEvent) => e.dur != null || e.attrs?.ruck === 'none';

// Shift+R: the ruck formed now, not at the tackle. Not stored: only `dur` is.
let ruckStart: number | null = null;

/** Pass 5: open a tackle: it plays from a second before. */
export function selectRuck(id: string | null){
  state.measureId = id;
  ruckStart = null;
  const e = state.events.find(x => x.id === id);
  if(e?.videoTime != null){ seekVideo(e.videoTime - 1); playVideo(); }
}

const openRuck = () => state.events.find(x => x.id === state.measureId && (x.type === 'ruck' || x.type === 'tackle'));

/** On to the next tackle still to do. */
function nextRuck(e: TagEvent): boolean {
  const list = ruckList();
  const next = list.slice(list.findIndex(x => x.id === e.id) + 1).find(x => !ruckDone(x)) ?? null;
  if(next) selectRuck(next.id); else { state.measureId = null; ruckStart = null; }
  changed();
  return !!next;
}

/** R: the ball is out. Shift+R: the ruck formed now (later than the
    tackle), then R for the ball out. */
export function timeRuck(reset: boolean): string {
  const e = openRuck();
  if(!e) return 'Pick a tackle from the list.';
  const now = currentSeconds();
  if(reset){
    ruckStart = now;
    return 'Ruck formed. R when the ball is out.';
  }
  const dur = Math.max(0, Math.round((now - (ruckStart ?? e.videoTime!)) * 10) / 10);
  e.dur = dur;
  patchEvent(e.id, {dur});
  if(e.attrs?.ruck){ delete e.attrs.ruck; saveEdit(e); }
  return 'Ruck: '+dur.toFixed(1)+' s'+(nextRuck(e) ? '' : '. All done.');
}

/** N: no ruck after this tackle. */
export function noRuck(): string {
  const e = openRuck();
  if(!e) return 'Pick a tackle from the list.';
  if(e.type === 'tackle'){
    e.attrs = {...e.attrs, ruck: 'none'};
    saveEdit(e);
  }
  if(e.dur != null){ delete e.dur; patchEvent(e.id, {dur: null}); }
  return 'No ruck'+(nextRuck(e) ? '' : '. All done.');
}

/* Ruck timing: one key at the ruck, again at the ball out. Whose ruck it
   is comes from Pass 1 when tracked, else ours. */
export function ruckToggle(): string {
  const open = state.events.find(e => e.id === state.openRuckId);
  if(open){
    const dur = Math.max(0, Math.round((currentSeconds() - eventSeconds(open)!) * 10) / 10);
    open.dur = dur;
    patchEvent(open.id, {dur});
    state.openRuckId = null;
    changed();
    return 'Ruck: '+dur.toFixed(1)+' s';
  }
  const half = state.currentHalf === 'all' ? 1 : state.currentHalf;
  const side = contextAt(currentSeconds(), half).poss === 'opp' ? 'opp' : 'us';
  const e = log('ruck', undefined, {side});
  if(!e) return '';
  state.openRuckId = e.id;
  return 'Ruck started ('+(side === 'us' ? 'our' : 'their')+' ball). R again when the ball is out.';
}
