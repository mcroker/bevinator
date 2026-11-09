/* The web build's windows. The first one opened is the host: it holds a
   Web Lock for as long as it's open. Any other window opened (the same
   file, from "New window") follows it, and waits for the lock; when the
   host closes, the lock passes to one of them, which takes over: it keeps
   the autosave from then on, and rejoins a shared match. */

import { state } from '../state';
import { changed } from '../store';
import { bothBus, broadcastBus, storageBus, type Bus } from './bus';
import { onHostLost, promote, wasHostArmed, wasSynced, type Role } from './link';
import { offerResume } from '../persistence';
import { joinSharing } from '../sync/sync';
import { WINDOWS } from '../windowDefs';

const LOCK = 'livetag-host';
const forever = () => new Promise<void>(() => {});

/** Whether this window is first, and so the host. Without Web Locks (an
    older browser, or a file:// page that can't use them) every window
    asks for a host and becomes one if none answers. */
async function claimHost(onTakeOver: () => void): Promise<Role | null> {
  const locks = (navigator as Navigator & {locks?: LockManager}).locks;
  if(!locks) return null;
  try{
    const first = await new Promise<boolean>((resolve, reject) => {
      locks.request(LOCK, {ifAvailable: true}, lock => {
        resolve(!!lock);
        return lock ? forever() : undefined;
      }).catch(reject);
    });
    if(!first) locks.request(LOCK, () => { onTakeOver(); return forever(); }).catch(() => {});
    return first ? 'host' : 'follower';
  }catch(e){ return null; }
}

/** This window's bus and part, before the app mounts. */
export async function webSession(): Promise<{bus: Bus; role: Role; lockHeld: boolean}> {
  // file:// pages may not reach each other over BroadcastChannel; the
  // storage event always does. Both, each message taken once.
  const bus = location.protocol === 'file:' ? bothBus(broadcastBus('livetag'), storageBus('livetag')) : broadcastBus('livetag');
  const role = await claimHost(takeOver);
  // No locks: if the host closes, the first follower to hear it takes over.
  onHostLost(() => { if(!('locks' in navigator)) takeOver(); });
  // A follower by the lock: another window is the host, however slow to answer.
  return {bus, role: role ?? 'follower', lockHeld: role === 'follower'};
}

function takeOver(){
  promote();
  // Still starting (a reload that beat the old page's lock): startApp
  // goes on to offer the autosave as usual. Arming the save here would
  // overwrite it with an empty match.
  if(!wasSynced()) return;
  // The old host was still asking whether to resume its autosave: ask
  // here, rather than save what this window holds over it.
  if(!wasHostArmed()){ void offerResume(); return; }
  state.storageArmed = true;
  // The shared match was the old host's to follow: follow it from here.
  const code = state.share.code;
  if(code) joinSharing(code);
  changed();
}

/** Open another window on this match: the app, or with `kind` 'stats'
    the Stats window (main.tsx), at its size in the window table. */
export function openWindow(kind?: 'stats'){
  // The address's hash too: it names the match's sport, which the window boots on.
  const url = location.href.replace(/[?#].*$/, '') + (kind ? '?kind='+kind : '') + location.hash;
  const size = kind ? WINDOWS[kind].size : null, s = size && size !== 'strip' ? size : {width: 520, height: 900};
  window.open(url, '_blank', 'popup,width='+s.width+',height='+s.height);
}
