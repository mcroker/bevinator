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
   use, the open kick prompt, and undo (which only takes back your own). */

import {
  collection, deleteDoc, deleteField, doc, getDoc, onSnapshot, setDoc, updateDoc, writeBatch,
  type DocumentData, type Firestore, type QuerySnapshot, type SnapshotMetadata,
  type Unsubscribe, type WriteBatch,
} from 'firebase/firestore';
import { firestore } from './firebase';
import { state } from '../state';
import { $, $input, appRoot, oppName, teamName } from '../dom';
import { cleanEvent, cleanIds, cleanItem, cleanLines, cleanMap, cleanMark, cleanSquad } from '../sanitize';
import { snapshot } from '../persistence';
import { render } from '../render';
import { paintMapChips } from '../maps/list';
import { drawPitch } from '../maps/pitch';
import { refreshObservationsIfUntouched } from '../observations';
import { applySharedClock, sharedClock, type SharedClock } from '../clock';
import type { MapItem, Observations, PitchMap, TagEvent, TrackMark } from '../types';

let db: Firestore | null = null;
let matchId: string | null = null;
let unsubs: Unsubscribe[] = [];

export const isSharing = () => !!matchId;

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
    $('kickOutcomeBox').style.display = 'none';
    // Joining settles what this device holds, so a resume prompt is moot.
    $('resumeNote').style.display = 'none';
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

export function sharedCode(): string | null { return matchId; }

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
      if(changed('events', s)) applyEvents(s);
    }), onListenError),
    onSnapshot(sub('marks'), opts, guard((s: QuerySnapshot<DocumentData>) => {
      track('marks', s.metadata);
      marksSnap = s;
      if(changed('marks', s)) applyMarks(s);
    }), onListenError),
    onSnapshot(sub('maps'), opts, guard((s: QuerySnapshot<DocumentData>) => {
      track('maps', s.metadata);
      mapsSnap = s;
      if(changed('maps', s)) applyMaps();
    }), onListenError),
    onSnapshot(sub('mapItems'), opts, guard((s: QuerySnapshot<DocumentData>) => {
      track('mapItems', s.metadata);
      itemsSnap = s;
      if(changed('mapItems', s)) applyMaps();
    }), onListenError),
  );
}

// Metadata-only snapshots (a write reaching the server) change nothing to draw.
const applied = new Set<string>();
function changed(name: string, s: QuerySnapshot<DocumentData>){
  if(!applied.has(name)){ applied.add(name); return true; }
  return s.docChanges().length > 0;
}

function focused(el: Element){ return appRoot().activeElement === el; }

function applyMatch(d: DocumentData){
  if(Array.isArray(d.squad)) state.squad = cleanSquad(d.squad);
  if(Array.isArray(d.dismissed)) state.dismissed = cleanIds(d.dismissed);
  if(Array.isArray(d.accepted)) state.accepted = cleanIds(d.accepted);
  // A name being typed here wins over the echo of an older one.
  if(typeof d.team === 'string' && !focused($input('teamName'))) $input('teamName').value = d.team.slice(0, 80);
  if(typeof d.opp === 'string' && !focused($input('oppName'))) $input('oppName').value = d.opp.slice(0, 80);

  /* Untouched observations are drafted from the numbers on each device,
     so only edited text is shared. */
  if(d.observationsTouched){
    state.observationsTouched = true;
    const o = d.observations || {};
    for(const k of OBS_KEYS){
      lastObs[k] = cleanLines(o[k]);
      const el = $input(OBS_FIELD[k]);
      if(focused(el)) continue;
      state.observations[k] = lastObs[k];
      el.value = lastObs[k].join('\n');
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
  if(state.pendingKickId && removed){
    state.pendingKickId = null;
    $('kickOutcomeBox').style.display = 'none';
  }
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
  mapsDirty = true;
  repaint();
}

/* Several snapshots often land together; paint once. */
let queued = false, mapsDirty = false;
function repaint(){
  if(queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    if(!matchId) return;
    if(mapsDirty){ mapsDirty = false; paintMapChips(); drawPitch(); }
    render(); // also keeps the local autosave as a backup copy
  });
}

/* ---------------------------------------------------------------
   WRITING
   Each does nothing unless a match is shared. Writes are not awaited:
   offline, Firestore queues them and they land when the signal returns.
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

export function putEvent(e: TagEvent){
  if(!matchId) return;
  write(setDoc(doc(sub('events'), e.id), {...e, at: Date.now()}));
}

/* A null field removes it from the document (an outcome cleared when the
   type changes, or a pre-v14 kick's detail). */
export function patchEvent(id: string, fields: {[K in keyof TagEvent | 'detail']?: unknown}){
  if(!matchId) return;
  const out: Record<string, unknown> = {};
  for(const [k, v] of Object.entries(fields)) out[k] = v === null ? deleteField() : v;
  write(updateDoc(doc(sub('events'), id), out));
}

export function deleteEvent(id: string){
  if(!matchId) return;
  write(deleteDoc(doc(sub('events'), id)));
}

export function putMark(m: TrackMark){
  if(!matchId) return;
  write(setDoc(doc(sub('marks'), m.id), m));
}

export function deleteMark(id: string){
  if(!matchId) return;
  write(deleteDoc(doc(sub('marks'), id)));
}

export function putMap(m: PitchMap){
  if(!matchId) return;
  // Time as the order: two people adding a map at once both land at the end.
  write(setDoc(doc(sub('maps'), m.id), {name: m.name, inDeck: m.inDeck !== false, order: Date.now()}));
}

const mapPatches = new Map<string, ReturnType<typeof setTimeout>>();
export function patchMap(m: PitchMap){
  if(!matchId) return;
  // Renames arrive per keystroke.
  clearTimeout(mapPatches.get(m.id));
  mapPatches.set(m.id, setTimeout(() => {
    mapPatches.delete(m.id);
    if(matchId) write(updateDoc(doc(sub('maps'), m.id), {name: m.name, inDeck: m.inDeck !== false}));
  }, 400));
}

export function deleteMap(m: PitchMap){
  if(!matchId) return;
  commitAll([b => b.delete(doc(sub('maps'), m.id)), ...m.items.map((it): Op => b => b.delete(doc(sub('mapItems'), it.id)))]);
}

export function putMapItem(mapId: string, it: MapItem){
  if(!matchId) return;
  write(setDoc(doc(sub('mapItems'), it.id), {...it, mapId, at: Date.now()}));
}

export function deleteMapItems(ids: string[]){
  if(!matchId || !ids.length) return;
  commitAll(ids.map((id): Op => b => b.delete(doc(sub('mapItems'), id))));
}

let teamTimer: ReturnType<typeof setTimeout> | undefined;
/** Pass 5's squad: the whole list, it's short. */
export function pushSquad(){
  if(!matchId) return;
  write(updateDoc(matchRef(), {squad: state.squad}));
}

/** Suggestions taken out, so no device makes them again, and Veo's
    markers accepted in Track. */
export function pushDismissed(){
  if(!matchId) return;
  write(updateDoc(matchRef(), {dismissed: state.dismissed, accepted: state.accepted}));
}

export function pushTeams(){
  if(!matchId) return;
  clearTimeout(teamTimer);
  teamTimer = setTimeout(() => {
    if(matchId) write(updateDoc(matchRef(), {team: teamName(), opp: oppName()}));
  }, 400);
}

const OBS_KEYS = ['defence', 'attack', 'setpiece', 'kicking'] as const;
const OBS_FIELD: Record<keyof Observations, string> = {defence:'obsDefence', attack:'obsAttack', setpiece:'obsSetpiece', kicking:'obsKicking'};

let obsTimer: ReturnType<typeof setTimeout> | undefined;
/** Only the sections that changed, so two people editing different
    sections don't undo each other. */
export function pushObservations(){
  if(!matchId) return;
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

export function pushClock(){
  if(!matchId) return;
  write(updateDoc(matchRef(), {clock: sharedClock()}));
}

/* ---------------------------------------------------------------
   STATUS
---------------------------------------------------------------- */

type Status = 'off' | 'connecting' | 'live' | 'saving' | 'offline' | 'error';
let status: Status = 'off';
let errorCode = '';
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

function setStatus(s: Status, code?: string){
  if(s === 'off' || s === 'connecting'){ meta.clear(); reachedServer = false; }
  status = s;
  errorCode = code || '';
  paintShare();
}

const LABELS: Record<Status, [string, string]> = {
  off: ['', ''],
  connecting: ['Connecting…', 'wait'],
  live: ['Shared · live', 'ok'],
  saving: ['Shared · sending…', 'wait'],
  offline: ['Offline · tags will send when the signal is back', 'wait'],
  error: ['Sharing problem', 'bad'],
};

export function paintShare(){
  let bar: HTMLElement;
  try{ bar = $('shareBar'); }catch(e){ return; } // not mounted yet
  bar.classList.toggle('on', !!matchId || status === 'connecting');
  $('shareCodeShown').textContent = matchId || '';
  const [label, cls] = LABELS[status];
  const el = $('shareStatus');
  el.textContent = label + (status === 'error' && errorCode ? ' ('+errorCode+')' : '');
  el.className = 'share-dot '+cls;
}

export function flashShareMsg(text: string, isError?: boolean){
  const el = $('shareMsg');
  el.textContent = text;
  el.style.color = isError ? 'var(--negative)' : 'var(--positive)';
  setTimeout(() => { if(el.textContent === text) el.textContent = ''; }, 4000);
}
