import { $, $input, oppName, teamName } from './dom';
import { state } from './state';
import { FILE_FORMAT, FILE_FORMATS_ACCEPTED, FILE_VERSION, STORAGE_KEY } from './constants';
import type { PitchMap, Snapshot, TagEvent, TrackMark } from './types';
import { cleanEvent, cleanIds, cleanLines, cleanMap, cleanMark, cleanSquad } from './sanitize';
import { validId } from './ids';
import { paintClock, toggleClock } from './clock';
import { paintTagMode, setHalf } from './tagging';
import { render } from './render';
import { defaultMaps } from './maps/tools';
import { drawPitch } from './maps/pitch';
import { paintMapChips } from './maps/list';
import { paintObservations } from './observations';
import { isSharing, replaceShared } from './sync/sync';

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
    genInDeck: state.genInDeck,
    squad: state.squad,
    dismissed: state.dismissed,
    accepted: state.accepted,
    playerTypes: state.playerTypes
  };
}

/** Loaded from localStorage or a file someone picked, so trust nothing. */
export function applySnapshot(st: Partial<Snapshot>){
  // Files before v13 numbered their events, and before v14 the outcome was
  // part of the type; cleanEvent brings both up to date.
  state.events = Array.isArray(st.events) ? st.events.map(e => cleanEvent(e)).filter((e): e is TagEvent => !!e) : [];
  state.pendingKickId = validId(st.pendingKickId);
  if(!state.events.some(e => e.id === state.pendingKickId)) state.pendingKickId = null;
  state.marks = Array.isArray(st.marks) ? st.marks.map(m => cleanMark(m)).filter((m): m is TrackMark => !!m) : [];
  state.myEventIds = [];
  state.myMarkIds = [];
  state.myMapItemIds = [];
  state.clockSeconds = st.clockSeconds || 0;
  $input('teamName').value = typeof st.team === 'string' ? st.team : '';
  $input('oppName').value = typeof st.opp === 'string' ? st.opp : '';
  paintClock();
  setHalf(st.currentHalf === 'all' ? 'all' : (st.currentHalf || 1), true);
  $('kickOutcomeBox').style.display = state.pendingKickId ? 'block' : 'none';
  state.tagMode = st.tagMode === 'detailed' ? 'detailed' : 'quick';
  state.workflow = st.workflow === 'reduced' ? 'reduced' : 'full';
  state.genInDeck = {};
  if(st.genInDeck && typeof st.genInDeck === 'object') for(const [k, v] of Object.entries(st.genInDeck)) if(/^gen-[a-z]+$/.test(k)) state.genInDeck[k] = v !== false;
  state.measureId = state.openRuckId = null;
  state.reviewId = null;
  paintTagMode();

  const maps = Array.isArray(st.maps) ? st.maps.map(m => cleanMap(m)).filter((m): m is PitchMap => !!m) : [];
  state.maps = maps.length ? maps : defaultMaps();
  state.activeMapId = state.maps.some(m => m.id === st.activeMapId) ? st.activeMapId! : state.maps[0].id;
  paintMapChips();
  drawPitch();

  state.observations = st.observations && typeof st.observations === 'object'
    ? {
        defence:  cleanLines(st.observations.defence),
        attack:   cleanLines(st.observations.attack),
        setpiece: cleanLines(st.observations.setpiece),
        kicking:  cleanLines(st.observations.kicking)
      }
    : {defence:[], attack:[], setpiece:[], kicking:[]};
  state.observationsTouched = !!st.observationsTouched;
  state.squad = cleanSquad(st.squad);
  state.dismissed = cleanIds(st.dismissed);
  state.accepted = cleanIds(st.accepted);
  if(Array.isArray(st.playerTypes)) state.playerTypes = st.playerTypes.filter(t => typeof t === 'string' && /^[A-Za-z0-9]{1,40}$/.test(t));
  paintObservations();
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
  if(!state.storageArmed) return;
  try{
    storage.save(JSON.stringify(snapshot()));
  }catch(e){ /* private browsing or storage full — the tool still works, it just won't remember */ }
}

type SavedSnapshot = Partial<Snapshot> & { events: Snapshot['events'] };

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
    applySnapshot(savedState);
    state.storageArmed = true;
    return;
  }
  const when = new Date(savedState.savedAt || '');
  const stamp = isNaN(when.getTime()) ? 'earlier' : when.toLocaleString('en-GB', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
  const who = (savedState.team || 'Team')+' v '+(savedState.opp || 'Opposition');
  $('resumeText').textContent =
    'A tagged match is still here — '+who+', '+savedState.events.length+' event'+(savedState.events.length===1?'':'s')+', last saved '+stamp+'.';
  $('resumeNote').style.display = 'flex';
}

export function resumeSaved(){
  if(savedState) applySnapshot(savedState);
  $('resumeNote').style.display = 'none';
  state.storageArmed = true;
  render();
}

export function discardSaved(){
  $('resumeNote').style.display = 'none';
  state.storageArmed = true;
  try{ storage.clear(); }catch(e){}
  render();
}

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
  if(!file) return;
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
    if(isSharing() && !confirm('This match is shared. Opening the file replaces it for everyone tagging it. Carry on?')){
      input.value='';
      return;
    }
    if(state.clockRunning) toggleClock();
    applySnapshot(st);
    replaceShared();
    saveState();
    render();
    flashFileMsg('Loaded '+st.events.length+' events ✓');
    input.value='';
  };
  reader.readAsText(file);
}

function flashFileMsg(text: string, isError?: boolean){
  const el = $('fileMsg');
  el.textContent = text;
  el.style.color = isError ? 'var(--negative)' : 'var(--positive)';
  setTimeout(()=>{ el.textContent=''; }, 3000);
}
