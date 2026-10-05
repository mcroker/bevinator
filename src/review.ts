/* ---------------------------------------------------------------
   REVIEW — Phase 2
   Every event in match order, as a scrolling timeline, with the ones still
   needing an outcome marked. Open one to add what wasn't known at the time:
   the outcome (lineout won or lost) and the details (front, middle or
   back). Against a recording the timeline and the video keep pace: opening
   an event plays it from just before, and as the video plays the event at
   that moment opens and scrolls into view. Anyone on a shared match can
   review any event; filtering by type lets people split the work.

   The list itself is drawn by ui/Review.tsx; this is what it does.
---------------------------------------------------------------- */

import { state } from './state';
import { changed } from './store';
import type { EventType, TagEvent } from './types';
import { CATALOGUE, def, liveAttrs, needsInfo, openQuestions } from './catalogue';
import { canSeek, currentTime, currentVideoSeconds, pauseVideo, playVideo, seekVideo } from './clock';
import { patchEvent } from './sync/sync';
import { acceptAll, acceptSuggestion, suggestFromTrack } from './infer';
import { deadSpans } from './track';
import { removeEvent, saveEdit } from './tagging';
import { flash } from './flash';

export const LEAD = 3; // seconds of lead-in played before an event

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

/* Bring the open event into view on the next paint (ui/Review.tsx). */
let scrollWanted = false;
export function takeScroll(): boolean { const w = scrollWanted; scrollWanted = false; return w; }
export const wantScroll = () => { scrollWanted = true; };

/* Open an event. From a tap or a step it plays the moment; from the
   video catching up with it, it doesn't, or the video would jump back. */
function open(e: TagEvent | null, play: boolean){
  state.reviewId = e?.id ?? null;
  if(e) state.reviewNowId = e.id;
  scrollWanted = true;
  if(e && play){ replay(e); if(state.reviewQueue) playVideo(); }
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

/** Pass 3: play the queue. Only events still wanting something are
    listed; each plays from just before it and pauses just after, and
    answering it plays the next. */
export function setReviewQueue(on: boolean){
  state.reviewQueue = on;
  if(on){
    state.reviewTodoOnly = true;
    const first = openEvent() && needsInfo(openEvent()!) ? openEvent() : neighbour(1, true);
    open(first, true);
    if(first) playVideo();
  }
  changed();
}

/** The Veo tab, on each time update while Review is the pass: the
    queue's hold just after the open event, and the jump over dead ball.
    Ball-in-play only: playing on into a dead-ball span jumps to the
    restart. Seeking into the middle of one (an event at a stoppage)
    doesn't, so it can still be watched. */
let lastSeconds = -1;
export function reviewPlayback(seconds: number, playing: boolean){
  const prev = lastSeconds;
  lastSeconds = seconds;
  if(!playing) return;
  if(state.reviewQueue){
    const e = openEvent();
    if(e?.videoTime != null && seconds > e.videoTime + 2.5 && seconds - e.videoTime < 30){ pauseVideo(); return; }
  }
  if(state.reviewSkipDead && canSeek()){
    const span = deadSpans('all').find(d => d.end !== null && prev < d.start && seconds >= d.start && seconds < d.end && seconds - prev < 2);
    if(span) seekVideo(span.end!);
  }
}

/* Scrolling the list by hand holds off the follow for a moment. */
let userScrollUntil = 0, held = false;
export function holdFollow(){ userScrollUntil = Date.now() + 4000; held = true; }
export const followHeld = () => Date.now() < userScrollUntil;

/** Each window showing Review, as the video moves. The event it has
    reached (allowing for the lead-in we seek to) is marked ▶. While it
    plays, and with Follow video on, that event opens and is kept in the
    middle of the list. Paused, nothing moves, so an event can be edited
    in peace. */
export function followVideo(seconds: number, playing: boolean){
  let now: TagEvent | null = null;
  for(const e of ordered()) if(listed(e) && e.videoTime != null && e.videoTime <= seconds + LEAD + 0.2) now = e;
  const id = now?.id ?? null;
  const follow = playing && state.reviewFollow;
  if(id === state.reviewNowId){
    // Back in step once a scroll by hand has had its moment.
    if(follow && held && !followHeld()){ held = false; scrollWanted = true; changed(); }
    return;
  }
  state.reviewNowId = id;
  if(follow && now && now.id !== state.reviewId){
    state.reviewId = now.id;
    scrollWanted = true;
  }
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

const byId = (id?: string) => id ? state.events.find(e => e.id === id) ?? null : openEvent();

/** An outcome, for the open event or (from the buttons on a closed row)
    the one given. */
export function reviewOutcome(key: string, id?: string){
  const e = byId(id);
  if(!e) return;
  e.outcome = key;
  dropStaleAttrs(e);
  saveEdit(e);
  // On the open event, move on to the next one needing review, unless the
  // outcome brought up a question of its own (why a lineout was lost). A
  // closed row is answered where it is, and the list stays put.
  if(e.id === state.reviewId && !openQuestions(e).length) open(neighbour(1, true) ?? e, true);
  changed();
}

export function reviewAttr(arg: string, id?: string){
  const e = byId(id);
  const [k, v] = arg.split('=');
  if(!e || !k || !v) return;
  const attrs = {...e.attrs};
  if(attrs[k] === v) delete attrs[k]; else attrs[k] = v;
  if(Object.keys(attrs).length) e.attrs = attrs; else delete e.attrs;
  saveEdit(e);
  // Playing the queue: once the open event has nothing left to ask, on to the next.
  if(state.reviewQueue && e.id === state.reviewId && !needsInfo(e)) open(neighbour(1, true), true);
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

/** A tap on an event: open it and play it. A tap on the open one closes it. */
export function reviewOpenEvent(id: string){
  const e = state.events.find(x => x.id === id) ?? null;
  if(e && e.id === state.reviewId){ state.reviewId = null; changed(); return; }
  open(e, true);
}

export function reviewStep(dir: 1 | -1){
  const e = neighbour(dir);
  if(e) open(e, true);
}

export function reviewNext(){
  const e = neighbour(1, true);
  if(e) open(e, true);
}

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
  if(state.reviewQueue && e.id === state.reviewId && !needsInfo(e)) open(neighbour(1, true), true);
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

export function reviewReplay(){
  const e = openEvent();
  if(e) replay(e);
}

/** From the event log's ✎: open that event, reviewed or not. */
export function openReview(id: string){
  open(state.events.find(e => e.id === id) ?? null, true);
}

/** Review's keys, while it's on screen: ← → / ↑ ↓ step, N the next to
    review, Enter accepts, 1–9 the outcome. Returns true when taken. */
export function reviewKey(key: string): boolean {
  if(key === 'ArrowRight' || key === 'ArrowDown') reviewStep(1);
  else if(key === 'ArrowLeft' || key === 'ArrowUp') reviewStep(-1);
  else if(key === 'n' || key === 'N') reviewNext();
  else if(key === 'Enter' && openEvent()?.auto) reviewAccept();
  else if(/^[1-9]$/.test(key)){
    const e = openEvent();
    const o = e ? def(e.type).outcomes[Number(key) - 1] : undefined;
    if(!o) return false;
    reviewOutcome(o.key);
  } else return false;
  return true;
}
