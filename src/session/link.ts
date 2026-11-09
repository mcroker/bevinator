/* This window's part in the session: the windows one person has open on
   one match, on one device, kept in step.

   Every window holds the whole match and runs the same code: a tap
   changes `state` here, then goes to the others as an op (ops.ts), as a
   change goes to other devices on a shared match. One window is the host:
   in the extension the Veo tab, which has the video; on the web the first
   one opened. Only the host saves the autosave, talks to Firestore, and
   runs what follows the video (the questions it asks as it plays, skipping
   dead time, the suggestions). The others ask it to move the video
   (`command`), and it tells them where the video is (video.ts).

   A window that opens asks for everything (hello); the host sends the
   whole match and the session (sync). */

import { state } from '../state';
import { changed, subscribe } from '../store';
import type { Snapshot } from '../types';
import { applyOp, type Op } from './ops';
import { applySession, sessionAll, sessionBaseline, sessionChanges, type SessionPatch } from './session';
import { getVideo, setVideo, type VideoState } from './video';
import type { Bus } from './bus';
import { applySnapshot, snapshot } from '../persistence';
import { applySharedClock, sharedClock, type SharedClock } from '../clock';
import { forwardOp, replaceShared } from '../sync/sync';

export type Role = 'host' | 'follower';

type Msg =
  | {t: 'hello'; from: string}
  | {t: 'sync'; to?: string; snap: Partial<Snapshot>; clock: SharedClock; session: SessionPatch; video: VideoState | null}
  | {t: 'op'; op: Op}
  | {t: 'session'; f: SessionPatch}
  | {t: 'video'; v: VideoState | null}
  | {t: 'cmd'; name: string; args: unknown[]}
  | {t: 'win'; kind: string; act: WinAct}
  | {t: 'bye'};

/** About a window of the session (windows.ts): focus or close it (to
    the window of that kind), or it has opened or closed (to the host). */
export type WinAct = 'focus' | 'close' | 'here' | 'gone';

let role: Role = 'host';
let bus: Bus | null = null;
const me = Math.random().toString(36).slice(2);
const commands = new Map<string, (...args: unknown[]) => void>();
let synced: (() => void) | null = null;
let onLost: (() => void) | null = null;
let hadSync = false;

export const isHost = () => role === 'host';
/** This window has had the match from a host (so holds a copy worth keeping). */
export const wasSynced = () => hadSync;
export const linked = () => !!bus;

/** Join the session's windows over `b`, as host or follower. */
export function connect(b: Bus, r: Role){
  bus?.close();
  bus = b;
  role = r;
  b.onMessage(receive);
  sessionBaseline();
}

export function disconnect(){
  if(role === 'host') bus?.post({t: 'bye'});
  bus?.close();
  bus = null;
}

/** A follower taking over as host (the web build's first window closed). */
export function promote(){ role = 'host'; }

/** Told when the host goes (the web build's window closed, the Veo tab
    navigated away). */
export function onHostLost(fn: () => void){ onLost = fn; }

/** A follower: ask the host for everything. Resolves once it has come, or
    false after `wait` ms with no host. */
export function requestSync(wait = 600): Promise<boolean> {
  return new Promise(resolve => {
    const timer = setTimeout(() => { synced = null; resolve(false); }, wait);
    synced = () => { clearTimeout(timer); synced = null; resolve(true); };
    bus?.post({t: 'hello', from: me});
  });
}

/** A change to the match, made here: to the other windows, and from the
    host to Firestore when the match is shared. */
export function publish(op: Op){
  bus?.post({t: 'op', op});
  if(role === 'host') forwardOp(op);
}

/** The whole match again, to every window (a file opened, a shared match
    joined or changed by someone else). */
export function syncAll(){
  if(role === 'host') bus?.post(syncMsg());
}

function syncMsg(to?: string): Msg {
  return {t: 'sync', to, snap: snapshot(), clock: sharedClock(), session: sessionAll(), video: getVideo()};
}

/* ---- commands: what only the host can do (the video) ---- */

export function onCommand<A extends unknown[]>(name: string, fn: (...args: A) => void){
  commands.set(name, fn as unknown as (...args: unknown[]) => void);
}

/** Run on the host: here if this is it, else sent there. */
export function command(name: string, ...args: unknown[]){
  if(role === 'host'){ commands.get(name)?.(...args); return; }
  bus?.post({t: 'cmd', name, args});
}

/* ---- windows: every window hears these, and acts on its own kind ---- */

let onWin: ((kind: string, act: WinAct) => void) | null = null;
export function onWindowMsg(fn: (kind: string, act: WinAct) => void){ onWin = fn; }

/** To every window of the session, this one too. */
export function windowMsg(kind: string, act: WinAct){
  bus?.post({t: 'win', kind, act});
  onWin?.(kind, act);
}

/** The host: where the video is now, to every window. */
export function postVideo(v: VideoState | null){
  setVideo(v);
  bus?.post({t: 'video', v});
}

/* ---- receiving ---- */

function receive(raw: unknown){
  const m = raw as Msg;
  if(!m || typeof m !== 'object') return;
  switch(m.t){
    case 'hello':
      if(role === 'host') bus?.post(syncMsg(m.from));
      return;
    case 'sync':
      if(role !== 'follower' || (m.to && m.to !== me)) return;
      // The host's match of another sport: this window reloads into it.
      if(!applySnapshot(m.snap)) return;
      applySharedClock(m.clock);
      applySession(m.session);
      sessionBaseline();
      setVideo(m.video);
      hadSync = true;
      changed();
      synced?.();
      return;
    case 'op':
      if(m.op?.k === 'replace'){
        if(!applySnapshot(m.op.snap)) return;
        if(role === 'host') replaceShared();
      } else if(!m.op || !applyOp(m.op)) return;
      else if(role === 'host') forwardOp(m.op);
      changed();
      return;
    case 'session':
      applySession(m.f);
      changed();
      return;
    case 'video':
      if(role === 'follower') setVideo(m.v);
      return;
    case 'cmd':
      if(role === 'host') commands.get(m.name)?.(...(Array.isArray(m.args) ? m.args : []));
      return;
    case 'win':
      if(typeof m.kind === 'string') onWin?.(m.kind, m.act);
      return;
    case 'bye':
      if(role === 'follower') onLost?.();
      return;
  }
}

/* After each change: this window's session changes to the others. */
subscribe(() => {
  if(!bus) return;
  const f = sessionChanges();
  if(f) bus.post({t: 'session', f});
});

/** For tests and the debug console. */
export const linkInfo = () => ({role, me, events: state.events.length});
