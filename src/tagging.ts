/* ---------------------------------------------------------------
   TAGGING
---------------------------------------------------------------- */

import { periodWords } from './periods';
import { state, type Tab } from './state';
import { changed } from './store';
import type { EventType, Half, PeriodNum, TagEvent, TagMode } from './types';
import { canSeek, currentSeconds, currentTime, currentVideoSeconds, videoHalf } from './clock';
import { CATALOGUE, attrOn, awardTypes, def, eventLabel, eventSide, isEventType, isOpenSuggestion, isSetPiece, isSuggested, roleKey, winnerOf, type PTagDef, type QuickDef } from './catalogue';
import { ballLiveAt, contextAt, markLabel } from './track';
import { copyEvent, lastUndo, noteUndo, onUndoChange, undo, type UndoEntry } from './undo';
import { refreshObservationsIfUntouched } from './observations';
import { newId } from './ids';
import { cleanDate, cleanTime } from './sanitize';
import { deleteEvent, deleteMapItems, deleteMark, isSharing, patchEvent, pushDismissed, pushObservations, pushDate, pushTime, pushSummary, pushTeams, pushVeoTimes, putEvent } from './sync/sync';

/** The team names, as typed. */
export function setTeams(team: string, opp: string){
  state.team = team.slice(0, 80);
  state.opp = opp.slice(0, 80);
  pushTeams();
  changed();
}

/** The match's kick-off, HH:MM ('' unknown). */
export function setTime(t: string){
  state.time = cleanTime(t);
  pushTime();
  changed();
}

/** The match's date, YYYY-MM-DD ('' unknown). */
export function setDate(d: string){
  state.date = cleanDate(d);
  pushDate();
  changed();
}

/** The half being tagged, or 'all' to look at the match (no tagging).
    `silent`: the caller repaints. */
export function setHalf(h: Half, silent?: boolean){
  state.currentHalf = h;
  if(silent) changed(); else changed();
}

function dismissResumeIfOpen(){
  if(state.resumeText){
    state.resumeText = null;
    state.storageArmed = true;
  }
}

/* Against a recording, the half comes from the video at the moment of the
   tag — not from the last half the display caught up with, which lags
   behind a long jump that is still buffering. */
function syncHalfToVideo(){
  const h = videoHalf();
  if(h && state.currentHalf !== 'all' && h !== state.currentHalf) setHalf(h, true);
}

/* A new tag: videoTime only when tagging against a recording, so live
   match files carry no empty field. No outcome means Phase 2 adds it.
   `at`: a moment other than now (the whistle a why was answered for). */
function addEvent(type: EventType, half: PeriodNum, outcome?: string, attrs?: Record<string, string>, at?: Moment): TagEvent {
  const e: TagEvent = {id: newId(), type, half, time: (at?.time ?? currentTime()).slice(0, 8)};
  if(outcome) e.outcome = outcome;
  if(attrs && Object.keys(attrs).length) e.attrs = {...attrs};
  const v = at ? (canSeek() ? at.t : undefined) : currentVideoSeconds();
  if(v !== undefined) e.videoTime = v;
  state.events.push(e);
  state.myEventIds.push(e.id);
  putEvent(e);
  noteUndo({t: 'event+', id: e.id});
  return e;
}

/** A moment in a half, as a Track mark has it (seconds, and as shown). */
export interface Moment { half: PeriodNum; t: number; time: string }

export function setTab(name: Tab){
  state.tab = name;
  if(name === 'stats') refreshObservationsIfUntouched();
  changed();
}

/** An event made by the app rather than a tap (a suggested turnover):
    given its own half and moment. */
export function createEvent(fields: Omit<TagEvent, 'id'>): TagEvent {
  const e: TagEvent = {id: newId(), ...fields};
  state.events.push(e);
  state.myEventIds.push(e.id);
  putEvent(e);
  noteUndo({t: 'event+', id: e.id});
  return e;
}

export function log(type: EventType, outcome?: string, attrs?: Record<string, string>, at?: Moment): TagEvent | null {
  // Against a recording the half is the video's, on any pass (Details
  // shows the whole match); live, the half being tagged.
  const half = at?.half ?? videoHalf() ?? (state.currentHalf === 'all' ? null : state.currentHalf);
  if(!half) return null;
  if(!at) syncHalfToVideo();
  dismissResumeIfOpen();
  const e = addEvent(type, half, outcome, attrs, at);
  // A kick-off puts the ball in play.
  if(def(type).startsPlay) ballLiveAt(e);
  changed();
  return e;
}

/** A tag from the catalogue's possession-aware button (`ptag`): its type
    (or `theirs`), outcome and side from whose ball it was at that moment.
    Every tag in the extension is made this way, whatever made it: a key
    on any pass, a button, the why box or Check (`at`, the whistle). With
    whose ball not known, whose it was is left as a question. */
export function tagPlay(type: EventType, b: PTagDef, at?: Moment): TagEvent | null {
  const half = at?.half ?? videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
  const p = contextAt((at?.t ?? currentSeconds()) - (at ? 0.01 : 0), half).poss;
  const t = p === 'opp' && isEventType(b.theirs) ? b.theirs : type;
  const outcome = b.outcomeOnBall && p ? b.outcomeOnBall[p] : b.outcome;
  const sideKey = b.side && roleKey(type, 'side');
  const side = sideKey && p ? {[sideKey]: b.side === 'withBall' ? p : (p === 'opp' ? 'us' : 'opp')} : undefined;
  const attrs = b.attrs || side ? {...b.attrs, ...side} : undefined;
  const e = log(t, outcome, attrs, at);
  // Not a detail the match's workflow leaves out.
  const ask = [b.ask, sideKey && !p ? sideKey : undefined].filter((k): k is string => !!k && !e?.attrs?.[k] && attrOn(t, k));
  if(e && ask.length){ e.needs = ask; patchEvent(e.id, {needs: e.needs}); }
  return e;
}

/* A tag button's data-arg: type, or type:outcome, then any details as
   key=value, e.g. "scrum:won:feed=opp". */
export function logArg(arg: string){
  const [type, outcome, ...kv] = arg.split(':');
  if(!isEventType(type)) return;
  const attrs: Record<string, string> = {};
  for(const p of kv){ const [k, v] = p.split('='); if(k && v) attrs[k] = v; }
  log(type, outcome || undefined, attrs);
}

const quickArg = (type: EventType, q: QuickDef) =>
  [type, q.outcome || '', ...Object.entries(q.attrs || {}).map(([k, v]) => k+'='+v)].join(':').replace(/:+$/, '');

/** One tag button: `arg` is what it logs (logArg), and what its count counts. */
export interface TagButton { arg: string; label: string; tone: string; only?: 'q' | 'd'; action?: string; todo?: boolean }

/* A card's buttons come from the catalogue. A type with outcomes gets its
   Quick buttons (outcome in one tap) and one Detailed button (the type
   alone, reviewed later); the mode shows whichever it wants. */
export function tagButtons(types: EventType[]): TagButton[] {
  return types.flatMap(type => {
    const d = CATALOGUE[type];
    // No outcome to leave for later: the same buttons in both modes.
    if(!d.outcomes.length) return d.quick
      ? d.quick.map(q => ({arg: quickArg(type, q), label: q.label, tone: q.tone}))
      : [{arg: type, label: d.btn || d.name, tone: d.tone}];
    return [
      ...(d.quick || []).map((q): TagButton => ({arg: q.action ? type : quickArg(type, q), label: q.label, tone: q.tone, only: 'q', action: q.action})),
      {arg: type, label: d.btn || d.name, tone: d.tone, only: 'd', todo: true},
    ];
  });
}

/* The extension tags types only (outcomes come in Review), so it fixes
   the mode at Detailed, whatever a file or autosave says. */
let fixedMode: TagMode | null = null;
export function fixTagMode(mode: TagMode){
  fixedMode = mode;
  setTagMode(mode);
}

export function setTagMode(mode: TagMode){
  state.tagMode = fixedMode ?? mode;
  changed();
}

/** A file or autosave's mode, unless the build fixes it. */
export function keepTagMode(){
  if(fixedMode) state.tagMode = fixedMode;
}

/* ---- Quick mode's outcome prompt ----
   A Quick button with `action: 'askOutcome'` (rugby's kick from hand) tags
   its type, then asks its good results (its `multi` outcomes); Dismiss is
   its other one (a kick's No Advantage). The open one is pendingKickId
   (a saved name: keep it). */

/** What the prompt's Dismiss sets: the type's outcome that isn't `multi`. */
const dismissOutcome = (type: EventType) => def(type).outcomes.find(o => !o.multi)?.key;
let pendingType: EventType | null = null;
/** The open prompt's type. */
export const promptType = (): EventType | null =>
  state.events.find(e => e.id === state.pendingKickId)?.type ?? (state.pendingKickId ? pendingType : null);

export function startPrompt(type: EventType){
  if(state.currentHalf==='all') return;
  syncHalfToVideo();
  dismissResumeIfOpen();
  // One left open when the next comes is dismissed.
  dismissPrompt(false);
  state.pendingKickId = addEvent(type, state.currentHalf).id;
  pendingType = type;
  changed();
}

function setPromptOutcome(id: string, outcome: string){
  const ev = state.events.find(e=>e.id===id);
  if(ev){ ev.outcome = outcome; saveEdit(ev); }
  // By id: a shared match's list can briefly lag the event just tagged.
  else patchEvent(id, {...(pendingType ? {type: pendingType} : {}), outcome, detail: null});
}

export function resolvePrompt(outcome: string){
  if(state.pendingKickId) setPromptOutcome(state.pendingKickId, outcome);
  state.pendingKickId = null;
  changed();
}

export function dismissPrompt(change = true){
  const t = promptType(), o = t && dismissOutcome(t);
  if(state.pendingKickId && o) setPromptOutcome(state.pendingKickId, o);
  state.pendingKickId = null;
  if(change) changed();
}

/** A Phase 2 edit, already made to the event in state. Type, outcome and
    details go together, so an event an older device tagged (lineoutWon)
    stops being read through its legacy type or kick detail. */
export function saveEdit(e: TagEvent){
  if(isSetPiece(e.type)) setPieceAward(e);
  // Made theirs: the opposition's events never have a player named.
  const drop = !!e.players?.length && eventSide(e) === 'opp';
  if(drop) delete e.players;
  // Its open questions too: an answer takes one off (fields.ts chooseField).
  patchEvent(e.id, {type: e.type, outcome: e.outcome ?? null, attrs: e.attrs ?? {}, needs: e.needs ?? null, detail: null, ...(drop ? {players: null} : {})});
}

/* A penalty or free kick at a set piece (a scrum, a lineout): its
   Awarded detail, to whoever won the ball (its outcome). Once the set
   piece is confirmed (not a suggestion) and its winner known, it makes
   its event, linked to it (`link`), so penalties and free kicks won and
   conceded and the penalty maps count it: conceded by the side that lost
   the ball, a penalty's reason the set piece (Scrum, Lineout), placed
   where it was. It follows the detail and the winner, and goes with
   either or the set piece. None is made where one was tagged already
   (within 20 s), so it isn't counted twice. */
const AWARD_NEAR = 20;
/** Whether the type's offence detail (`reason`) names the set piece (Offence: Scrum). */
const offersReason = (type: EventType, setPiece: EventType) =>
  !!def(type).attrs.find(a => a.key === 'reason')?.options.some(([k]) => k === setPiece);
function setPieceAward(s: TagEvent){
  const w = winnerOf(s.type, s.outcome);
  // Not completed has no winner, so no award counts with it.
  const side = w === 'us' ? 'opp' : w === 'opp' ? 'us' : undefined;
  for(const type of awardTypes(s.type)){
    const own = state.events.find(e => e.link === s.id && e.type === type);
    if(s.attrs?.award !== type || !side || isSuggested(s)){ if(own) removeEvent(own.id); continue; }
    if(own){
      if(own.attrs?.side !== side){ own.attrs = {...own.attrs, side}; patchEvent(own.id, {attrs: own.attrs}); }
      continue;
    }
    const t = s.videoTime;
    if(t != null && state.events.some(e => e.type === type && !e.link && e.half === s.half && Math.abs((e.videoTime ?? -1e9) - t) <= AWARD_NEAR)) continue;
    createEvent({type, half: s.half, time: s.time, videoTime: s.videoTime, link: s.id,
      attrs: {side, ...(offersReason(type, s.type) ? {reason: s.type} : {})}, ...(s.pos ? {pos: s.pos} : {})});
  }
}

/** A suggestion an engine made, rejected: kept, so it isn't made again
    (src/engines), and counted nowhere. Undoable. */
export function markRejected(e: TagEvent){
  noteUndo({t: 'verdict', id: e.id});
  e.verdict = 'rejected';
  patchEvent(e.id, {verdict: 'rejected'});
}

/** Remove an event. An open suggestion isn't removed but rejected (kept,
    so its engine never makes it again). */
export function removeEvent(id: string){
  if(state.pendingKickId === id) state.pendingKickId = null;
  const gone = state.events.find(e => e.id === id);
  if(gone && isOpenSuggestion(gone)){ markRejected(gone); changed(); return; }
  if(gone) noteUndo({t: 'event-', e: copyEvent(gone)});
  // One an engine made, accepted or rejected, deleted: not made again.
  if(gone && gone.id.startsWith('auto-') && !state.dismissed.includes(id)){ state.dismissed.push(id); pushDismissed(); }
  state.events = state.events.filter(e=>e.id!==id);
  deleteEvent(id);
  // A set piece's penalty or free kick goes with it.
  if(gone && isSetPiece(gone.type)) for(const e of state.events.filter(x => x.link === id && awardTypes(gone.type).includes(x.type))) removeEvent(e.id);
  changed();
}

/** Setup's Reset: everything tagged, tracked, answered or drawn on this
    match goes, for everyone on it, so all that's left is Veo's markers and
    the suggestions the rules make from them again (dismissed and accepted
    cleared, Veo's times back). The setup stays: names, calibration and
    attack, squad, match card, workflow. Not undoable: it clears undo. */
export function resetMatch(){
  for(const e of state.events) deleteEvent(e.id);
  for(const m of state.marks) deleteMark(m.id);
  for(const m of state.maps){ deleteMapItems(m.items.map(it => it.id)); m.items = []; }
  state.events = [];
  state.marks = [];
  state.dismissed = [];
  state.accepted = [];
  pushDismissed();
  state.veoTimes = {};
  pushVeoTimes();
  state.summary = '';
  pushSummary();
  state.observationsTouched = false;
  refreshObservationsIfUntouched();
  pushObservations();
  state.undo = [];
  state.myEventIds = [];
  state.myMarkIds = [];
  state.myMapItemIds = [];
  state.pendingKickId = state.measureId = state.confirmId = state.checkId = state.placeId = state.reviewId = state.clip = null;
  state.clipMore = null;
  state.nudge = null;
  changed();
}

/* On a shared match, undo takes back your own last tag, never one that
   someone else has just made. */
function lastUndoable(): TagEvent | undefined {
  if(!isSharing()) return state.events[state.events.length-1];
  const mine = new Set(state.myEventIds);
  for(let i = state.events.length-1; i >= 0; i--) if(mine.has(state.events[i].id)) return state.events[i];
  return undefined;
}

export function undoLast(){
  if(undo()){ changed(); return; }
  // Nothing from this session (after a reload): the last tag, as before.
  const last = lastUndoable();
  if(last) removeEvent(last.id);
}

onUndoChange(() => changed());

function undoLabel(entry: UndoEntry): string {
  switch(entry.t){
    case 'event+': { const e = state.events.find(x => x.id === entry.id); return e ? periodWords(e.half).short+' '+e.time+' — '+eventLabel(e) : 'a tag'; }
    case 'event-': return 'removing '+eventLabel(entry.e);
    case 'mark+': { const m = state.marks.find(x => x.id === entry.id); return m ? markLabel(m) : 'a tracked change'; }
    case 'mark-': return 'removing '+markLabel(entry.m);
    case 'mark=': return 'moving '+markLabel(entry.m);
    case 'event=': { const e = state.events.find(x => x.id === entry.e.id); return 'moving '+(e ? eventLabel(e) : 'a tag'); }
    case 'verdict': { const e = state.events.find(x => x.id === entry.id); return 'rejecting '+(e ? eventLabel(e) : 'a suggestion'); }
    case 'group': return entry.label;
  }
}

/** The undo bar: what Undo would take back, if anything. */
export function undoState(): {label: string; can: boolean} {
  const entry = lastUndo();
  if(entry) return {label: 'Undo: '+undoLabel(entry), can: true};
  const last = lastUndoable();
  if(!last) return {label: isSharing() ? 'Nothing tagged on this device yet' : 'Nothing tagged yet', can: false};
  return {label: (isSharing() ? 'Your last tag: H' : 'Last tagged: H')+last.half+' '+last.time+' — '+eventLabel(last), can: true};
}
