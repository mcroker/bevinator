import { $, $input, setRoot } from './dom';
import { resetState, state } from './state';
import type { EventType, Half, KickOutcomeKey, TimeSource } from './types';
import { paintClock, resetClock, seekVideo, setTimeSource, syncClockFromField, toggleClock } from './clock';
import {
  discardSaved, localStorageAdapter, offerResume, openMatchFile, resumeSaved, saveMatchFile,
  setStorage, type StorageAdapter,
} from './persistence';
import {
  dismissKick, log, onMetaChange, removeEvent, resolveKick, scoreTry,
  setHalf, setTab, startKick, undoLast,
} from './tagging';
import { render } from './render';
import { copyExport, downloadExport } from './textExport';
import { defaultMaps } from './maps/tools';
import { drawPitch } from './maps/pitch';
import {
  buildToolPalette, clearMap, onPitchDown, onPitchLeave, onPitchUp,
  setMapColour, setMapTool, undoMapItem,
} from './maps/interaction';
import { addMap, deleteMap, paintMapChips, renameMap, selectMap, setMapInDeck } from './maps/list';
import { onObsEdit, refreshObservationsIfUntouched, regenerateObservations } from './observations';
import { exportDeck } from './deck';

/* Every clickable element carries data-action (and data-arg where the
   original inline handler took an argument); one listener dispatches. */
type Action = (arg: string, el: HTMLElement) => void;

const actions: Record<string, Action> = {
  setHalf: arg => setHalf(arg === 'all' ? 'all' : (Number(arg) as Half)),
  resumeSaved, discardSaved,
  toggleClock, resetClock,
  setTab: (arg, el) => setTab(arg, el),
  log: arg => log(arg as EventType),
  scoreTry, startKick, dismissKick, undoLast,
  resolveKick: arg => resolveKick(arg as KickOutcomeKey),
  removeEvent: arg => removeEvent(Number(arg)),
  seekEvent: arg => {
    const e = state.events.find(ev => ev.id === Number(arg));
    // a few seconds early, so the lead-in to the moment is on screen
    if(e && e.videoTime != null) seekVideo(e.videoTime - 3);
  },
  setMapTool: arg => setMapTool(arg),
  setMapColour: arg => setMapColour(arg),
  selectMap: arg => selectMap(arg),
  addMap, deleteMap, undoMapItem, clearMap,
  regenerateObservations,
  exportDeck,
  saveMatchFile,
  pickMatchFile: () => $input('matchFileInput').click(),
  copyExport, downloadExport,
};

export interface MountOptions {
  root: Document | ShadowRoot;
  timeSource?: TimeSource;
  storage?: StorageAdapter;
  extraActions?: Record<string, Action>;
}

/** Wire the app to markup already in `root` and start it from a blank
    match (or whatever the storage adapter hands back). */
export async function mountApp(opts: MountOptions){
  resetState();
  setRoot(opts.root);
  setTimeSource(opts.timeSource ?? null);
  setStorage(opts.storage ?? localStorageAdapter);
  const all: Record<string, Action> = {...actions, ...opts.extraActions};
  const root = opts.root;

  root.addEventListener('click', ev => {
    const el = ((ev as MouseEvent).target as Element).closest<HTMLElement>('[data-action]');
    if(!el) return;
    const fn = all[el.dataset.action!];
    if(fn) fn(el.dataset.arg ?? '', el);
  });

  $input('teamName').addEventListener('input', onMetaChange);
  $input('oppName').addEventListener('input', onMetaChange);
  $input('matchTime').addEventListener('change', syncClockFromField);
  $input('mapNameInput').addEventListener('input', ev => renameMap((ev.target as HTMLInputElement).value));
  $input('mapInDeck').addEventListener('change', ev => setMapInDeck((ev.target as HTMLInputElement).checked));
  $input('matchFileInput').addEventListener('change', openMatchFile);
  ['obsDefence','obsAttack','obsSetpiece','obsKicking'].forEach(id => $(id).addEventListener('input', onObsEdit));

  buildToolPalette();
  $('pitchSvg').addEventListener('pointerdown', onPitchDown);
  $('pitchSvg').addEventListener('pointerup', onPitchUp);
  $('pitchSvg').addEventListener('pointerleave', onPitchLeave);

  if(!state.maps.length){
    state.maps = defaultMaps();
    state.activeMapId = state.maps[0].id;
  }
  paintMapChips();
  drawPitch();

  await offerResume();
  paintClock();
  render();
  refreshObservationsIfUntouched();
}
