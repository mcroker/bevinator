/* Starting the app in a window: a blank match, the time source and
   autosave for this build, and this window's place in the session. The
   views (ui/) are mounted separately, by each build's entry. */

import { activateSport, pageSport } from './sports';
import { resetState, state } from './state';
import { changed } from './store';
import type { TimeSource } from './types';
import { setTimeSource } from './clock';
import { applySnapshot, localStorageAdapter, offerResume, resumeSaved, setStorage, type StorageAdapter } from './persistence';
import { toggleClock } from './clock';
import { keepTagMode } from './tagging';
import { defaultMaps } from './maps/tools';
import { refreshObservationsIfUntouched } from './observations';
import { newId } from './ids';
import { isSharing, joinSharing, sharedCode, startSharing, stopSharing } from './sync/sync';
import { connect, isHost, onCommand, promote, requestSync, type Role } from './session/link';
import type { Bus } from './session/bus';
import { startUsage } from './usage';

export interface StartOptions {
  timeSource?: TimeSource;
  storage?: StorageAdapter;
  /** Told when this device starts or stops following a shared match. */
  onShareChange?: (id: string | null) => void;
  /** This person's other windows on the match, and this one's part. A
      follower with no host to answer becomes the host, unless another
      window holds the host's lock (`lockHeld`, the web's Web Lock): then
      it asks again until the host answers, or the lock passes to it. */
  session?: {bus: Bus; role: Role; lockHeld?: boolean};
  /** A window that can never be the host (detached from the Veo tab):
      with no host to answer, it doesn't start at all. */
  followOnly?: boolean;
}

/* Firestore is the host window's: the share buttons in any window run
   there (ui/Top.tsx ShareBar). */
function shareCommands(opts: StartOptions){
  const told = () => opts.onShareChange?.(sharedCode());
  onCommand('joinShared', (code: string) => { joinSharing(code).then(r => { if(r === 'joined') told(); }); });
  onCommand('stopSharing', () => { stopSharing(); told(); changed(); });
  /* The web build's club matches (ui/Matches.tsx). */
  onCommand('newMatch', () => {
    if(state.clockRunning) toggleClock();
    // A new match is this page's sport (the web's Home chooses it, reloading).
    applySnapshot({events: [], sport: pageSport()});
    state.resumeText = null;
    state.storageArmed = true;
    startSharing(newId()).then(told);
  });
  // The match this device had before club saving, now one of the club's.
  onCommand('uploadLocal', () => { resumeSaved(); startSharing(newId()).then(told); });
  // What this window holds (a match file just opened), as a new club match.
  onCommand('uploadCurrent', () => { state.resumeText = null; state.storageArmed = true; startSharing(newId()).then(told); });
  // Back to the list. The autosave keeps the match as it was left (with
  // its id), rather than following whatever is shown next.
  onCommand('leaveMatch', () => { stopSharing(); state.storageArmed = false; told(); changed(); });
}

/** Start from a blank match: then the host's (a window joining the
    session), or whatever the storage adapter hands back. */
export async function startApp(opts: StartOptions): Promise<boolean> {
  await activateSport();
  if(isHost() && isSharing()) stopSharing();
  resetState();
  setTimeSource(opts.timeSource ?? null);
  setStorage(opts.storage ?? localStorageAdapter);
  shareCommands(opts);
  startUsage();
  state.maps = defaultMaps();
  state.activeMapId = state.maps[0].id;

  if(opts.session) connect(opts.session.bus, opts.session.role);
  let synced = opts.session?.role === 'follower' && await requestSync(opts.followOnly ? 3000 : 600);
  // The host is there but still starting (its first hello went unheard):
  // two hosts would both autosave and both write to the club.
  while(!synced && opts.session?.lockHeld && !isHost()) synced = await requestSync(1000);
  if(!synced && opts.followOnly) return false;
  if(!synced){
    promote();
    await offerResume();
  }
  keepTagMode();
  refreshObservationsIfUntouched();
  changed();
  return !!synced;
}
