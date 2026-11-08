/* ---------------------------------------------------------------
   UNDO
   Takes back this device's own last action: a tag, a Track mark (a click
   with whatever it implied, as one step), or a delete, including Delete
   all. On a shared match it never touches what someone else did. Kept for
   the session; after a reload, with nothing here, it falls back to
   removing the last tag, as it always has.
---------------------------------------------------------------- */

import { state } from './state';
import type { TagEvent, TrackMark } from './types';
import { deleteEvent, deleteMark, patchEvent, putEvent, putMark } from './sync/sync';

export type UndoEntry =
  | {t: 'event+'; id: string}
  | {t: 'event-'; e: TagEvent}
  | {t: 'mark+'; id: string}
  | {t: 'mark-'; m: TrackMark}
  // a mark moved in time: as it was, and the event that moved with it
  | {t: 'mark='; m: TrackMark; e?: {id: string; time: string; videoTime?: number}}
  // an event moved in time (Track's ⇆ on an advantage): as it was
  | {t: 'event='; e: {id: string; time: string; videoTime?: number; moved?: boolean}}
  // a suggestion rejected (engines/index.ts rejectSuggestion): reopened
  | {t: 'verdict'; id: string}
  | {t: 'group'; label: string; items: UndoEntry[]};

let group: UndoEntry[] | null = null;
let changed: () => void = () => {};
/** Told when a grouped step lands, so the undo bar can say what it is. */
export function onUndoChange(fn: () => void){ changed = fn; }
let replaying = false;

/** Note an action so Undo can take it back. */
export function noteUndo(entry: UndoEntry){
  if(replaying) return;
  if(group) group.push(entry);
  else state.undo.push(entry);
}

/** Several changes that undo as one step (a click that also starts the
    half, a Delete all). */
export function undoGroup<T>(label: string, fn: () => T): T {
  if(group || replaying) return fn();
  group = [];
  try{ return fn(); }
  finally{
    const items = group;
    group = null;
    if(items.length === 1) state.undo.push(items[0]);
    else if(items.length) state.undo.push({t: 'group', label, items});
    if(items.length) changed();
  }
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
export const copyEvent = (e: TagEvent) => copy(e);
export const copyMark = (m: TrackMark) => copy(m);

function apply(entry: UndoEntry){
  switch(entry.t){
    case 'event+':
      if(!state.events.some(e => e.id === entry.id)) return;
      state.events = state.events.filter(e => e.id !== entry.id);
      if(state.pendingKickId === entry.id) state.pendingKickId = null;
      deleteEvent(entry.id);
      return;
    case 'event-':
      if(state.events.some(e => e.id === entry.e.id)) return;
      state.events.push(entry.e);
      putEvent(entry.e);
      return;
    case 'mark+':
      if(!state.marks.some(m => m.id === entry.id)) return;
      state.marks = state.marks.filter(m => m.id !== entry.id);
      deleteMark(entry.id);
      return;
    case 'mark-':
      if(state.marks.some(m => m.id === entry.m.id)) return;
      state.marks.push(entry.m);
      putMark(entry.m);
      return;
    case 'mark=': {
      const m = state.marks.find(x => x.id === entry.m.id);
      if(!m) return;
      m.t = entry.m.t; m.time = entry.m.time;
      if(m.kind === 'zone'){ if(entry.m.poss) m.poss = entry.m.poss; else delete m.poss; }
      putMark(m);
      const e = entry.e && state.events.find(x => x.id === entry.e!.id);
      if(e && entry.e){
        e.time = entry.e.time; e.videoTime = entry.e.videoTime;
        patchEvent(e.id, {time: e.time, videoTime: e.videoTime ?? null});
      }
      return;
    }
    case 'event=': {
      const e = state.events.find(x => x.id === entry.e.id);
      if(!e) return;
      e.time = entry.e.time; e.videoTime = entry.e.videoTime;
      // A suggestion not moved by hand before follows its evidence again.
      if(e.auto?.moved && !entry.e.moved){
        const {moved: _, ...auto} = e.auto;
        e.auto = auto;
        patchEvent(e.id, {time: e.time, videoTime: e.videoTime ?? null, auto});
      } else patchEvent(e.id, {time: e.time, videoTime: e.videoTime ?? null});
      return;
    }
    case 'verdict': {
      const e = state.events.find(x => x.id === entry.id);
      if(!e?.verdict) return;
      delete e.verdict;
      patchEvent(e.id, {verdict: null});
      return;
    }
    case 'group':
      for(const it of entry.items.slice().reverse()) apply(it);
  }
}

/** Take back the last action. Returns true when there was one. */
export function undo(): boolean {
  const entry = state.undo.pop();
  if(!entry) return false;
  replaying = true;
  try{ apply(entry); } finally{ replaying = false; }
  return true;
}

export const canUndo = () => state.undo.length > 0;
export const lastUndo = () => state.undo[state.undo.length - 1];
