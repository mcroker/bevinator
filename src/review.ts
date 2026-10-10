/* ---------------------------------------------------------------
   REVIEW — Phase 2
   One event at a time, stepped through in match order, with the ones still
   needing an outcome marked. The open one is where to add what wasn't
   known at the time: the outcome (lineout won or lost) and the details
   (front, middle or back). Against a recording the list and the video keep
   pace: opening an event plays it from just before, and as the video plays
   the event at that moment opens. Anyone on a shared match can
   review any event; filtering by type lets people split the work.

   The list itself is drawn by ui/Review.tsx; this is what it does.
---------------------------------------------------------------- */

import { state } from './state';
import { changed } from './store';
import type { EventType, TagEvent } from './types';
import { CATALOGUE, def, liveAttrs, needsInfo, playOnFor } from './catalogue';
import { canSeek, currentTime, currentVideoSeconds, pauseVideo, playVideo, seekVideo } from './clock';
import { patchEvent } from './sync/sync';
import { acceptAll, acceptSuggestion, suggestFromTrack } from './infer';
import { playFilter } from './play-filter';
import { removeEvent, saveEdit } from './tagging';
import { flash } from './flash';
import { DIGITS, bind, runKey, type Binding } from './keys';

export const LEAD = 3; // seconds of lead-in played before an event
const TAIL = 2.5;      // and played on after it, before the pause
/** How long to play on after an event before pausing: the base, plus its
    type's `playOn` in the catalogue. */
export const tailFor = (e: {type: string}, base = TAIL) => base + playOnFor(e.type);

export function listed(e: TagEvent): boolean {
  if(state.reviewType && e.type !== state.reviewType) return false;
  return !state.reviewTodoOnly || needsInfo(e);
}

/* The half being looked at, in match order: video time where both have
   one, else the order they were tagged. */
export function ordered(): TagEvent[] {
  const idx = new Map(state.events.map((e, i) => [e.id, i]));
  return state.events
    .filter(e => state.currentHalf === 'all' || e.half === state.currentHalf)
    .sort((a, b) => a.half - b.half
      || (a.videoTime != null && b.videoTime != null ? a.videoTime - b.videoTime : idx.get(a.id)! - idx.get(b.id)!));
}

export const openEvent = (): TagEvent | null => state.events.find(e => e.id === state.reviewId) ?? null;

function replay(e: TagEvent){
  if(e.videoTime != null && canSeek()) seekVideo(e.videoTime - LEAD);
}

/* Open an event. From a tap or a step it plays the moment; from the
   video catching up with it, it doesn't, or the video would jump back. */
function open(e: TagEvent | null, play: boolean){
  if(e?.id !== state.reviewClip) state.reviewClip = null;
  state.reviewId = e?.id ?? null;
  if(e) state.reviewNowId = e.id;
  if(e && play){ replay(e); if(queueOn()) playVideo(); }
  changed();
}

/* The next (or previous) event in the list; with toReview, the next one
   still needing review, coming round from the start if need be. */
function neighbour(dir: 1 | -1, toReview = false): TagEvent | null {
  const list = ordered().filter(listed);
  const at = list.findIndex(e => e.id === state.reviewId);
  const want = (e: TagEvent) => !toReview || needsInfo(e);
  const rest = dir === 1 ? list.slice(at + 1) : list.slice(0, at < 0 ? list.length : at).reverse();
  return rest.find(want) ?? (toReview ? list.find(e => want(e) && e.id !== state.reviewId) ?? null : null);
}

/* ---- following the video ---- */

/* Pass 3 playing its queue (the video control's Queue): only events still
   wanting something; each plays from just before it and pauses just after,
   and answering it plays the next. */
const queueOn = () => playFilter('review') === 'queue';

/** Queue chosen: list only those to review, and play the first. */
export function startReviewQueue(){
  state.reviewTodoOnly = true;
  const first = openEvent() && needsInfo(openEvent()!) ? openEvent() : neighbour(1, true);
  open(first, true);
  if(first) playVideo();
}

/** The Veo tab, on each time update while Review is the pass: the hold
    just after the open event, with the queue on or its clip playing.
    Live time and game time are the playlist's (ext/play.ts). */
export function reviewPlayback(seconds: number, playing: boolean){
  const e = openEvent();
  const clip = !!e && state.reviewClip === e.id;
  if(!playing || !(queueOn() || clip) || e?.videoTime == null) return;
  if(seconds > e.videoTime + tailFor(e) &&seconds - e.videoTime < 30){
    pauseVideo();
    if(clip){ state.reviewClip = null; changed(); }
  }
}

/** Each window showing Review, as the video moves. The event it has
    reached (allowing for the lead-in we seek to) is noted; while it plays,
    and with Follow video on, it opens in the card. Paused, nothing moves,
    so an event can be edited in peace. */
export function followVideo(seconds: number, playing: boolean){
  let now: TagEvent | null = null;
  for(const e of ordered()) if(listed(e) && e.videoTime != null && e.videoTime <= seconds + LEAD + 0.2) now = e;
  const id = now?.id ?? null;
  if(id === state.reviewNowId) return;
  state.reviewNowId = id;
  if(playing && state.reviewFollow && now) state.reviewId = now.id;
  changed();
}

/* ---- edits ---- */

/* Details that only go with another outcome (why a lineout was lost) go
   when the outcome changes. */
function dropStaleAttrs(e: TagEvent){
  if(!e.attrs) return;
  const keep = new Set(liveAttrs(e).map(a => a.key));
  for(const k of Object.keys(e.attrs)) if(!keep.has(k)) delete e.attrs[k];
  if(!Object.keys(e.attrs).length) delete e.attrs;
}

/** An outcome for the open event. */
export function reviewOutcome(key: string){
  const e = openEvent();
  if(!e) return;
  e.outcome = key;
  dropStaleAttrs(e);
  // The card stays on this event: it may have details still to fill in.
  // Next › or Next to review moves on.
  saveEdit(e);
  changed();
}

export function reviewAttr(arg: string){
  const e = openEvent();
  const [k, v] = arg.split('=');
  if(!e || !k || !v) return;
  const attrs = {...e.attrs};
  if(attrs[k] === v) delete attrs[k]; else attrs[k] = v;
  if(Object.keys(attrs).length) e.attrs = attrs; else delete e.attrs;
  saveEdit(e);
  changed();
}

export function changeType(t: string){
  const e = openEvent();
  if(!e || !Object.hasOwn(CATALOGUE, t) || t === e.type) return;
  e.type = t as EventType;
  const d = def(e.type);
  if(e.outcome && !d.outcomes.some(o => o.key === e.outcome)) delete e.outcome;
  if(e.attrs){
    for(const [k, v] of Object.entries(e.attrs)){
      if(!d.attrs.some(a => a.key === k && a.options.some(o => o[0] === v))) delete e.attrs[k];
    }
  }
  dropStaleAttrs(e);
  saveEdit(e);
  changed();
}

/** A tap on an event in the list: open it and play it. */
export function reviewOpenEvent(id: string){
  open(state.events.find(x => x.id === id) ?? null, true);
}

export function reviewStep(dir: 1 | -1){
  const e = neighbour(dir);
  if(e) open(e, true);
}

/** On to the next still to review. With none left, the card stays on
    this one rather than going blank. */
function reviewNext(){
  const e = neighbour(1, true);
  if(e) open(e, true);
}

/** Accept and move to next: take the open event's suggestion, if it has
    one, then on to the next still to review. */
export function reviewAcceptNext(){
  const e = openEvent();
  if(e?.auto) acceptSuggestion(e);
  reviewNext();
  changed();
}
/** Whether Accept and move to next has anything to do. */
export const canAcceptNext = () => !!openEvent()?.auto || ordered().filter(listed).some(e => e.id !== state.reviewId && needsInfo(e));

export function reviewDelete(){
  const id = state.reviewId;
  if(!id) return;
  open(neighbour(1), false);
  removeEvent(id);
}

/** Advantage: the whistle (and so the tag) came after the offence. Move
    the event to the paused video's moment. */
export function reviewRetime(){
  const e = openEvent();
  const t = currentVideoSeconds();
  if(!e || t === undefined) return;
  e.videoTime = t;
  e.time = currentTime().slice(0, 8);
  patchEvent(e.id, {videoTime: e.videoTime, time: e.time});
  changed();
}

/** Take an event's suggestion (the open one, or a row's own). */
export function reviewAccept(id?: string){
  const e = id ? state.events.find(x => x.id === id) : openEvent();
  if(!e?.auto) return;
  acceptSuggestion(e);
  changed();
}

export function reviewSuggest(){
  const n = suggestFromTrack();
  flash('review', n ? n+' suggested' : 'Nothing new to suggest');
}

export function reviewAcceptAll(){
  const n = acceptAll();
  flash('review', n ? n+' accepted' : '');
}

/** The open event's clip: from just before it to just after, then
    paused, whatever the video control is playing. */
export function reviewPlayClip(){
  const e = openEvent();
  if(!e || e.videoTime == null || !canSeek()) return;
  state.reviewClip = e.id;
  replay(e);
  playVideo();
  changed();
}

/** From the event log's ✎: open that event, reviewed or not. */
export function openReview(id: string){
  open(state.events.find(e => e.id === id) ?? null, true);
}

/** The open event's nth outcome (from 1), for the number keys. */
const nthOutcome = (key: string) => { const e = openEvent(); return e ? def(e.type).outcomes[Number(key) - 1] : undefined; };

/** Review's keys, while it's on screen. */
export const REVIEW_KEYS: Binding[] = [
  // Space and ← → are the video's, as on every pass (PASS_KEYS.review).
  // The list's steps follow "Only to review".
  bind(['prevItem', 'up'], {label: 'Previous event (with Only to review: to review)', group: 'Review', run: () => reviewStep(-1)}),
  bind(['nextItem', 'down'], {label: 'Next event (with Only to review: to review)', group: 'Review', run: () => reviewStep(1)}),
  {keys: DIGITS.slice(1), show: '1–9', label: 'The open event\'s outcome, in its order', group: 'Review',
    when: e => !!nthOutcome(e.key), run: e => reviewOutcome(nthOutcome(e.key)!.key),
    rows: () => { const e = openEvent(); return e ? def(e.type).outcomes.slice(0, 9).map((o, i) => [String(i + 1), o.name]) : []; }},
  bind('accept', {label: 'Accept and move to next', group: 'Review', when: canAcceptNext, run: reviewAcceptNext}),
];

/** Returns true when taken. */
export const reviewKey = (key: string, shift = false) => runKey(REVIEW_KEYS, {key, shift, repeat: false, down: true, inField: false, onNudge: false});
