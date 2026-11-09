/* The one way to open, focus and close a window beside the main one
   (the kinds are windowDefs.ts). Each build gives a `WindowHost` to open
   one (the extension asks its service worker, the harness and the web
   call window.open); focusing and closing go over the session to the
   window itself, which raises or closes itself (`serveWindow`), so it
   works whichever window asked. Which are open is `state.windowsOpen`
   (session), counted by the host: the Veo tab from the windows' ports,
   elsewhere from what the windows announce. */

import { state } from './state';
import { changed } from './store';
import { isHost, onWindowMsg, windowMsg, type WinAct } from './session/link';
import { isWinKind, type WinKind } from './windowDefs';

export interface WindowHost {
  /** Open a window of this kind (none is open). */
  open(kind: WinKind): void;
  /** Bring this window to the front (it's the one asked for). */
  raise(): void;
  /** The host counts windows from their announcements (no ports). */
  countsAnnounced?: boolean;
}

let host: WindowHost | null = null;
/** This window's own kind, if it's one of them. */
let mine: WinKind | null = null;

export const windowOpen = (k: WinKind) => (state.windowsOpen[k] ?? 0) > 0;

/** Open it, or bring it to the front if it's open already. */
export function openWindow(kind: WinKind){
  if(windowOpen(kind)) windowMsg(kind, 'focus');
  else host?.open(kind);
}

export function closeWindow(kind: WinKind){ windowMsg(kind, 'close'); }

/** The host's count of a kind (from ports, or announcements). */
export function countWindow(kind: WinKind, by: number){
  const n = Math.max(0, (state.windowsOpen[kind] ?? 0) + by);
  if(n === (state.windowsOpen[kind] ?? 0)) return;
  state.windowsOpen = {...state.windowsOpen, [kind]: n};
  changed();
}

function heard(kind: string, act: WinAct){
  if(!isWinKind(kind)) return;
  if(kind === mine){
    if(act === 'close') window.close();
    else if(act === 'focus') host?.raise();
  }
  if(isHost() && host?.countsAnnounced && (act === 'here' || act === 'gone')) countWindow(kind, act === 'here' ? 1 : -1);
}

/** Every window, once: how it opens others and raises itself, and its
    own kind (none for the main window). A kind announces itself, and its
    going. */
export function setWindowHost(h: WindowHost, kind: WinKind | null = null){
  host = h;
  mine = kind;
  onWindowMsg(heard);
  if(kind){
    windowMsg(kind, 'here');
    addEventListener('pagehide', () => windowMsg(kind, 'gone'));
  }
}
