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
  FieldPath, collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, setDoc, updateDoc, writeBatch,
  type DocumentData, type Firestore, type QuerySnapshot, type SnapshotMetadata,
  type Unsubscribe, type WriteBatch,
} from 'firebase/firestore';
import { firestore } from './firebase';
import { currentAccount } from './account';
import { state, type ShareStatus, type View } from '../state';
import { changed } from '../store';
import { isSuggested } from '../catalogue';
import { cleanCamera, cleanCard, cleanEvent, cleanIds, cleanItem, cleanLines, cleanMap, cleanMark, cleanSquad, cleanSummary, cleanTeamProgress, cleanVeoTimes, cleanDate, cleanSport, cleanTime, cleanWorkflow, cleanCapture } from '../sanitize';
import { DEFAULT_SPORT, isPageSport, matchSport, pageSport, type SportKey } from '../sports';
import { snapshot } from '../persistence';
import { observationKeys, refreshObservationsIfUntouched } from '../observations';
import { applySharedClock, sharedClock, type SharedClock } from '../clock';
import { flash, isEditing } from '../flash';
import { publish, syncAll } from '../session/link';
import type { MatchFields, Op as LocalOp } from '../session/ops';
import type { CameraSetup, MapItem, Observations, PitchMap, TagEvent, TrackMark } from '../types';

let db: Firestore | null = null;
let matchId: string | null = null;
let unsubs: Unsubscribe[] = [];
// The recording a new match is for (the extension), kept on its doc.
let seedVeoSlug = '';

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
export async function startSharing(id: string, veoSlug = ''){
  if(matchId) return;
  seedVeoSlug = veoSlug;
  setStatus('connecting');
  try{
    db = await firestore();
    if((await getDoc(doc(db, 'matches', id))).exists()){ await joinSharing(id, true); return; }
    matchId = id;
    // Queued before listening, so the first snapshot already holds them.
    commitAll(seedOps());
    listen();
    flashShareMsg('Saved to the club');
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
    // Only what the match lacks, and never suggestions: their ids are fixed
    // by their source, so a fresh device's (a reinstall, rebuilt by the
    // rules before signing in) would overwrite the accepted ones there.
    const have = new Set<string>();
    if(bringEvents) for(const name of ['events', 'marks']) (await getDocs(collection(db, 'matches', id, name))).docs.forEach(x => have.add(x.id));
    matchId = id;
    const mine = bringEvents ? state.events.filter(e => !have.has(e.id) && !isSuggested(e)) : [];
    const myMarks = bringEvents ? state.marks.filter(m => !have.has(m.id)) : [];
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

/** Stop following the match. What is on screen stays as a local copy. */
export function stopSharing(){
  // A "last tagged" still waiting goes now, while the match is known.
  if(touchTimer && matchId && db) write(updateDoc(matchRef(), {updatedAt: Date.now()}));
  clearTimeout(touchTimer);
  touchTimer = undefined;
  // Typed fields still to write go to this match now, never the next one.
  flushWrites();
  unsubs.forEach(u => u());
  unsubs = [];
  matchId = null;
  eventsSnap = mapsSnap = itemsSnap = marksSnap = null;
  applied.clear();
  lastObs = {};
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
let lastObs: Observations = {};

/* A match doc with no sport is the default sport's (every match from
   before there was a choice), unless it's a recording opened before its
   sport was known, with nothing tagged. On a page of another sport it's
   held until every part of the match is in: then, with nothing tagged
   but open suggestions, it's claimed for this page's sport; else the page
   reloads into the default. */
let heldDoc: DocumentData | null = null;
function claimSport(){
  if(!heldDoc || !matchLoaded()) return;
  const d = heldDoc;
  heldDoc = null;
  const tagged = !!marksSnap?.size || !!eventsSnap?.docs.some(x => { const e = x.data(); return !e.auto?.from || e.verdict; });
  if(tagged){ isPageSport(undefined); return; }
  write(updateDoc(matchRef(), {sport: pageSport()}));
  applyMatch({...d, sport: pageSport()});
  changed();
}

/** Setup's Set sport (nothing tagged yet): the match's sport, to the other
    windows and on the match doc, awaited, as the page reloads into it
    straight after (the extension's Firestore cache is in memory). */
export async function saveSport(key: SportKey){
  state.sport = key;
  publish({k: 'match', f: {sport: key}});
  if(matchId) await updateDoc(matchRef(), {sport: key}).catch(() => {});
}

function listen(){
  const id = matchId;
  const opts = {includeMetadataChanges: true};
  const guard = <T>(fn: (s: T) => void) => (s: T) => { if(matchId === id){ fn(s); claimSport(); } };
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
  // No sport on a page of another than the default: held until the whole match is in (claimSport).
  if(!d.sport && pageSport() !== DEFAULT_SPORT){ heldDoc = d; return; }
  // Of another sport (set on another device), the page reloads into it.
  if(!isPageSport(d.sport)) return;
  if(Array.isArray(d.squad)) state.squad = cleanSquad(d.squad);
  if(d.camera && typeof d.camera === 'object') state.camera = cleanCamera(d.camera);
  state.card = cleanCard(d.card);
  if(Array.isArray(d.dismissed)) state.dismissed = cleanIds(d.dismissed);
  if(Array.isArray(d.accepted)) state.accepted = cleanIds(d.accepted);
  state.veoTimes = cleanVeoTimes(d.veoTimes);
  state.teamProgress = cleanTeamProgress(d.progress);
  // A name being typed here, or in any window of this session (its write
  // still to land: heldField), wins over the echo of an older one.
  if(typeof d.team === 'string' && !isEditing('team') && !heldField('team')) state.team = d.team.slice(0, 80);
  if(typeof d.opp === 'string' && !isEditing('opp') && !heldField('team')) state.opp = d.opp.slice(0, 80);
  if(!isEditing('summary') && !heldField('summary')) state.summary = cleanSummary(d.summary);
  state.date = cleanDate(d.date);
  state.sport = pageSport() as SportKey;
  state.time = cleanTime(d.time);
  // A match from before workflows were shared keeps this device's until one is chosen.
  const w = cleanWorkflow(d.workflow);
  if(w){ state.workflow = w; state.custom = cleanCapture(d.custom); }

  /* Untouched observations are drafted from the numbers on each device,
     so only edited text is shared. */
  if(heldField('obs')){ /* this session's edit, still to land */ }
  else if(d.observationsTouched){
    state.observationsTouched = true;
    const o = d.observations || {};
    for(const k of observationKeys()){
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
    changed(); // also keeps the local autosave as a backup copy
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

/** The match doc's fields from the local match. A field the match hasn't
    got is left out (`absent` undefined) or, when replacing, deleted. */
export function matchDocFields(absent?: unknown): DocumentData {
  const st = snapshot();
  const opt = (has: unknown, v: unknown) => has ? v : absent;
  const f: DocumentData = {
    format: st.format, version: st.version,
    team: st.team, opp: st.opp,
    observations: st.observations, observationsTouched: st.observationsTouched, squad: st.squad ?? [], dismissed: st.dismissed ?? [], accepted: st.accepted ?? [],
    clock: sharedClock(), camera: st.camera ?? {},
    // The workflow chosen before sharing: without it everyone else stays on their own default.
    workflow: state.workflow,
    custom: opt(state.custom, state.custom),
    card: opt(st.card, st.card),
    summary: opt(st.summary, st.summary),
    date: opt(st.date, st.date),
    // Only another sport is written: missing reads as rugby (cleanSport).
    sport: opt(st.sport && st.sport !== DEFAULT_SPORT, st.sport),
    time: opt(st.time, st.time),
    veoTimes: opt(st.veoTimes && Object.keys(st.veoTimes).length, st.veoTimes),
    updatedAt: Date.now(),
  };
  for(const k of Object.keys(f)) if(f[k] === undefined) delete f[k];
  return f;
}

/** The whole local match as writes, for sharing it, or with `replace` for
    replacing it: then the doc is merged, so who made it, its Veo recording
    and everyone's progress stay, and what the file hasn't got is deleted. */
function seedOps(replace = false): Op[] {
  const base = Date.now() - state.events.length;
  const ops: Op[] = [replace
    ? b => b.set(matchRef(), matchDocFields(deleteField()), {merge: true})
    : b => b.set(matchRef(), {
      ...matchDocFields(), createdAt: Date.now(), createdBy: currentAccount().email ?? '',
      ...(seedVeoSlug ? {veoSlug: seedVeoSlug} : {}),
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
  commitAll(ops.concat(seedOps(true)));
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

/** Veo's markers with their time corrected in Confirm. */
export function pushVeoTimes(){ pushMatch({veoTimes: state.veoTimes}); }

/** The extension's calibration and H1 attack, for everyone on the recording. */
export function pushCamera(){ pushMatch({camera: state.camera}); }

/** The imported match card (or null, taken off). */
export function pushCard(){ pushMatch({card: state.card}); }

export function pushTeams(){ pushMatch({team: state.team, opp: state.opp}); }

export function pushDate(){ pushMatch({date: state.date}); }
export function pushTime(){ pushMatch({time: state.time}); }

export function pushSummary(){ pushMatch({summary: state.summary}); }
export function pushObservations(){ pushMatch({observations: state.observations, observationsTouched: state.observationsTouched}); }

/** How far this person has got on each pass, as their entry on the match. */
export function pushProgress(){ pushMatch({progress: true}); }

export function pushClock(){ pushMatch({clock: sharedClock()}); }

/** Settings kept on this device: to its other windows only. */
export function pushSettings(){ pushMatch({genInDeck: state.genInDeck}); }

/** The match's workflow (workflow.ts), for everyone on it. */
export function pushWorkflow(){ pushMatch({workflow: state.workflow, custom: state.custom}); }

/* ---- the host's writes to Firestore ---- */

const mapPatches = new Map<string, ReturnType<typeof setTimeout>>();

/* Typed fields (the names, the summary, the observations) are written a
   moment after the last key. Until that write has reached Firestore, a
   match-doc snapshot (anyone's progress, another field) would put the old
   value back here, and the timer would then write it: so a field is held
   (`heldField`) from the op until its write settles, and applyMatch leaves
   it alone. The timer belongs to the match it was set on. */
const typed = new Map<string, {timer: ReturnType<typeof setTimeout>; run: () => void}>();
const inFlight = new Map<string, number>();
let writeGen = 0;
const heldField = (group: string) => typed.has(group) || (inFlight.get(group) ?? 0) > 0;
function writeLater(group: string, ms: number, fields: () => Record<string, unknown> | null){
  clearTimeout(typed.get(group)?.timer);
  const run = () => {
    typed.delete(group);
    const f = matchId && db ? fields() : null;
    if(!f) return;
    const gen = writeGen;
    inFlight.set(group, (inFlight.get(group) ?? 0) + 1);
    const p = updateDoc(matchRef(), f);
    write(p);
    p.catch(() => {}).finally(() => { if(gen === writeGen) inFlight.set(group, Math.max(0, (inFlight.get(group) ?? 1) - 1)); });
  };
  typed.set(group, {timer: setTimeout(run, ms), run});
}
/** Leaving the match: what's still to write goes now, to this match, and
    nothing is left to land on the next one. */
function flushWrites(){
  for(const {timer, run} of [...typed.values()]){ clearTimeout(timer); run(); }
  typed.clear();
  inFlight.clear();
  writeGen++;
  mapPatches.forEach(t => clearTimeout(t));
  mapPatches.clear();
  clearTimeout(progressTimer);
  progressTimer = undefined;
  progressDirty = false;
}

/** A change made in this session, on its way to the shared match. */
export function forwardOp(op: LocalOp){
  if(!matchId) return;
  if(op.k !== 'match' || Object.keys(op.f).some(k => k !== 'genInDeck' && k !== 'progress')) touch();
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
      if(f.camera) now.camera = state.camera;
      if(f.dismissed || f.accepted){ now.dismissed = state.dismissed; now.accepted = state.accepted; }
      if(f.clock) now.clock = sharedClock();
      if(Object.keys(now).length) write(updateDoc(matchRef(), now));
      // On its own, so a match whose rules predate it keeps everything else.
      if('card' in f) write(updateDoc(matchRef(), {card: state.card ?? deleteField()}));
      if('veoTimes' in f) write(updateDoc(matchRef(), {veoTimes: state.veoTimes}));
      if('date' in f) write(updateDoc(matchRef(), {date: state.date}));
      if('time' in f) write(updateDoc(matchRef(), {time: state.time}));
      if('sport' in f) write(updateDoc(matchRef(), {sport: state.sport}));
      if('workflow' in f) write(updateDoc(matchRef(), {workflow: state.workflow, custom: state.custom ?? deleteField()}));
      if(f.progress) writeProgress();
      if('summary' in f){
        writeLater('summary', 500, () => ({summary: state.summary}));
      }
      if('team' in f || 'opp' in f){
        writeLater('team', 400, () => ({team: state.team, opp: state.opp}));
      }
      // Only the sections that changed, so two people editing different
      // sections don't undo each other.
      if('observations' in f || 'observationsTouched' in f){
        writeLater('obs', 500, () => {
          const patch: Record<string, unknown> = {observationsTouched: state.observationsTouched};
          if(state.observationsTouched){
            for(const k of observationKeys()){
              const now = state.observations[k] ?? [];
              if(now.join('\n') !== (lastObs[k] ?? []).join('\n')) patch['observations.'+k] = now;
            }
          }
          return patch;
        });
      }
      return;
    }
  }
}

/* This person's progress: their own entry (`progress.<email>`), so two
   people never write the same field, at most every 20 s while it moves.
   It never goes back: what their other devices have reached is kept. */
let progressTimer: ReturnType<typeof setTimeout> | undefined;
let progressDirty = false;
function writeProgress(){
  progressDirty = true;
  if(progressTimer) return;
  const email = currentAccount().email;
  if(!email || !matchId) return;
  progressDirty = false;
  const mine = {...state.teamProgress[email]};
  for(const [v, t] of Object.entries(state.progress) as [View, number][]) mine[v] = Math.max(mine[v] ?? 0, t);
  write(updateDoc(matchRef(), new FieldPath('progress', email), mine));
  progressTimer = setTimeout(() => { progressTimer = undefined; if(progressDirty) writeProgress(); }, 20_000);
}

/* The match list's "last tagged": at most one write a minute, not one
   per tag. */
let touchTimer: ReturnType<typeof setTimeout> | undefined;
function touch(){
  if(touchTimer) return;
  const id = matchId;
  touchTimer = setTimeout(() => {
    touchTimer = undefined;
    if(matchId === id && db) write(updateDoc(matchRef(), {updatedAt: Date.now()}));
  }, 60_000);
}

/* ---------------------------------------------------------------
   UPLOADING A SAVED MATCH
   The extension's saves in this browser, one per recording, put on the
   club (ext/content.ts uploadSaves), so nothing is left behind only here.
   Separate from the match being followed: written once, not listened to.
---------------------------------------------------------------- */

/** A saved match (an autosave, untrusted like a file) to the club as `id`.
    A new match is created from it. One there already gets its camera if
    it has none, and, unless the save was a copy of it (`copy`), whatever
    events, marks and maps it lacks: added by id, never overwriting. */
export async function uploadSaved(id: string, raw: Record<string, unknown>, veoSlug: string, camera: CameraSetup, copy: boolean): Promise<'created' | 'merged' | 'same'> {
  const d = await firestore();
  const ref = doc(d, 'matches', id);
  const list = <T>(v: unknown, clean: (x: unknown) => T | null) => Array.isArray(v) ? v.map(x => clean(x)).filter((x): x is T => !!x) : [];
  const events = list(raw.events, x => cleanEvent(x)), marks = list(raw.marks, x => cleanMark(x)), maps = list(raw.maps, x => cleanMap(x));
  const ops: Op[] = [];
  const base = Date.now() - events.length;
  const putAll = (have: Set<string>) => {
    events.forEach((e, i) => { if(!have.has(e.id)) ops.push(b => b.set(doc(ref, 'events', e.id), {...e, at: base + i})); });
    marks.forEach(m => { if(!have.has(m.id)) ops.push(b => b.set(doc(ref, 'marks', m.id), m)); });
    maps.forEach((m, i) => {
      if(have.has(m.id)) return;
      ops.push(b => b.set(doc(ref, 'maps', m.id), {name: m.name, inDeck: m.inDeck !== false, order: i}));
      m.items.forEach((it, j) => ops.push(b => b.set(doc(ref, 'mapItems', it.id), {...it, mapId: m.id, at: base + j})));
    });
  };
  const existing = await getDoc(ref);
  let result: 'created' | 'merged' | 'same' = 'same';
  if(!existing.exists()){
    const saved = Date.parse(String(raw.savedAt ?? '')) || Date.now();
    const str = (v: unknown) => typeof v === 'string' ? v.slice(0, 80) : '';
    ops.push(b => b.set(ref, {
      format: str(raw.format), version: Number(raw.version) || 0, createdAt: saved, updatedAt: saved,
      team: str(raw.team), opp: str(raw.opp), squad: cleanSquad(raw.squad), dismissed: cleanIds(raw.dismissed), accepted: cleanIds(raw.accepted),
      createdBy: currentAccount().email ?? '', veoSlug, camera,
      ...(Object.keys(cleanVeoTimes(raw.veoTimes)).length ? {veoTimes: cleanVeoTimes(raw.veoTimes)} : {}),
      ...(cleanSummary(raw.summary) ? {summary: cleanSummary(raw.summary)} : {}),
      ...(cleanDate(raw.date) ? {date: cleanDate(raw.date)} : {}),
      ...(cleanSport(raw.sport) !== DEFAULT_SPORT ? {sport: cleanSport(raw.sport)} : {}),
      ...(cleanTime(raw.time) ? {time: cleanTime(raw.time)} : {}),
    }));
    putAll(new Set());
    result = 'created';
  } else {
    if(!existing.get('camera') && (camera.cal || camera.attack)){ ops.push(b => b.update(ref, {camera})); result = 'merged'; }
    if(!copy){
      const have = new Set<string>();
      for(const name of ['events', 'marks', 'maps']) (await getDocs(collection(ref, name))).docs.forEach(x => have.add(x.id));
      const before = ops.length;
      putAll(have);
      if(ops.length > before) result = 'merged';
    }
  }
  for(let i = 0; i < ops.length; i += 450){
    const b = writeBatch(d);
    ops.slice(i, i + 450).forEach(op => op(b));
    await b.commit();
  }
  // Its workflow on its own, so a project whose rules predate it still takes the rest.
  const wf = cleanWorkflow(raw.workflow);
  if(result === 'created' && wf) write(updateDoc(ref, {workflow: wf, ...(cleanCapture(raw.custom) ? {custom: cleanCapture(raw.custom)} : {})}));
  return result;
}

/* ---------------------------------------------------------------
   THE CLUB'S MATCHES
---------------------------------------------------------------- */

export interface MatchSummary { id: string; team: string; opp: string; date: string; time: string; createdAt: number; updatedAt: number; createdBy: string; veoSlug: string;
  /** Its sport as stored (missing: the default; unknown kept as given). */
  sport: string }

/** The club's matches, newest first, as they change. By createdAt, which
    every match has (updatedAt came later). */
export function watchMatches(onList: (list: MatchSummary[]) => void, onError: (code: string) => void): () => void {
  let off: Unsubscribe | null = null, done = false;
  firestore().then(d => {
    if(done) return;
    off = onSnapshot(query(collection(d, 'matches'), orderBy('createdAt', 'desc'), limit(200)), s => {
      const str = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '';
      onList(s.docs.map(x => {
        const createdAt = Number(x.get('createdAt')) || 0;
        return {id: x.id, team: str(x.get('team'), 80), opp: str(x.get('opp'), 80), date: cleanDate(x.get('date')), time: cleanTime(x.get('time')), createdAt,
          updatedAt: Number(x.get('updatedAt')) || createdAt, createdBy: str(x.get('createdBy'), 120), veoSlug: str(x.get('veoSlug'), 120), sport: matchSport(x.get('sport'))};
      }));
    }, e => onError((e as {code?: string}).code || 'error'));
  }).catch(e => onError((e as {code?: string})?.code || 'error'));
  return () => { done = true; off?.(); };
}

/* ---------------------------------------------------------------
   STATUS
---------------------------------------------------------------- */

type Status = ShareStatus;
let status: Status = 'off';
const meta = new Map<string, SnapshotMetadata>();
let reachedServer = false;

/* Which parts of the match the server has answered for since joining. */
const fromServer = new Set<string>();
const PARTS = ['match', 'events', 'marks', 'maps', 'mapItems'];

/** The whole match is here: every part has come from the server at least
    once. Until then `state` holds what's cached, which (with the
    extension's memory cache, on joining) can be only this device's own
    pending writes. Rules that write from the match (the suggestions, the
    halves) must wait, or they rewrite it from a fraction of it. Always
    true when not sharing. */
export const matchLoaded = () => !matchId || PARTS.every(p => fromServer.has(p));

/** Some of this device's writes haven't reached the server yet (offline,
    or on their way). The extension's Firestore cache is in memory, so the
    autosave says so (persistence.ts `unsent`): reopened, its tags are
    brought to the match again rather than taken as already there. */
export const unsentWrites = () => !!matchId && [...meta.values()].some(m => m.hasPendingWrites);

function track(name: string, m: SnapshotMetadata){
  meta.set(name, m);
  if(!m.fromCache){ reachedServer = true; fromServer.add(name); }
  if(status === 'error') return;
  const all = [...meta.values()];
  setStatus(all.some(x => x.fromCache) ? (reachedServer ? 'offline' : 'connecting')
    : all.some(x => x.hasPendingWrites) ? 'saving' : 'live');
}

function onListenError(e: Error){ setStatus('error', (e as {code?: string}).code); }

/* In the session's state, so every window of it shows the share bar. */
function setStatus(s: Status, code?: string){
  if(s === 'off' || s === 'connecting'){ meta.clear(); reachedServer = false; fromServer.clear(); heldDoc = null; }
  status = s;
  const next = {code: matchId, status: s, error: code || ''};
  if(JSON.stringify(next) === JSON.stringify(state.share)) return;
  state.share = next;
  changed();
}

export const SHARE_LABELS: Record<Status, [string, string]> = {
  off: ['', ''],
  connecting: ['Connecting…', 'wait'],
  live: ['Saved · live', 'ok'],
  saving: ['Saving…', 'wait'],
  offline: ['Offline · tags will save when the signal is back', 'wait'],
  error: ['Saving problem', 'bad'],
};

export function flashShareMsg(text: string, isError?: boolean){
  flash('share', text, !!isError, 4000);
}
