import { oppName, state, teamName } from './state';
import { changed, subscribe } from './store';
import { FILE_FORMAT, FILE_FORMATS_ACCEPTED, FILE_VERSION, STORAGE_KEY } from './constants';
import type { PitchMap, Snapshot, TagEvent, TrackMark } from './types';
import { cleanCamera, cleanCard, cleanEvent, cleanGenInDeck, cleanIds, cleanLines, cleanMap, cleanMark, cleanName, cleanProgress, cleanSquad, cleanSummary, cleanVeoTimes, cleanDate, cleanTime, cleanPeriod } from './sanitize';
import { DEFAULT_SPORT, isPageSport, knownSport, matchSport, pageSport, SPORTS, type SportKey } from './sports';
import { validId } from './ids';
import { toggleClock } from './clock';
import { keepTagMode, setHalf } from './tagging';
import { defaultMaps } from './maps/tools';
import { readWorkflow } from './workflow';
import { observationKeys } from './observations';
import { isSharing, sharedCode, unsentWrites } from './sync/sync';
import { isHost, publish, syncAll } from './session/link';
import { flash } from './flash';

/* ---------------------------------------------------------------
   STATE
---------------------------------------------------------------- */

export function snapshot(): Snapshot {
  return {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    savedAt: new Date().toISOString(),
    team: teamName() || '',
    opp: oppName() || '',
    date: state.date,
    sport: state.sport,
    time: state.time,
    currentHalf: state.currentHalf,
    pendingKickId: state.pendingKickId,
    clockSeconds: state.clockSeconds,
    events: state.events,
    marks: state.marks,
    maps: state.maps,
    activeMapId: state.activeMapId,
    observations: state.observations,
    observationsTouched: state.observationsTouched,
    tagMode: state.tagMode,
    workflow: state.workflow,
    custom: state.custom,
    genInDeck: state.genInDeck,
    squad: state.squad,
    dismissed: state.dismissed,
    accepted: state.accepted,
    veoTimes: state.veoTimes,
    camera: state.camera,
    card: state.card,
    summary: state.summary,
    progress: state.progress,
  };
}

/** Loaded from localStorage or a file someone picked, so trust nothing. */
export function applySnapshot(st: Partial<Snapshot>): boolean {
  // The sport first: its catalogue is what the events are read against, so
  // a match of another sport isn't read here at all (the page reloads into it).
  if(!isPageSport(st.sport)) return false;
  state.sport = pageSport() as SportKey;
  // Files before v13 numbered their events, and before v14 the outcome was
  // part of the type; cleanEvent brings both up to date.
  state.events = Array.isArray(st.events) ? st.events.map(e => cleanEvent(e)).filter((e): e is TagEvent => !!e) : [];
  state.pendingKickId = validId(st.pendingKickId);
  if(!state.events.some(e => e.id === state.pendingKickId)) state.pendingKickId = null;
  state.marks = Array.isArray(st.marks) ? st.marks.map(m => cleanMark(m)).filter((m): m is TrackMark => !!m) : [];
  state.myEventIds = [];
  state.myMarkIds = [];
  state.myMapItemIds = [];
  state.clockSeconds = typeof st.clockSeconds === 'number' && st.clockSeconds > 0 ? st.clockSeconds : 0;
  state.team = cleanName(st.team);
  state.opp = cleanName(st.opp);
  setHalf(st.currentHalf === 'all' ? 'all' : cleanPeriod(st.currentHalf) ?? 1, true);
  state.tagMode = st.tagMode === 'detailed' ? 'detailed' : 'quick';
  ({workflow: state.workflow, custom: state.custom} = readWorkflow(st.workflow, st.custom, st.playerTypes));
  state.genInDeck = cleanGenInDeck(st.genInDeck);
  state.measureId = null;
  state.reviewId = null;
  keepTagMode();

  const maps = Array.isArray(st.maps) ? st.maps.map(m => cleanMap(m)).filter((m): m is PitchMap => !!m) : [];
  state.maps = maps.length ? maps : defaultMaps();
  state.activeMapId = state.maps.some(m => m.id === st.activeMapId) ? st.activeMapId! : state.maps[0].id;

  // The sport's sections, each cleaned; anything else in the file is dropped.
  const obs = (st.observations && typeof st.observations === 'object' ? st.observations : {}) as Record<string, unknown>;
  state.observations = Object.fromEntries(observationKeys().map(k => [k, cleanLines(obs[k])]));
  state.observationsTouched = !!st.observationsTouched;
  state.squad = cleanSquad(st.squad);
  state.camera = cleanCamera(st.camera);
  state.card = cleanCard(st.card);
  state.dismissed = cleanIds(st.dismissed);
  state.accepted = cleanIds(st.accepted);
  state.veoTimes = cleanVeoTimes(st.veoTimes);
  state.summary = cleanSummary(st.summary);
  state.date = cleanDate(st.date);
  state.time = cleanTime(st.time);
  state.progress = cleanProgress(st.progress);
  changed();
  return true;
}

/* Where the autosave lives. The web build keeps one match in localStorage;
   the Veo extension keeps one per recording in extension storage and
   reloads it without asking. */
export interface StorageAdapter {
  load(): Promise<string | null>;
  save(json: string): void;
  clear(): void;
  autoResume?: boolean;
}

export const localStorageAdapter: StorageAdapter = {
  load: async () => localStorage.getItem(STORAGE_KEY),
  save: json => localStorage.setItem(STORAGE_KEY, json),
  clear: () => localStorage.removeItem(STORAGE_KEY),
};

let storage: StorageAdapter = localStorageAdapter;

export function setStorage(s: StorageAdapter){ storage = s; }

export function saveState(){
  if(!state.storageArmed || !isHost()) return;
  try{
    // matchId: the club match it's a copy of, so it isn't offered for upload.
    // unsent: some of it hadn't reached the club yet (sync.ts unsentWrites).
    storage.save(JSON.stringify({...snapshot(), matchId: sharedCode(), ...(unsentWrites() ? {unsent: true} : {})}));
  }catch(e){ /* private browsing or storage full — the tool still works, it just won't remember */ }
}

type SavedSnapshot = Partial<Snapshot> & { events: Snapshot['events']; matchId?: string | null; unsent?: boolean };

async function readSaved(): Promise<SavedSnapshot | null> {
  try{
    const raw = await storage.load();
    if(!raw) return null;
    const st = JSON.parse(raw);
    if(!st || !Array.isArray(st.events)) return null;
    // A per-recording save is worth restoring even before the first tag
    // (names, maps); a lone browser save only when there is something in it.
    return (st.events.length || storage.autoResume) ? st : null;
  }catch(e){ return null; }
}

let savedState: SavedSnapshot | null = null;

export async function offerResume(){
  savedState = await readSaved();
  if(!savedState){
    state.storageArmed = true;
    return;
  }
  if(storage.autoResume){
    // Of another sport, the page reloads into it: nothing is armed here.
    if(!applySnapshot(savedState)) return;
    state.storageArmed = true;
    return;
  }
  // A copy of a club match: it's in the club already, so nothing to ask.
  // The save stays unarmed until a match is opened.
  if(savedState.matchId) return;
  const when = new Date(savedState.savedAt || '');
  const stamp = isNaN(when.getTime()) ? 'earlier' : when.toLocaleString('en-GB', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
  const who = (savedState.team || 'Team')+' v '+(savedState.opp || 'Opposition');
  state.resumeText = 'A tagged match is still here — '+who+', '+savedState.events.length+' event'+(savedState.events.length===1?'':'s')+', last saved '+stamp+'.';
  changed();
}

/** The club match the autosave was a copy of, if it was one. */
export const savedMatchId = () => savedState?.matchId ?? null;

/** The autosave had changes the club match hadn't got when it was last saved. */
export const savedUnsent = () => savedState?.unsent === true;

export function resumeSaved(){
  if(savedState && !applySnapshot(savedState)) return;
  state.resumeText = null;
  state.storageArmed = true;
  // The other windows opened while this one was asking: they get it too.
  syncAll();
  changed();
}

export function discardSaved(){
  state.resumeText = null;
  state.storageArmed = true;
  try{ storage.clear(); }catch(e){}
  changed();
}

/* The autosave follows every change, from the host window only. */
subscribe(saveState);

/* ---------------------------------------------------------------
   MATCH FILE
---------------------------------------------------------------- */

function fileStamp(){
  const d = new Date();
  return String(d.getFullYear()).slice(2)+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
}

export function saveMatchFile(){
  const team = (teamName() || 'Team').replace(/[^a-zA-Z0-9]+/g,'-');
  const opp = (oppName() || 'Opposition').replace(/[^a-zA-Z0-9]+/g,'-');
  const blob = new Blob([JSON.stringify(snapshot(), null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = team+'-v-'+opp+'-'+fileStamp()+'.json';
  a.click();
  URL.revokeObjectURL(url);
  flashFileMsg('Match file saved ✓');
}

export function openMatchFile(ev: Event){
  const input = ev.target as HTMLInputElement;
  const file = input.files && input.files[0];
  if(file) openMatchFileFrom(file, () => { input.value = ''; });
}

/** `loaded`: after a good file has replaced the match (not on a bad one). */
export function openMatchFileFrom(file: File, done: () => void = () => {}, loaded?: () => void){
  const input = {set value(_: string){ done(); }};
  const reader = new FileReader();
  reader.onload = () => {
    let st;
    try{ st = JSON.parse(reader.result as string); }
    catch(e){ flashFileMsg('That file could not be read', true); input.value=''; return; }
    if(!st || FILE_FORMATS_ACCEPTED.indexOf(st.format) === -1 || !Array.isArray(st.events)){
      flashFileMsg('That is not a match file', true);
      input.value='';
      return;
    }
    // Read only on a page of its sport (each sport's catalogue reads its own events).
    const of = matchSport(st.sport);
    if(of !== pageSport()){
      flashFileMsg('That file is a '+(knownSport(of) ? SPORTS[knownSport(of)!].name : of)+' match: open it from a '+SPORTS[knownSport(of) ?? DEFAULT_SPORT].name+' page', true);
      input.value='';
      return;
    }
    if(isSharing() && !confirm('This match is shared. Opening the file replaces it for everyone tagging it. Carry on?')){
      input.value='';
      return;
    }
    if(state.clockRunning) toggleClock();
    applySnapshot(st);
    // The whole match, to the other windows (and, from the host, to everyone sharing it).
    publish({k: 'replace', snap: snapshot()});
    changed();
    flashFileMsg('Loaded '+st.events.length+' events ✓');
    input.value='';
    loaded?.();
  };
  reader.readAsText(file);
}

function flashFileMsg(text: string, isError?: boolean){
  flash('file', text, !!isError);
}
