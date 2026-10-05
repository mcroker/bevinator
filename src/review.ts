/* ---------------------------------------------------------------
   REVIEW — Phase 2
   Every event in match order, as a scrolling timeline, with the ones still
   needing an outcome marked. Open one to add what wasn't known at the time:
   the outcome (lineout won or lost) and the details (front, middle or
   back). Against a recording the timeline and the video keep pace: opening
   an event plays it from just before, and as the video plays the event at
   that moment opens and scrolls into view. Anyone on a shared match can
   review any event; filtering by type lets people split the work.
---------------------------------------------------------------- */

import { $, $input, appRoot } from './dom';
import { state } from './state';
import type { EventType, TagEvent, TrackMark } from './types';
import {
  CATALOGUE, EVENT_TYPES, SECTION_NAMES, def, eventLabel, liveAttrs, needsInfo, needsReview, openQuestions, toneOf, type Section,
} from './catalogue';
import { canSeek, currentTime, currentVideoSeconds, fmtClock, pauseVideo, playVideo, seekVideo } from './clock';
import { patchEvent } from './sync/sync';
import { acceptAll, acceptSuggestion, suggestFromTrack } from './infer';
import { deadSpans, eventContext, eventSeconds, isExternal, markLabel, marksIn, zoneName } from './track';
import { render } from './render';
import { removeEvent, saveEdit } from './tagging';
import { escapeXml } from './maps/tools';

const LEAD = 3; // seconds of lead-in played before an event

function listed(e: TagEvent): boolean {
  if(state.reviewType && e.type !== state.reviewType) return false;
  return !state.reviewTodoOnly || needsInfo(e);
}

/* The half being looked at, in match order: video time where both have
   one, else the order they were tagged. */
function ordered(): TagEvent[] {
  const idx = new Map(state.events.map((e, i) => [e.id, i]));
  return state.events
    .filter(e => state.currentHalf === 'all' || e.half === state.currentHalf)
    .sort((a, b) => a.half - b.half
      || (a.videoTime != null && b.videoTime != null ? a.videoTime - b.videoTime : idx.get(a.id)! - idx.get(b.id)!));
}

const openEvent = (): TagEvent | null => state.events.find(e => e.id === state.reviewId) ?? null;
const reviewOpen = () => $('panel-review').classList.contains('active');

function replay(e: TagEvent){
  if(e.videoTime != null && canSeek()) seekVideo(e.videoTime - LEAD);
}

/* Open an event. From a tap or a step it plays the moment; from the
   video catching up with it, it doesn't, or the video would jump back. */
function open(e: TagEvent | null, play: boolean){
  state.reviewId = e?.id ?? null;
  nowId = e?.id ?? nowId;
  scrollWanted = true;
  if(e && play){ replay(e); if(state.reviewQueue) playVideo(); }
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

let nowId: string | null = null;      // the event the video is at
let scrollWanted = false;             // bring the open event into view on the next paint
let userScrollUntil = 0;              // scrolling by hand pauses the follow
let held = false;

/** The video's position, from the extension. The event it has reached
    (allowing for the lead-in we seek to) is marked ▶. While it plays, and
    with Follow video on, that event opens and is kept in the middle of the
    list. Paused, nothing moves, so an event can be edited in peace. */
let lastSeconds = -1;

/** Pass 3: play the queue. Only events still wanting something are
    listed; each plays from just before it and pauses just after, and
    answering it plays the next. */
export function setReviewQueue(on: boolean){
  state.reviewQueue = on;
  if(on){
    state.reviewTodoOnly = true;
    try{ $input('reviewTodoOnly').checked = true; }catch(e){}
    const first = openEvent() && needsInfo(openEvent()!) ? openEvent() : neighbour(1, true);
    open(first, true);
    if(first) playVideo();
  }
  paintReview();
}

export function followVideo(seconds: number, playing: boolean){
  if(!reviewOpen()) return;
  const prev = lastSeconds;
  lastSeconds = seconds;
  // The queue: hold just after the open event until it's answered.
  if(state.reviewQueue && playing){
    const e = openEvent();
    if(e?.videoTime != null && seconds > e.videoTime + 2.5 && seconds - e.videoTime < 30){ pauseVideo(); return; }
  }
  // Ball-in-play only: playing on into a dead-ball span jumps to the
  // restart. Seeking into the middle of one (an event at a stoppage)
  // doesn't, so it can still be watched.
  if(playing && state.reviewSkipDead && canSeek()){
    const span = deadSpans('all').find(d => d.end !== null && prev < d.start && seconds >= d.start && seconds < d.end && seconds - prev < 2);
    if(span){ seekVideo(span.end!); return; }
  }
  let now: TagEvent | null = null;
  for(const e of ordered()) if(listed(e) && e.videoTime != null && e.videoTime <= seconds + LEAD + 0.2) now = e;
  const id = now?.id ?? null;
  const follow = playing && state.reviewFollow;
  if(id === nowId){
    // Back in step once a scroll by hand has had its moment.
    if(follow && held && Date.now() >= userScrollUntil){ held = false; scrollWanted = true; scrollToOpen(); }
    return;
  }
  nowId = id;
  if(follow && now && now.id !== state.reviewId){
    state.reviewId = now.id;
    scrollWanted = true;
    paintReview();
  } else {
    markNow();
  }
}

function markNow(){
  $('reviewList').querySelectorAll<HTMLElement>('.rv-item').forEach(el => el.classList.toggle('now', el.dataset.id === nowId));
}

function scrollToOpen(){
  if(!scrollWanted || Date.now() < userScrollUntil) return;
  scrollWanted = false;
  const list = $('reviewList');
  const el = list.querySelector<HTMLElement>('.rv-item.open');
  if(!el) return;
  // Centred, within the list only: scrollIntoView would also scroll Veo's page.
  const top = el.offsetTop - (list.clientHeight - el.offsetHeight) / 2;
  // Instant: a repaint mid-animation would leave a smooth scroll short.
  list.scrollTop = Math.max(0, top);
}

/* ---- painting ---- */

/* A suggested answer (worked out from Track) shows dashed until taken. */
const chip = (action: string, arg: string, label: string, on: boolean, tone = '', sug = false) =>
  '<button class="rv-chip '+tone+(on ? ' active' : '')+(sug && !on ? ' suggested' : '')+'" data-action="'+action+'" data-arg="'+escapeXml(arg)+'"'+
  (sug && !on ? ' title="Suggested from Track"' : '')+'>'+escapeXml(label)+'</button>';

function outcomeRow(e: TagEvent, keys: boolean): string {
  return '<div class="rv-row"><div class="gh">Outcome</div><div class="rv-chips">'+
    def(e.type).outcomes.map((o, i) => chip('reviewOutcome', o.key, (keys && i < 9 ? (i+1)+' ' : '')+o.name, e.outcome === o.key, o.tone, e.auto?.outcome === o.key)).join('')+'</div></div>';
}

function attrRows(e: TagEvent, attrs: ReturnType<typeof liveAttrs>): string {
  return attrs.map(a => '<div class="rv-row"><div class="gh">'+escapeXml(a.name)+'</div><div class="rv-chips">'+
    a.options.map(([k, name]) => chip('reviewAttr', a.key+'='+k, name, e.attrs?.[a.key] === k, '', e.auto?.attrs?.[a.key] === k)).join('')+'</div></div>').join('');
}

const acceptBtn = (e: TagEvent) => e.auto ? '<button class="rv-accept" data-action="reviewAccept" title="Take the suggestion (Enter)">✓ Accept</button>' : '';

/* An event still wanting something shows just the buttons that answer it,
   without being opened: the outcome, or the question the outcome raised,
   with any suggestion from Track ready to accept. */
function askHtml(e: TagEvent): string {
  return '<div class="rv-ask">'+(needsReview(e) ? outcomeRow(e, false) : attrRows(e, openQuestions(e)))+acceptBtn(e)+'</div>';
}

function editorHtml(e: TagEvent): string {
  const d = def(e.type);
  let html = '<div class="rv-edit">'+acceptBtn(e);
  if(d.outcomes.length) html += outcomeRow(e, true);
  html += attrRows(e, liveAttrs(e));
  // For a mis-tap: another type from the same tab.
  // A follow-up flag can become anything.
  const same = d.section === 'other' ? EVENT_TYPES : EVENT_TYPES.filter(t => CATALOGUE[t].section === d.section);
  html += '<div class="rv-row rv-tools"><select id="reviewTypeChange" title="Change the type">'+
    same.map(t => '<option value="'+t+'"'+(t === e.type ? ' selected' : '')+'>'+escapeXml(CATALOGUE[t].name)+'</option>').join('')+'</select>'+
    (e.videoTime != null && canSeek() ? '<button data-action="reviewReplay">▶ Replay</button>'+
      '<button data-action="reviewRetime" title="Move this event to where the video is now: the offence itself, when advantage was played and the whistle came later">⟲ To video time</button>' : '')+
    '<button data-action="reviewNext">Next to review ›</button>'+
    '<button class="rv-del" data-action="reviewDelete">Delete</button></div>';
  return html+'</div>';
}

export function paintReview(){
  const all = ordered();
  const todo = all.filter(needsInfo).length;
  $('reviewCount').textContent = todo ? todo+' to review' : 'all reviewed';
  const list = $('reviewList');
  const rows = all.filter(listed);
  const e = openEvent();
  if(!rows.length){
    list.innerHTML = '<div class="empty">'+(state.events.length ? 'Nothing to show with these filters.' : 'Nothing tagged yet.')+'</div>';
    return;
  }
  const showHalf = state.currentHalf === 'all';
  const when = (half: number, time: string) => '<span class="rv-t">'+(showHalf ? 'H'+half+' ' : '')+escapeXml(time)+'</span>';
  const eventRow = (r: TagEvent) => {
    const ask = needsInfo(r);
    const ctx = eventContext(r);
    const cls = 'rv-item tone-'+toneOf(r)+(ask ? ' todo' : '')+(r.id === e?.id ? ' open' : '')+(r.id === nowId ? ' now' : '')+
      (ctx?.ball === 'dead' ? ' in-dead' : '');
    const where = ctx?.zone ? zoneName(ctx.zone)+(ctx.poss === 'opp' ? ' · theirs' : ctx.poss === 'us' ? ' · ours' : '') : '';
    return '<div class="'+cls+'" data-id="'+escapeXml(r.id)+'">'+
      '<div class="rv-line" data-action="reviewOpen" data-arg="'+escapeXml(r.id)+'">'+when(r.half, r.time)+
        '<span class="rv-l">'+escapeXml(eventLabel(r))+'</span>'+
        (where ? '<span class="rv-ctx">'+escapeXml(where)+'</span>' : '')+
        (ask ? '<span class="rv-badge">Review</span>' : '')+
      '</div>'+(r.id === e?.id ? editorHtml(r) : ask && state.reviewExpand ? askHtml(r) : '')+'</div>';
  };
  /* Pass 1's changes, between the events: where the ball went, and the
     dead-ball spans with how long they lasted. */
  const spans = new Map(deadSpans('all').map(d => [d.id, d]));
  const markRow = (m: TrackMark) => {
    const d = spans.get(m.id);
    const label = markLabel(m)+(d && d.end !== null ? ' · '+fmtClock(d.end - d.start) : '');
    return '<div class="rv-mark k-'+m.kind+(m.kind === 'ball' && m.value === 'dead' ? ' dead' : '')+'">'+when(m.half, m.time)+
      '<span class="rv-ml"'+(canSeek() ? ' data-action="seekMark" data-arg="'+escapeXml(m.id)+'"' : '')+'>'+escapeXml(label)+'</span>'+
      (isExternal(m) ? '' : '<button data-action="removeMark" data-arg="'+escapeXml(m.id)+'" title="Remove">✕</button>')+'</div>';
  };
  const marks = state.reviewTodoOnly || state.reviewType ? [] : marksIn(state.currentHalf);
  let html = '', mi = 0;
  for(const r of rows){
    const k = eventSeconds(r);
    while(mi < marks.length && (marks[mi].half < r.half || (marks[mi].half === r.half && k !== null && marks[mi].t <= k))) html += markRow(marks[mi++]);
    html += eventRow(r);
  }
  while(mi < marks.length) html += markRow(marks[mi++]);
  list.innerHTML = html;
  scrollToOpen();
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
  render();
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
  render();
}

function changeType(t: string){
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
  render();
}

/** A tap on an event: open it and play it. A tap on the open one closes it. */
export function reviewOpenEvent(id: string){
  const e = state.events.find(x => x.id === id) ?? null;
  if(e && e.id === state.reviewId){ state.reviewId = null; paintReview(); return; }
  open(e, true);
  paintReview();
}

export function reviewStep(dir: 1 | -1){
  const e = neighbour(dir);
  if(e){ open(e, true); paintReview(); }
}

export function reviewNext(){
  const e = neighbour(1, true);
  if(e){ open(e, true); paintReview(); }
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
  render();
}

/** Take an event's suggestion (the open one, or a row's own). */
export function reviewAccept(id?: string){
  const e = id ? state.events.find(x => x.id === id) : openEvent();
  if(!e?.auto) return;
  acceptSuggestion(e);
  if(state.reviewQueue && e.id === state.reviewId && !needsInfo(e)) open(neighbour(1, true), true);
  render();
}

export function reviewSuggest(){
  const n = suggestFromTrack();
  $('reviewSuggestMsg').textContent = n ? n+' suggested' : 'Nothing new to suggest';
  render();
}

export function reviewAcceptAll(){
  const n = acceptAll();
  $('reviewSuggestMsg').textContent = n ? n+' accepted' : '';
  render();
}

export function reviewReplay(){
  const e = openEvent();
  if(e) replay(e);
}

/** From the event log's ✎: open that event, reviewed or not. */
export function openReview(id: string){
  open(state.events.find(e => e.id === id) ?? null, true);
}

/** The review panel's filters, list and keys, wired once at mount. */
export function setupReview(){
  const sections = Object.keys(SECTION_NAMES) as Section[];
  $('reviewType').innerHTML = '<option value="">All types</option>'+sections.map(s => {
    const types = EVENT_TYPES.filter(t => CATALOGUE[t].section === s);
    return '<optgroup label="'+escapeXml(SECTION_NAMES[s])+'">'+
      types.map(t => '<option value="'+t+'">'+escapeXml(CATALOGUE[t].name)+'</option>').join('')+'</optgroup>';
  }).join('');
  $<HTMLSelectElement>('reviewType').addEventListener('change', ev => {
    const v = (ev.target as HTMLSelectElement).value;
    state.reviewType = Object.hasOwn(CATALOGUE, v) ? v as EventType : '';
    paintReview();
  });
  $input('reviewFollow').addEventListener('change', ev => {
    state.reviewFollow = (ev.target as HTMLInputElement).checked;
    held = false;
  });
  $input('reviewExpand').addEventListener('change', ev => {
    state.reviewExpand = (ev.target as HTMLInputElement).checked;
    paintReview();
  });
  $input('reviewSkipDead').addEventListener('change', ev => {
    state.reviewSkipDead = (ev.target as HTMLInputElement).checked;
  });
  $input('reviewTodoOnly').addEventListener('change', ev => {
    state.reviewTodoOnly = (ev.target as HTMLInputElement).checked;
    paintReview();
  });
  const list = $('reviewList');
  list.addEventListener('change', ev => {
    const el = ev.target as HTMLSelectElement;
    if(el.id === 'reviewTypeChange') changeType(el.value);
  });
  // Scrolling the list by hand holds off the follow for a moment.
  const hold = () => { userScrollUntil = Date.now() + 4000; held = true; };
  list.addEventListener('wheel', hold, {passive: true});
  list.addEventListener('touchmove', hold, {passive: true});
  // ← → to step, N for the next to review, 1–9 for the outcome, while the
  // review panel is open.
  appRoot().addEventListener('keydown', ev => {
    const k = ev as KeyboardEvent;
    if(!reviewOpen() || k.metaKey || k.ctrlKey || k.altKey) return;
    if((k.target as Element).closest?.('input, textarea, select')) return;
    if(k.key === 'ArrowRight' || k.key === 'ArrowDown') reviewStep(1);
    else if(k.key === 'ArrowLeft' || k.key === 'ArrowUp') reviewStep(-1);
    else if(k.key === 'n' || k.key === 'N') reviewNext();
    else if(k.key === 'Enter' && openEvent()?.auto) reviewAccept();
    else if(/^[1-9]$/.test(k.key)){
      const e = openEvent();
      const o = e ? def(e.type).outcomes[Number(k.key) - 1] : undefined;
      if(!o) return;
      reviewOutcome(o.key);
    } else return;
    k.preventDefault();
  });
}
