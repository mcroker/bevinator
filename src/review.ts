/* ---------------------------------------------------------------
   REVIEW — Details (pass 4) in the extension, Review on the web
   One event at a time, stepped through in match order, with the ones still
   needing an outcome marked. The open one is where to add what wasn't
   known at the time: the outcome (lineout won or lost), the details
   (front, middle or back) and, against a video, where it was (Locate,
   measure.ts). Against a recording the list and the video keep
   pace: opening an event plays it from just before, and as the video plays
   the event at that moment opens. Anyone on a shared match can
   review any event; filtering by type lets people split the work.

   The list itself is drawn by ui/Review.tsx; this is what it does.
---------------------------------------------------------------- */

import { state } from './state';
import { changed } from './store';
import type { EventType, TagEvent, TrackMark } from './types';
import { CATALOGUE, attrOpts, cleanValue, def, liveAttrs, needsReview, openQuestions, playOnFor, isRejected } from './catalogue';
import { canSeek, playVideo, seekVideo } from './clock';
import { offenceTime } from './track';
import { acceptAll, acceptSuggestion, suggestFromTrack, suggestionWhy } from './engines';
import { isClickStep, pendingStep, syncGoalPoints } from './measure';
import { shifted, type Span } from './clip';
import { chooseField, detailFields, stageTodo, type FieldRow, type FieldSpec } from './fields';
import { itemTime, listItems, plainClip, setTodoOnly, sourceById, type Item } from './listFilter';
import { removeEvent, saveEdit } from './tagging';
import { flash } from './flash';
import { DIGITS, bind, runKey, type Binding } from './keys';

export const LEAD = 3; // seconds of lead-in played before an event
const TAIL = 2.5;      // and played on after it, before the pause
/** How long to play on after an event before pausing: the base, plus its
    type's `playOn` in the catalogue. */
export const tailFor = (e: {type: string}, base = TAIL) => base + playOnFor(e.type);

/** Still wanting something on Details: an answer (needsInfo), or, against
    a video, a place on the pitch (Locate): the stage's needs (fields.ts). */
export const toDetail = (e: TagEvent) => stageTodo(e, 'details');

const isMark = (x: Item): x is TrackMark => 'kind' in x;
/** A row still to do on Details: an event wanting something. */
export const reviewTodo = (x: Item) => !isMark(x) && toDetail(x);
/** Details' one list, what its rows show and ‹ › step through: every
    event and mark through the tab's filter (listFilter.ts). */
export const reviewItems = () => listItems('review', state.currentHalf, reviewTodo);

/* The half being looked at, in match order: video time where both have
   one, else the order they were tagged. */
export function ordered(): TagEvent[] {
  const idx = new Map(state.events.map((e, i) => [e.id, i]));
  return state.events
    .filter(e => (state.currentHalf === 'all' || e.half === state.currentHalf) && !isRejected(e))
    .sort((a, b) => a.half - b.half
      || (a.videoTime != null && b.videoTime != null ? a.videoTime - b.videoTime : idx.get(a.id)! - idx.get(b.id)!));
}

export const openEvent = (): TagEvent | null => state.events.find(e => e.id === state.reviewId) ?? null;

/* Play a row's clip: from just before it to just after, then paused
   (the play follower) to wait for the answer, whatever the video control
   is playing. */
function playClip(e: Item){
  const c = reviewClipOf(e);
  if(!c || !canSeek()) return;
  state.clip = e.id;
  seekVideo(shifted(e.id, c).start);
  playVideo();
}

/* Open a row (an event, or a mark the filter shows). From a tap or a step
   it plays its clip; from the video catching up with it, it doesn't, or
   the video would jump back. */
function open(e: Item | null | undefined, play: boolean){
  state.clip = null;
  state.reviewId = e?.id ?? null;
  if(e) state.reviewNowId = e.id;
  if(e && play) playClip(e);
  changed();
}

/* The next (or previous) row in the list; with toReview, the next one
   still needing review, coming round from the start if need be. */
function neighbour(dir: 1 | -1, toReview = false): Item | null {
  const list = reviewItems();
  const at = list.findIndex(e => e.id === state.reviewId);
  const want = (e: Item) => !toReview || reviewTodo(e);
  const rest = dir === 1 ? list.slice(at + 1) : list.slice(0, at < 0 ? list.length : at).reverse();
  return rest.find(want) ?? (toReview ? list.find(e => want(e) && e.id !== state.reviewId) ?? null : null);
}

/* ---- following the video ---- */

/* Pass 3 playing its queue (the video control's Queue): only events still
   wanting something; each plays as its clip, and answering it plays the
   next. */

/** Queue chosen: list only those to review, and play the first. */
export function startReviewQueue(){
  setTodoOnly('review', true);
  const first = openEvent() && toDetail(openEvent()!) ? openEvent() : neighbour(1, true);
  open(first, true);
}

/** The clip playing, by its own event, so the card following the video
    on to the next can't run it on. The Veo tab's play follower (ext/
    play.ts) stands aside while it plays, ends it at its end (pausing,
    as Details' definition says) or on a seek out of it. */
export const reviewClipOf = (e: Item): Span | null => isMark(e) ? plainClip(e)
  : e.videoTime != null ? {start: Math.max(0, offenceTime(e)! - LEAD), end: e.videoTime + tailFor(e)} : null;

/** Each window showing Review, as the video moves. The event it has
    reached (allowing for the lead-in we seek to) is noted; while it plays,
    and with Follow video on, it opens in the card. Paused, nothing moves,
    so an event can be edited in peace. */
export function followVideo(seconds: number, playing: boolean){
  let now: Item | null = null;
  for(const e of reviewItems()) if((isMark(e) || e.videoTime != null) && itemTime(e) <= seconds + LEAD + 0.2) now = e;
  const id = now?.id ?? null;
  if(id === state.reviewNowId) return;
  state.reviewNowId = id;
  // A clip playing keeps its own event open, though it runs into the next.
  if(playing && state.listFollow && now && !state.clip && now.id !== state.reviewId){
    state.reviewId = now.id;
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

/** An outcome for the open event. */
export function reviewOutcome(key: string){
  const e = openEvent();
  if(!e) return;
  // As the card's chip: a kick's good results toggle (chooseField).
  // The card stays on this event: it may have details still to fill in.
  // Next › or Next to review moves on.
  chooseOn(e, 'out:'+key);
}

/* What the open event still wants, marked on its card: the outcome (or a
   goal kick's made or missed, Locate's last step), a question its outcome
   raised, a penalty's option. */
function detailsNeed(e: TagEvent){
  const open = new Set(openQuestions(e).map(a => a.key));
  if(pendingStep(e) === 'option') open.add('option');
  return (r: FieldRow) => r.field === 'outcome' ? needsReview(e) || pendingStep(e) === 'result' : open.has(r.field);
}

/** Details' fields of an event, as its card shows them and the pad offers
    them: its put-in and first details, the outcome, the rest, and where
    it was (clicked on the video while it's open). */
export const detailsSpec = (e: TagEvent): FieldSpec => ({type: e.type, e, fields: detailFields(e), choose: reviewChoose,
  need: detailsNeed(e), sugTitle: e.auto ? suggestionWhy(e) : undefined, where: {need: isClickStep(pendingStep(e))}});

/** A choice on the open event's card. */
export function reviewChoose(key: string){
  const e = openEvent();
  if(e) chooseOn(e, key);
}

/** A choice on any event's card, on any pass (fields.ts chooseField): a
    detail, or the outcome (details that only go with another outcome
    then go), saved, with a goal kick's points kept in step. */
export function chooseOn(e: TagEvent, key: string){
  const before = e.outcome;
  chooseField(e, key);
  if(e.outcome !== before) dropStaleAttrs(e);
  saveEdit(e);
  syncGoalPoints(e);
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

/** Change an event's type (a mis-tap), keeping what still fits it. */
export function changeType(t: string, e = openEvent()){
  if(!e || !Object.hasOwn(CATALOGUE, t) || t === e.type) return;
  e.type = t as EventType;
  const d = def(e.type);
  // What still fits the new type, of each value's keys.
  const outcome = cleanValue(e.outcome, d.outcomes);
  if(outcome) e.outcome = outcome; else delete e.outcome;
  if(e.attrs){
    for(const [k, v] of Object.entries(e.attrs)){
      const a = d.attrs.find(a => a.key === k), kept = a && cleanValue(v, attrOpts(a));
      if(kept) e.attrs[k] = kept; else delete e.attrs[k];
    }
  }
  dropStaleAttrs(e);
  saveEdit(e);
  changed();
}

/** A tap on an event in the list: open it and play it. */
export function reviewOpenEvent(id: string){
  open(sourceById(id), true);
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
  if(e?.auto){ acceptSuggestion(e); syncGoalPoints(e); }
  reviewNext();
  changed();
}
/** Whether there's another event still to review, for Accept to move on to. */
export const hasNextToReview = () => !!neighbour(1, true);
/** Whether Accept (and move to next) has anything to do. */
export const canAcceptNext = () => !!openEvent()?.auto || hasNextToReview();

export function reviewDelete(){
  const id = openEvent()?.id;
  if(!id) return;
  open(neighbour(1), false);
  removeEvent(id);
}

/** Take an event's suggestion (the open one, or a row's own). */
export function reviewAccept(id?: string){
  const e = id ? state.events.find(x => x.id === id) : openEvent();
  if(!e?.auto) return;
  acceptSuggestion(e);
  syncGoalPoints(e);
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

/** The open event's clip again (▶ Play clip). */
export function reviewPlayClip(){
  const e = state.reviewId ? sourceById(state.reviewId) : undefined;
  if(!e) return;
  playClip(e);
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
