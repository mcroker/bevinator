/* A change to the match, as sent to the other windows of this session
   (and, from the main window, to Firestore on a shared match). Each is one
   document-sized change, like the shared match's writes, so two windows
   tagging at once never overwrite each other. A window applies what it
   receives through the sanitiser, as it would a file. */

import { isPageSport } from '../sports';
import { state } from '../state';
import type { CameraSetup, Capture, MapItem, MatchCard, Observations, Player, Snapshot, TagEvent, TrackMark, Workflow } from '../types';
import {
  cleanCamera, cleanCard, cleanEvent, cleanGenInDeck, cleanIds, cleanItem, cleanLines, cleanMap, cleanMark, cleanName, cleanSquad, cleanSummary, cleanVeoTimes, cleanWorkflow, cleanCapture, cleanDate, cleanTime,
} from '../sanitize';
import { applySharedClock, type SharedClock } from '../clock';
import { validId } from '../ids';

/** Fields of the match itself (the match document, on a shared match).
    genInDeck stays on this device. */
export interface MatchFields {
  team?: string; opp?: string;
  squad?: Player[];
  dismissed?: string[]; accepted?: string[];
  veoTimes?: Record<string, number>;
  observations?: Observations; observationsTouched?: boolean;
  clock?: SharedClock;
  workflow?: Workflow;
  custom?: Capture | null;
  genInDeck?: Record<string, boolean>;
  camera?: CameraSetup;
  card?: MatchCard | null;
  summary?: string;
  date?: string;
  time?: string;
  /** Setup's Set sport: every window reloads into it (isPageSport). */
  sport?: string;
  /** This person's progress moved (state.progress): the host writes it as their entry on the match doc. */
  progress?: true;
}

export type Op =
  | {k: 'event'; e: TagEvent}
  // a null field removes it
  | {k: 'eventPatch'; id: string; f: Record<string, unknown>}
  | {k: 'eventDel'; id: string}
  | {k: 'mark'; m: TrackMark}
  | {k: 'markDel'; id: string}
  | {k: 'map'; id: string; name: string; inDeck: boolean; isNew?: boolean}
  | {k: 'mapDel'; id: string; items: string[]}
  | {k: 'item'; mapId: string; it: MapItem}
  | {k: 'itemsDel'; ids: string[]}
  | {k: 'match'; f: MatchFields}
  // a match file opened: the whole match, replaced
  | {k: 'replace'; snap: Partial<Snapshot>};

const upsert = <T extends {id: string}>(list: T[], x: T): T[] => {
  const i = list.findIndex(y => y.id === x.id);
  if(i < 0) return [...list, x];
  const out = list.slice();
  out[i] = x;
  return out;
};

/** Apply a change made in another window. Returns false for one that
    doesn't fit (a malformed op is dropped). `replace` is left to the
    caller, which knows how to load a whole match. */
export function applyOp(op: Op): boolean {
  switch(op.k){
    case 'event': {
      const e = cleanEvent(op.e);
      if(!e) return false;
      state.events = upsert(state.events, e);
      return true;
    }
    case 'eventPatch': {
      const id = validId(op.id);
      const old = id && state.events.find(e => e.id === id);
      if(!old || !op.f || typeof op.f !== 'object') return false;
      const merged: Record<string, unknown> = {...old};
      for(const [k, v] of Object.entries(op.f)){ if(v === null) delete merged[k]; else merged[k] = v; }
      const e = cleanEvent(merged, old.id);
      if(!e) return false;
      state.events = upsert(state.events, e);
      return true;
    }
    case 'eventDel':
      state.events = state.events.filter(e => e.id !== op.id);
      if(state.pendingKickId === op.id) state.pendingKickId = null;
      return true;
    case 'mark': {
      const m = cleanMark(op.m);
      if(!m) return false;
      state.marks = upsert(state.marks, m);
      return true;
    }
    case 'markDel':
      state.marks = state.marks.filter(m => m.id !== op.id);
      return true;
    case 'map': {
      const have = state.maps.find(m => m.id === op.id);
      if(have){ have.name = cleanName(op.name) || have.name; have.inDeck = op.inDeck !== false; return true; }
      const m = cleanMap({id: op.id, name: op.name, inDeck: op.inDeck, items: []});
      if(!m) return false;
      state.maps = [...state.maps, m];
      return true;
    }
    case 'mapDel':
      state.maps = state.maps.filter(m => m.id !== op.id);
      if(!state.maps.some(m => m.id === state.activeMapId)) state.activeMapId = state.maps[0]?.id ?? null;
      return true;
    case 'item': {
      const it = cleanItem(op.it);
      const map = state.maps.find(m => m.id === op.mapId);
      if(!it || !map) return false;
      map.items = upsert(map.items, it);
      return true;
    }
    case 'itemsDel': {
      const gone = new Set(cleanIds(op.ids));
      for(const m of state.maps) m.items = m.items.filter(it => !gone.has(it.id));
      return true;
    }
    case 'match':
      applyMatchFields(op.f);
      return true;
    case 'replace':
      return false;
  }
}

export function applyMatchFields(f: MatchFields){
  if(!f || typeof f !== 'object') return;
  // Another sport: this window reloads into it, so nothing else is read here.
  if('sport' in f && !isPageSport(f.sport)) return;
  if('team' in f) state.team = cleanName(f.team);
  if('opp' in f) state.opp = cleanName(f.opp);
  if('squad' in f) state.squad = cleanSquad(f.squad);
  if('camera' in f) state.camera = cleanCamera(f.camera);
  if('card' in f) state.card = cleanCard(f.card);
  if('dismissed' in f) state.dismissed = cleanIds(f.dismissed);
  if('accepted' in f) state.accepted = cleanIds(f.accepted);
  if('veoTimes' in f) state.veoTimes = cleanVeoTimes(f.veoTimes);
  if('summary' in f) state.summary = cleanSummary(f.summary);
  if('date' in f) state.date = cleanDate(f.date);
  if('time' in f) state.time = cleanTime(f.time);
  if('observationsTouched' in f) state.observationsTouched = !!f.observationsTouched;
  if(f.observations && typeof f.observations === 'object'){
    const o = f.observations;
    state.observations = {defence: cleanLines(o.defence), attack: cleanLines(o.attack), setpiece: cleanLines(o.setpiece), kicking: cleanLines(o.kicking)};
  }
  if(f.clock && typeof f.clock === 'object') applySharedClock(f.clock);
  if('workflow' in f){ const w = cleanWorkflow(f.workflow); if(w) state.workflow = w; }
  if('custom' in f) state.custom = cleanCapture(f.custom);
  if('genInDeck' in f) state.genInDeck = cleanGenInDeck(f.genInDeck);
}
