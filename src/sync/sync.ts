/* Shared matches: several people tagging one match at once, through
   Firestore.

   `state` stays the app's model. Each change is applied locally first (so
   the tap feels instant and works offline), then written as its own
   document; the listeners rebuild `state` from Firestore and repaint. One
   document per event / map / map item means two people never overwrite
   each other's tags.

     matches/{id}                 team, opp, observations, clock
     matches/{id}/events/{id}     a TagEvent + at (ms, for ordering)
     matches/{id}/marks/{id}      a TrackMark (Pass 1: zone, ball, clock)
     matches/{id}/maps/{id}       name, inDeck, order
     matches/{id}/mapItems/{id}   a MapItem + mapId + at

   Per person, never shared: the half being tagged, the map and tool in
   use, the open kick prompt, and undo (which only takes back your own).

   Only the session's host window talks to Firestore (session/link.ts):
   the others' changes reach it as ops and go on from there (forwardOp),
   and whatever Firestore changes goes back to them as a whole-match sync. */

import {
  collection, deleteDoc, deleteField, doc, getDoc, onSnapshot, setDoc, updateDoc, writeBatch,
  type DocumentData, type Firestore, type QuerySnapshot, type SnapshotMetadata,
  type Unsubscribe, type WriteBatch,
} from 'firebase/firestore';
import { firestore } from './firebase';
import { state, type ShareStatus } from '../state';
import { changed } from '../store';
import { cleanEvent, cleanIds, cleanItem, cleanLines, cleanMap, cleanMark, cleanSquad } from '../sanitize';
import { snapshot } from '../persistence';
import { render } from '../render';
import { refreshObservationsIfUntouched } from '../observations';
import { applySharedClock, sharedClock, type SharedClock } from '../clock';
import { flash, isEditing } from '../flash';
import { publish, syncAll } from '../session/link';
import type { MatchFields, Op as LocalOp } from '../session/ops';
import type { MapItem, Observations, PitchMap, TagEvent, TrackMark } from '../types';

let db: Firestore | null = null;
let matchId: string | null = null;
let unsubs: Unsubscribe[] = [];

/* In a window that isn't the host, the shared match is the host's. */
export const isSharing = () => !!(matchId ?? state.share.code);

const matchRef = () => doc(db!, 'matches', matchId!);
const sub = (name: string) => collection(db!, 'matches', matchId!, name);

/* ---------------------------------------------------------------
   START / JOIN / STOP
---------------------------------------------------------------- */

/** Share what is on this device under `id`. If that match is already
    shared (another analyst got there first on the same Veo recording),
    join it and add this device's tags to it. */
export async function startSharing(id: string){
  if(matchId) return;
  setStatus('connecting');
  try{
    db = await firestore();
    if((await getDoc(doc(db, 'matches', id))).exists()){ await joinSharing(id, true); return; }
    matchId = id;
    // Queued before listening, so the first snapshot already holds them.
    commitAll(seedOps());
    listen();
    flashShareMsg('Shared. Others can join with the code.');
  }catch(e){ fail(e); }
}

/** Follow a match someone else shared. What this device had is replaced.
    'missing' means no such match; 'failed' is usually no signal.
    `bringEvents` adds this device's tags to it (maps and the rest stay
    as shared): random ids mean they can't duplicate any already there. */
export async function joinSharing(id: string, bringEvents = false): Promise<'joined' | 'missing' | 'failed'> {
  if(matchId) stopSharing();
  setStatus('connecting');
  try{
    db = await firestore();
    if(!(await getDoc(doc(db, 'matches', id))).exists()){
      setStatus('off');
      flashShareMsg('No shared match with that code', true);
      return 'missing';
    }
    matchId = id;
    const mine = bringEvents ? state.events : [];
    const myMarks = bringEvents ? state.marks : [];
    state.events = [];
    state.marks = [];
    state.myEventIds = [];
    state.myMarkIds = [];
    state.myMapItemIds = [];
    state.pendingKickId = null;
    // Joining settles what this device holds, so a resume prompt is moot.
    state.resumeText = null;
    state.storageArmed = true;
    const base = Date.now() - mine.length;
    commitAll(mine.map((e, i): Op => b => b.set(doc(sub('events'), e.id), {...e, at: base + i})));
    state.myEventIds = mine.map(e => e.id);
    commitAll(myMarks.map((m): Op => b => b.set(doc(sub('marks'), m.id), m)));
    state.myMarkIds = myMarks.map(m => m.id);
    listen();
    return 'joined';
  }catch(e){ fail(e); return 'failed'; }
}

/** For the Veo extension: is this recording already being tagged together? */
export async function sharedMatchExists(id: string): Promise<boolean> {
  try{
    const d = await firestore();
    return (await getDoc(doc(d, 'matches', id))).exists();
  }catch(e){ return false; } // offline or blocked: carry on unshared
}

/** Stop following the match. What is on screen stays as a local copy. */
export function stopSharing(){
  unsubs.forEach(u => u());
  unsubs = [];
  matchId = null;
  eventsSnap = mapsSnap = itemsSnap = marksSnap = null;
  applied.clear();
  lastObs = {defence:[], attack:[], setpiece:[], kicking:[]};
  setStatus('off');
}

export function sharedCode(): string | null { return matchId ?? state.share.code; }

function fail(e: unknown){
  stopSharing();
  const code = (e as {code?: string})?.code || '';
  flashShareMsg(code === 'unavailable' || !navigator.onLine
    ? 'No connection — sharing needs a signal to start'
    : 'Could not share ('+(code || 'error')+')', true);
}

/* ---------------------------------------------------------------
   LISTENING
---------------------------------------------------------------- */

let eventsSnap: QuerySnapshot<DocumentData> | null = null;
let mapsSnap: QuerySnapshot<DocumentData> | null = null;
let itemsSnap: QuerySnapshot<DocumentData> | null = null;
let marksSnap: QuerySnapshot<DocumentData> | null = null;
let lastObs: Observations = {defence:[], attack:[], setpiece:[], kicking:[]};

function listen(){
  const id = matchId;
  const opts = {includeMetadataChanges: true};
  const guard = <T>(fn: (s: T) => void) => (s: T) => { if(matchId === id) fn(s); };
  unsubs.push(
    onSnapshot(matchRef(), opts, guard(s => {
      track('match', s.metadata);
      if(s.exists()) applyMatch(s.data());
    }), onListenError),
    onSnapshot(sub('events'), opts, guard((s: QuerySnapshot<DocumentData>) => {
      track('events', s.metadata);
      eventsSnap = s;
      if(snapChanged('events', s)) applyEvents(s);
    }), onListenError),
    onSnapshot(sub('marks'), opts, guard((s: QuerySnapshot<DocumentData>) => {
      track('marks', s.metadata);
      marksSnap = s;
      if(snapChanged('marks', s)) applyMarks(s);
    }), onListenError),
    onSnapshot(sub('maps'), opts, guard((s: QuerySnapshot<DocumentData>) => {
      track('maps', s.metadata);
      mapsSnap = s;
      if(snapChanged('maps', s)) applyMaps();
    }), onListenError),
    onSnapshot(sub('mapItems'), opts, guard((s: QuerySnapshot<DocumentData>) => {
      track('mapItems', s.metadata);
      itemsSnap = s;
      if(snapChanged('mapItems', s)) applyMaps();
    }), onListenError),
  );
}

// Metadata-only snapshots (a write reaching the server) change nothing to draw.
const applied = new Set<string>();
function snapChanged(name: string, s: QuerySnapshot<DocumentData>){
  if(!applied.has(name)){ applied.add(name); return true; }
  return s.docChanges().length > 0;
}

function applyMatch(d: DocumentData){
  if(Array.isArray(d.squad)) state.squad = cleanSquad(d.squad);
  if(Array.isArray(d.dismissed)) state.dismissed = cleanIds(d.dismissed);
  if(Array.isArray(d.accepted)) state.accepted = cleanIds(d.accepted);
  // A name being typed here wins over the echo of an older one.
  if(typeof d.team === 'string' && !isEditing('team')) state.team = d.team.slice(0, 80);
  if(typeof d.opp === 'string' && !isEditing('opp')) state.opp = d.opp.slice(0, 80);

  /* Untouched observations are drafted from the numbers on each device,
     so only edited text is shared. */
  if(d.observationsTouched){
    state.observationsTouched = true;
    const o = d.observations || {};
    for(const k of OBS_KEYS){
      lastObs[k] = cleanLines(o[k]);
      if(isEditing('obs-'+k)) continue;
      state.observations = {...state.observations, [k]: lastObs[k]};
    }
  } else {
    state.observationsTouched = false;
    refreshObservationsIfUntouched();
  }

  if(d.clock && typeof d.clock === 'object') applySharedClock(d.clock as SharedClock);
  repaint();
}

function applyEvents(s: QuerySnapshot<DocumentData>){
  state.events = s.docs
    .map(d => ({e: cleanEvent(d.data(), d.id), at: Number(d.get('at')) || 0}))
    .filter((x): x is {e: TagEvent; at: number} => !!x.e)
    .sort((a, b) => a.at - b.at || (a.e.id < b.e.id ? -1 : 1))
    .map(x => x.e);
  /* A snapshot can be a write behind this device (it was raised before the
     latest tap reached Firestore's local cache), so only an actual removal
     closes the kick prompt. myEventIds is never pruned for the same
     reason; undo checks the id is still in the match. */
  const removed = s.docChanges().some(c => c.type === 'removed' && c.doc.id === state.pendingKickId);
  if(state.pendingKickId && removed) state.pendingKickId = null;
  repaint();
}

function applyMarks(s: QuerySnapshot<DocumentData>){
  state.marks = s.docs.map(d => cleanMark(d.data(), d.id)).filter((m): m is TrackMark => !!m);
  repaint();
}

function applyMaps(){
  if(!mapsSnap || !itemsSnap) return;
  const maps = mapsSnap.docs
    .map(d => ({m: cleanMap({...d.data(), items: []}, d.id), order: Number(d.get('order')) || 0}))
    .filter((x): x is {m: PitchMap; order: number} => !!x.m)
    .sort((a, b) => a.order - b.order || (a.m.id < b.m.id ? -1 : 1))
    .map(x => x.m);
  // Only empty in passing (before the server answers); keep what is drawn.
  if(!maps.length) return;
  const byMap = new Map(maps.map(m => [m.id, [] as {it: MapItem; at: number}[]]));
  for(const d of itemsSnap.docs){
    const it = cleanItem(d.data(), d.id);
    const list = byMap.get(String(d.get('mapId')));
    if(it && list) list.push({it, at: Number(d.get('at')) || 0});
  }
  maps.forEach(m => { m.items = byMap.get(m.id)!.sort((a, b) => a.at - b.at).map(x => x.it); });
  state.maps = maps;
  if(!maps.some(m => m.id === state.activeMapId)) state.activeMapId = maps[0].id;
  repaint();
}

/* Several snapshots often land together; paint once, and send the
   session's other windows the match as it now stands. */
let queued = false;
function repaint(){
  if(queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    if(!matchId) return;
    render(); // also keeps the local autosave as a backup copy
    syncAll();
  });
}

/* ---------------------------------------------------------------
   WRITING
   Each change made here is an op: to this person's other windows, and
   from the host on to Firestore (forwardOp) when the match is shared.
   Writes are not awaited: offline, Firestore queues them and they land
   when the signal returns.
---------------------------------------------------------------- */

function write(p: Promise<unknown>){
  p.catch(e => {
    // Someone else deleted what this device was changing; nothing to do.
    if((e as {code?: string})?.code === 'not-found') return;
    setStatus('error', (e as {code?: string})?.code);
  });
}

type Op = (b: WriteBatch) => void;
function commitAll(ops: Op[]){
  for(let i = 0; i < ops.length; i += 450){
    const b = writeBatch(db!);
    ops.slice(i, i + 450).forEach(op => op(b));
    write(b.commit());
  }
}

/** The whole local match as writes, for sharing it or replacing it. */
function seedOps(): Op[] {
  const st = snapshot();
  const base = Date.now() - state.events.length;
  const ops: Op[] = [b => b.set(matchRef(), {
    format: st.format, version: st.version, createdAt: Date.now(),
    team: st.team, opp: st.opp,
    observations: st.observations, observationsTouched: st.observationsTouched, squad: st.squad ?? [], dismissed: st.dismissed ?? [], accepted: st.accepted ?? [],
    clock: sharedClock(),
  })];
  state.events.forEach((e, i) => ops.push(b => b.set(doc(sub('events'), e.id), {...e, at: base + i})));
  state.marks.forEach(m => ops.push(b => b.set(doc(sub('marks'), m.id), m)));
  state.maps.forEach((m, i) => {
    ops.push(b => b.set(doc(sub('maps'), m.id), {name: m.name, inDeck: m.inDeck !== false, order: i}));
    m.items.forEach((it, j) => ops.push(b => b.set(doc(sub('mapItems'), it.id), {...it, mapId: m.id, at: base + j})));
  });
  return ops;
}

/** A match file was opened while sharing: it replaces the match for
    everyone. Whatever the file doesn't have is deleted. */
export function replaceShared(){
  if(!matchId) return;
  const keep = new Set([...state.events.map(e => e.id), ...state.marks.map(m => m.id), ...state.maps.map(m => m.id), ...state.maps.flatMap(m => m.items.map(i => i.id))]);
  const ops: Op[] = [];
  for(const [name, s] of [['events', eventsSnap], ['marks', marksSnap], ['maps', mapsSnap], ['mapItems', itemsSnap]] as const){
    s?.docs.forEach(d => { if(!keep.has(d.id)) ops.push(b => b.delete(doc(sub(name), d.id))); });
  }
  commitAll(ops.concat(seedOps()));
}

export function putEvent(e: TagEvent){ publish({k: 'event', e}); }

/* A null field removes it from the document (an outcome cleared when the
   type changes, or a pre-v14 kick's detail). */
export function patchEvent(id: string, fields: {[K in keyof TagEvent | 'detail']?: unknown}){ publish({k: 'eventPatch', id, f: fields}); }

export function deleteEvent(id: string){ publish({k: 'eventDel', id}); }

export function putMark(m: TrackMark){ publish({k: 'mark', m}); }

export function deleteMark(id: string){ publish({k: 'markDel', id}); }

export function putMap(m: PitchMap){ publish({k: 'map', id: m.id, name: m.name, inDeck: m.inDeck !== false, isNew: true}); }

export function patchMap(m: PitchMap){ publish({k: 'map', id: m.id, name: m.name, inDeck: m.inDeck !== false}); }

export function deleteMap(m: PitchMap){ publish({k: 'mapDel', id: m.id, items: m.items.map(it => it.id)}); }

export function putMapItem(mapId: string, it: MapItem){ publish({k: 'item', mapId, it}); }

export function deleteMapItems(ids: string[]){ if(ids.length) publish({k: 'itemsDel', ids}); }

const pushMatch = (f: MatchFields) => publish({k: 'match', f});

/** Pass 5's squad: the whole list, it's short. */
export function pushSquad(){ pushMatch({squad: state.squad}); }

/** Suggestions taken out, so no device makes them again, and Veo's
    markers accepted in Track. */
export function pushDismissed(){ pushMatch({dismissed: state.dismissed, accepted: state.accepted}); }

export function pushTeams(){ pushMatch({team: state.team, opp: state.opp}); }

export function pushObservations(){ pushMatch({observations: state.observations, observationsTouched: state.observationsTouched}); }

export function pushClock(){ pushMatch({clock: sharedClock()}); }

/** Settings kept on this device: to its other windows only. */
export function pushSettings(){ pushMatch({workflow: state.workflow, genInDeck: state.genInDeck, playerTypes: state.playerTypes}); }

/* ---- the host's writes to Firestore ---- */

const mapPatches = new Map<string, ReturnType<typeof setTimeout>>();
let teamTimer: ReturnType<typeof setTimeout> | undefined;
let obsTimer: ReturnType<typeof setTimeout> | undefined;

const OBS_KEYS = ['defence', 'attack', 'setpiece', 'kicking'] as const;

/** A change made in this session, on its way to the shared match. */
export function forwardOp(op: LocalOp){
  if(!matchId) return;
  switch(op.k){
    case 'event':
      write(setDoc(doc(sub('events'), op.e.id), {...op.e, at: Date.now()}));
      return;
    case 'eventPatch': {
      const out: Record<string, unknown> = {};
      for(const [k, v] of Object.entries(op.f)) out[k] = v === null ? deleteField() : v;
      write(updateDoc(doc(sub('events'), op.id), out));
      return;
    }
    case 'eventDel': write(deleteDoc(doc(sub('events'), op.id))); return;
    case 'mark': write(setDoc(doc(sub('marks'), op.m.id), op.m)); return;
    case 'markDel': write(deleteDoc(doc(sub('marks'), op.id))); return;
    case 'map': {
      // Time as the order: two people adding a map at once both land at the end.
      if(op.isNew){ write(setDoc(doc(sub('maps'), op.id), {name: op.name, inDeck: op.inDeck, order: Date.now()})); return; }
      // Renames arrive per keystroke.
      clearTimeout(mapPatches.get(op.id));
      mapPatches.set(op.id, setTimeout(() => {
        mapPatches.delete(op.id);
        const m = state.maps.find(x => x.id === op.id);
        if(matchId && m) write(updateDoc(doc(sub('maps'), m.id), {name: m.name, inDeck: m.inDeck !== false}));
      }, 400));
      return;
    }
    case 'mapDel':
      commitAll([b => b.delete(doc(sub('maps'), op.id)), ...op.items.map((id): Op => b => b.delete(doc(sub('mapItems'), id)))]);
      return;
    case 'item': write(setDoc(doc(sub('mapItems'), op.it.id), {...op.it, mapId: op.mapId, at: Date.now()})); return;
    case 'itemsDel': commitAll(op.ids.map((id): Op => b => b.delete(doc(sub('mapItems'), id)))); return;
    case 'replace': replaceShared(); return;
    case 'match': {
      const f = op.f;
      const now: Record<string, unknown> = {};
      if(f.squad) now.squad = state.squad;
      if(f.dismissed || f.accepted){ now.dismissed = state.dismissed; now.accepted = state.accepted; }
      if(f.clock) now.clock = sharedClock();
      if(Object.keys(now).length) write(updateDoc(matchRef(), now));
      if('team' in f || 'opp' in f){
        clearTimeout(teamTimer);
        teamTimer = setTimeout(() => { if(matchId) write(updateDoc(matchRef(), {team: state.team, opp: state.opp})); }, 400);
      }
      // Only the sections that changed, so two people editing different
      // sections don't undo each other.
      if('observations' in f || 'observationsTouched' in f){
        clearTimeout(obsTimer);
        obsTimer = setTimeout(() => {
          if(!matchId) return;
          const patch: Record<string, unknown> = {observationsTouched: state.observationsTouched};
          if(state.observationsTouched){
            for(const k of OBS_KEYS){
              if(state.observations[k].join('\n') !== lastObs[k].join('\n')) patch['observations.'+k] = state.observations[k];
            }
          }
          write(updateDoc(matchRef(), patch));
        }, 500);
      }
      return;
    }
  }
}

/* ---------------------------------------------------------------
   STATUS
---------------------------------------------------------------- */

type Status = ShareStatus;
let status: Status = 'off';
const meta = new Map<string, SnapshotMetadata>();
let reachedServer = false;

function track(name: string, m: SnapshotMetadata){
  meta.set(name, m);
  if(!m.fromCache) reachedServer = true;
  if(status === 'error') return;
  const all = [...meta.values()];
  setStatus(all.some(x => x.fromCache) ? (reachedServer ? 'offline' : 'connecting')
    : all.some(x => x.hasPendingWrites) ? 'saving' : 'live');
}

function onListenError(e: Error){ setStatus('error', (e as {code?: string}).code); }

/* In the session's state, so every window of it shows the share bar. */
function setStatus(s: Status, code?: string){
  if(s === 'off' || s === 'connecting'){ meta.clear(); reachedServer = false; }
  status = s;
  const next = {code: matchId, status: s, error: code || ''};
  if(JSON.stringify(next) === JSON.stringify(state.share)) return;
  state.share = next;
  changed();
}

export const SHARE_LABELS: Record<Status, [string, string]> = {
  off: ['', ''],
  connecting: ['Connecting…', 'wait'],
  live: ['Shared · live', 'ok'],
  saving: ['Shared · sending…', 'wait'],
  offline: ['Offline · tags will send when the signal is back', 'wait'],
  error: ['Sharing problem', 'bad'],
};

export function flashShareMsg(text: string, isError?: boolean){
  flash('share', text, !!isError, 4000);
}
