import { $, $$, $input, setRoot } from './dom';
import { resetState, state } from './state';
import type { Half, KickOutcomeKey, TimeSource } from './types';
import { paintClock, resetClock, seekVideo, setTimeSource, syncClockFromField, toggleClock } from './clock';
import {
  discardSaved, localStorageAdapter, offerResume, openMatchFile, resumeSaved, saveMatchFile,
  setStorage, type StorageAdapter,
} from './persistence';
import {
  buildTagButtons, dismissKick, logArg, removeEvent, resolveKick,
  paintTagMode, setHalf, setTab, setTagMode, setTeams, setWorkflow, startKick, undoLast,
} from './tagging';
import {
  openReview, reviewAttr, reviewDelete, reviewNext, reviewOpenEvent, reviewOutcome, reviewReplay, reviewRetime, reviewSuggest, reviewAcceptAll, reviewAccept, setupReview,
} from './review';
import { render } from './render';
import { removeMark, toggleBall, toggleMatchClock } from './track';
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
import { newId, validId } from './ids';
import {
  flashShareMsg, isSharing, joinSharing, sharedCode, startSharing, stopSharing,
} from './sync/sync';
import { command, connect, isHost, onCommand, promote, requestSync, type Role } from './session/link';
import type { Bus } from './session/bus';
import { setEditing } from './flash';
import { openWindow } from './session/web';

/* Every clickable element carries data-action (and data-arg where the
   original inline handler took an argument); one listener dispatches. */
type Action = (arg: string, el: HTMLElement) => void;

const actions: Record<string, Action> = {
  setHalf: arg => setHalf(arg === 'all' ? 'all' : (Number(arg) as Half)),
  resumeSaved, discardSaved,
  toggleClock, resetClock,
  setTab: (arg, el) => setTab(arg, el),
  log: arg => logArg(arg),
  startKick, dismissKick, undoLast,
  setTagMode: arg => setTagMode(arg === 'detailed' ? 'detailed' : 'quick'),
  setWorkflow: arg => setWorkflow(arg === 'reduced' ? 'reduced' : 'full'),
  resolveKick: arg => resolveKick(arg as KickOutcomeKey),
  removeEvent: arg => removeEvent(arg),
  editEvent: arg => {
    openReview(arg);
    setTab('review', $$('.tab[data-arg="review"]')[0]);
  },
  // The row's event: an unopened row in Review answers for itself.
  reviewOutcome: (arg, el) => reviewOutcome(arg, el.closest<HTMLElement>('.rv-item')?.dataset.id),
  reviewAttr: (arg, el) => reviewAttr(arg, el.closest<HTMLElement>('.rv-item')?.dataset.id),
  reviewOpen: arg => reviewOpenEvent(arg),
  // Pass 1 toggles. Live, the clock is the match clock itself, so only the
  // ball's live / dead is marked; the extension adds position and clock.
  trackBall: () => { toggleBall(); },
  trackClock: () => { toggleMatchClock(); },
  removeMark: arg => removeMark(arg),
  seekMark: arg => {
    const m = state.marks.find(x => x.id === arg);
    if(m) seekVideo(m.t - 1);
  },
  reviewDelete, reviewReplay, reviewNext, reviewRetime, reviewSuggest, reviewAcceptAll,
  reviewAccept: (_, el) => reviewAccept(el.closest<HTMLElement>('.rv-item')?.dataset.id),
  seekEvent: arg => {
    const e = state.events.find(ev => ev.id === arg);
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
  newWindow: () => openWindow(),
};

export interface MountOptions {
  root: Document | ShadowRoot;
  timeSource?: TimeSource;
  storage?: StorageAdapter;
  extraActions?: Record<string, Action>;
  /** The id a newly shared match gets (the Veo extension uses the recording). */
  shareId?: () => string;
  /** Told when this device starts or stops following a shared match. */
  onShareChange?: (id: string | null) => void;
  /** This person's other windows on the match, and this one's part. A
      follower with no host to answer becomes the host. */
  session?: {bus: Bus; role: Role};
}

/* Share / join / stop. Kept here rather than in actions{} because they
   need the mount options. */
function shareActions(opts: MountOptions): Record<string, Action> {
  const told = () => opts.onShareChange?.(sharedCode());
  /* Firestore is the host window's: the buttons in any window run there. */
  onCommand('shareLive', () => { startSharing((opts.shareId ?? newId)()).then(told); });
  onCommand('joinShared', (code: string) => { joinSharing(code).then(r => { if(r === 'joined') told(); }); });
  onCommand('stopSharing', () => { stopSharing(); told(); render(); });
  return {
    shareLive: () => command('shareLive'),
    joinShared: () => {
      const code = validId($input('shareCode').value.trim());
      if(!code){ flashShareMsg('Type the match code you were given', true); return; }
      if(state.events.length && !confirm('Joining replaces what is tagged on this device with the shared match. Carry on?')) return;
      $input('shareCode').value = '';
      command('joinShared', code);
    },
    copyShareCode: () => {
      const code = sharedCode();
      if(!code) return;
      navigator.clipboard.writeText(code)
        .then(() => flashShareMsg('Code copied'))
        .catch(() => flashShareMsg('Code: '+code));
    },
    stopSharing: () => {
      if(!confirm('Stop following the shared match? What is tagged stays on this device, but new tags won\'t be shared.')) return;
      command('stopSharing');
    },
  };
}

/** Wire the app to markup already in `root` and start it from a blank
    match (or whatever the storage adapter hands back). */
export async function mountApp(opts: MountOptions){
  if(isHost() && isSharing()) stopSharing();
  resetState();
  setRoot(opts.root);
  setTimeSource(opts.timeSource ?? null);
  setStorage(opts.storage ?? localStorageAdapter);
  const all: Record<string, Action> = {...actions, ...shareActions(opts), ...opts.extraActions};
  const root = opts.root;

  root.addEventListener('click', ev => {
    const el = ((ev as MouseEvent).target as Element).closest<HTMLElement>('[data-action]');
    if(!el) return;
    const fn = all[el.dataset.action!];
    if(fn) fn(el.dataset.arg ?? '', el);
  });

  const names = () => setTeams($input('teamName').value, $input('oppName').value);
  for(const [id, key] of [['teamName', 'team'], ['oppName', 'opp']]){
    $input(id).addEventListener('input', names);
    $input(id).addEventListener('focus', () => setEditing(key, true));
    $input(id).addEventListener('blur', () => setEditing(key, false));
  }
  $input('matchTime').addEventListener('change', syncClockFromField);
  $input('mapNameInput').addEventListener('input', ev => renameMap((ev.target as HTMLInputElement).value));
  $input('mapInDeck').addEventListener('change', ev => setMapInDeck((ev.target as HTMLInputElement).checked));
  $input('matchFileInput').addEventListener('change', openMatchFile);
  for(const [id, key] of [['obsDefence', 'defence'], ['obsAttack', 'attack'], ['obsSetpiece', 'setpiece'], ['obsKicking', 'kicking']]){
    $(id).addEventListener('input', onObsEdit);
    $(id).addEventListener('focus', () => setEditing('obs-'+key, true));
    $(id).addEventListener('blur', () => setEditing('obs-'+key, false));
  }

  buildTagButtons();
  setupReview();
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

  // A window joining the session takes the match from the host; the
  // host (or a window finding none) starts from the autosave.
  if(opts.session) connect(opts.session.bus, opts.session.role);
  const synced = opts.session?.role === 'follower' && await requestSync();
  if(!synced){
    promote();
    await offerResume();
  }
  paintTagMode();
  paintClock();
  render();
  refreshObservationsIfUntouched();
}
