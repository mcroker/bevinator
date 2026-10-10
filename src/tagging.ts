/* ---------------------------------------------------------------
   TAGGING
---------------------------------------------------------------- */

import { state, type Tab } from './state';
import { changed } from './store';
import type { EventType, Half, KickOutcomeKey, TagEvent, TagMode, Workflow } from './types';
import { currentTime, currentVideoSeconds, videoHalf } from './clock';
import { CATALOGUE, eventLabel, isEventType, type QuickDef } from './catalogue';
import { ballLiveAt, markLabel } from './track';
import { copyEvent, lastUndo, noteUndo, onUndoChange, undo, type UndoEntry } from './undo';
import { refreshObservationsIfUntouched } from './observations';
import { newId } from './ids';
import { deleteEvent, isSharing, patchEvent, pushDismissed, pushSettings, pushTeams, putEvent, putMark } from './sync/sync';

/** The team names, as typed. */
export function setTeams(team: string, opp: string){
  state.team = team.slice(0, 80);
  state.opp = opp.slice(0, 80);
  pushTeams();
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
   match files carry no empty field. No outcome means Phase 2 adds it. */
function addEvent(type: EventType, outcome?: string, attrs?: Record<string, string>): TagEvent {
  const e: TagEvent = {id: newId(), type, half: state.currentHalf as 1 | 2, time: currentTime().slice(0, 8)};
  if(outcome) e.outcome = outcome;
  if(attrs && Object.keys(attrs).length) e.attrs = {...attrs};
  const v = currentVideoSeconds();
  if(v !== undefined) e.videoTime = v;
  state.events.push(e);
  state.myEventIds.push(e.id);
  putEvent(e);
  noteUndo({t: 'event+', id: e.id});
  return e;
}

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

export function log(type: EventType, outcome?: string, attrs?: Record<string, string>): TagEvent | null {
  if(state.currentHalf==='all') return null;
  syncHalfToVideo();
  dismissResumeIfOpen();
  const e = addEvent(type, outcome, attrs);
  // The kick-off puts the ball in play.
  if(type === 'kickOff') ballLiveAt(e);
  changed();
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

/** Full: every pass (Track → Tag → Review → Measure → Players). Simplified
    (stored as 'reduced'): just Tag → Review. */
export function setWorkflow(w: Workflow){
  state.workflow = w;
  pushSettings();
  changed();
}

export function startKick(){
  if(state.currentHalf==='all') return;
  syncHalfToVideo();
  dismissResumeIfOpen();
  // A kick left open when the next one comes is a kick with no advantage.
  if(state.pendingKickId) setKickOutcome(state.pendingKickId, 'none');
  state.pendingKickId = addEvent('kick').id;
  changed();
}

function setKickOutcome(id: string, outcome: string){
  const ev = state.events.find(e=>e.id===id);
  if(ev){ ev.outcome = outcome; saveEdit(ev); }
  // By id: a shared match's list can briefly lag the kick just tagged.
  else patchEvent(id, {type: 'kick', outcome, detail: null});
}

export function resolveKick(outcome: KickOutcomeKey){
  if(state.pendingKickId) setKickOutcome(state.pendingKickId, outcome);
  state.pendingKickId = null;
  changed();
}

export function dismissKick(){
  if(state.pendingKickId) setKickOutcome(state.pendingKickId, 'none');
  state.pendingKickId = null;
  changed();
}

/** A Phase 2 edit, already made to the event in state. Type, outcome and
    details go together, so an event an older device tagged (lineoutWon)
    stops being read through its legacy type or kick detail. */
export function saveEdit(e: TagEvent){
  patchEvent(e.id, {type: e.type, outcome: e.outcome ?? null, attrs: e.attrs ?? {}, detail: null});
}

export function removeEvent(id: string){
  if(state.pendingKickId === id) state.pendingKickId = null;
  const gone = state.events.find(e => e.id === id);
  if(gone) noteUndo({t: 'event-', e: copyEvent(gone)});
  // A suggested turnover dismissed: don't suggest it again.
  const from = gone?.auto?.from;
  const mark = from ? state.marks.find(m => m.id === from) : undefined;
  if(mark){ mark.tv = 'no'; putMark(mark); }
  // One the app made (infer.ts), suggested or accepted: not made again.
  if(gone && gone.id.startsWith('auto-') && !state.dismissed.includes(id)){ state.dismissed.push(id); pushDismissed(); }
  state.events = state.events.filter(e=>e.id!==id);
  deleteEvent(id);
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
    case 'event+': { const e = state.events.find(x => x.id === entry.id); return e ? 'H'+e.half+' '+e.time+' — '+eventLabel(e) : 'a tag'; }
    case 'event-': return 'removing '+eventLabel(entry.e);
    case 'mark+': { const m = state.marks.find(x => x.id === entry.id); return m ? markLabel(m) : 'a tracked change'; }
    case 'mark-': return 'removing '+markLabel(entry.m);
    case 'mark=': return 'moving '+markLabel(entry.m);
    case 'event=': { const e = state.events.find(x => x.id === entry.e.id); return 'moving '+(e ? eventLabel(e) : 'a tag'); }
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
