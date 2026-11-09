/* Live Tag on a video source's page (Veo's match page, source.ts), once content.ts has chosen the sport. This
   tab is the session's host (host.ts runs the recording, whatever the
   source); this file is the extension's own wiring round it: the Google
   sign-in, the club, the detached windows' ports, the StreamDock pad, the
   page's layout round the panel, and watching the address for recordings
   coming and going. The panel (ext/ui/Panel.tsx) sits docked down the
   right-hand side in a shadow root, or in its own window (panel.tsx),
   kept in step over a port. */

import { state } from '../state';
import { changed, subscribe } from '../store';
import { flashShareMsg, isSharing, joinSharing, startSharing, stopSharing, uploadSaved } from '../sync/sync';
import { cleanCamera } from '../sanitize';
import { savedMatchId, savedUnsent, type StorageAdapter } from '../persistence';
import { auth, memoryAuth } from '../sync/firebase';
import { currentAccount, setSignIn, signIn, signInWithIdToken, signOut, subscribeAccount, watchAccount } from '../sync/account';
import { signOut as firebaseSignOut } from 'firebase/auth';
import { onCommand } from '../session/link';
import { hubBus } from '../session/bus';
import { VEO } from './veo';
import { lastRecordingSport, matchSlug, recordingSport, rememberSport } from './veoSport';
import { reloadInto } from '../boot';
import { DEFAULT_SPORT, pageSport } from '../sports';
import type { VideoSource } from './source';
import { mountRecording } from './host';
import { kindOfPort, type WinKind } from '../windowDefs';
import { countWindow, setWindowHost } from '../windows';
import { extWindowHost } from './windowHost';
import type { FromPad, PadLink } from '../padLink';
import { listPlace } from './passes';

/* The video sources the extension runs on, by the page they're on: one
   per site (the manifest's content_scripts matches say which pages load
   this at all). */
const SOURCES: VideoSource[] = [VEO];
const sourceHere = () => SOURCES.find(s => s.recording() != null) ?? null;

/* ---- the club: Google sign-in, and every recording saved ----
   The login is in memory only (memoryAuth), so on each load the
   background worker gets a fresh Google token silently; the panel's
   Sign in asks interactively (background.ts). */

memoryAuth();
// Earlier builds cached shared matches in Veo's storage: take it away.
// The names are our project's, so nothing of Veo's is touched.
try{ indexedDB.deleteDatabase('firestore/[DEFAULT]/livetag-4fe27/main'); }catch(e){}
for(const src of SOURCES) src.prepare?.();
const askToken = async (interactive: boolean) => {
  const r = await chrome.runtime.sendMessage({signIn: true, interactive});
  if(!r?.idToken) throw new Error(r?.error || 'no token');
  await signInWithIdToken(r.idToken);
};
setSignIn(() => askToken(true), async () => {
  stopSharing();
  await chrome.runtime.sendMessage({signOut: true}).catch(() => {});
  await firebaseSignOut(auth());
});
watchAccount();
// Silent: no Google session in this browser, or another account, leaves the button.
askToken(false).catch(e => console.info('Live Tag: no silent sign-in:', (e as Error)?.message ?? e));

/* Who is signed in, for the panel in any window (state.account), and on
   signing in, the recording on show goes to the club. */
function mirrorAccount(){
  const a = currentAccount();
  const next = {status: a.status, email: a.email ?? '', error: a.error ?? ''};
  if(JSON.stringify(next) === JSON.stringify(state.account)) return;
  state.account = next;
  changed();
}
subscribeAccount(() => { mirrorAccount(); saveToClub(); uploadSaves(); });

/* Every recording saved in this browser, to the club, once each: the
   extension's storage belongs to its id, and a new id (a fixed one for
   every coach) starts empty. With each, its calibration and H1 attack
   (stored beside it by older builds). Marked done per recording
   (livetag-uploaded:<slug>). */
let uploading = false;
async function uploadSaves(){
  if(uploading || currentAccount().status !== 'in') return;
  uploading = true;
  try{
    const all = await chrome.storage.local.get(null);
    let n = 0;
    for(const [key, json] of Object.entries(all)){
      if(!key.startsWith('livetag:') || typeof json !== 'string') continue;
      const slug = key.slice('livetag:'.length);
      if(all['livetag-uploaded:'+slug]) continue;
      let raw: Record<string, unknown>;
      try{ raw = JSON.parse(json); }catch(e){ continue; }
      if(!raw || typeof raw !== 'object') continue;
      const id = VEO.clubId(slug);
      const camera = cleanCamera({cal: all['livetag-cal:'+slug], attack: all['livetag-attack:'+slug]});
      // The recording on show is saveToClub's, racing it here would make
      // two matches of one; it's done on a later page.
      if(current?.key === slug) continue;
      const r = await uploadSaved(id, raw, slug, camera, raw.matchId === id);
      if(r !== 'same') n++;
      await chrome.storage.local.set({['livetag-uploaded:'+slug]: Date.now()});
    }
    if(n) flashShareMsg(n === 1 ? 'A recording saved here is now on the club' : n+' recordings saved here are now on the club');
  }catch(e){ console.warn('Live Tag: uploading saved recordings stopped:', (e as {code?: string})?.code ?? e); }
  finally{ uploading = false; }
}

/* One club match per recording (veo-<slug>), so everyone tagging it lands
   on the same one. This device's save goes up with it, unless it's only a
   copy of that match (savedMatchId): a copy's tags are there already, and
   sending them again would bring back any removed since. Unless it had
   changes the club hadn't got (savedUnsent: the tab closed offline, and
   the in-memory cache's queued writes went with it): then its tags the
   match hasn't got go up with it. */
function saveToClub(){
  const entry = current;
  if(!entry || isSharing() || currentAccount().status !== 'in') return;
  const id = entry.source.clubId(entry.key);
  if(savedMatchId() === id) joinSharing(id, savedUnsent());
  else startSharing(id, entry.key);
}

/* The StreamDock pad, through the service worker (background.ts, which
   has the socket). With no pad nothing comes back, and nothing changes
   here. Chrome stops an idle worker, closing the port: it's opened again
   a little later. Coming to the front claims the pad for this tab. */
function padPort(): PadLink {
  let port: chrome.runtime.Port | null = null, fn: (m: FromPad) => void = () => {}, stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const claim = () => { if(document.visibilityState === 'visible') port?.postMessage({t: 'claim'}); };
  const connect = () => {
    if(stopped) return;
    try { port = chrome.runtime.connect({name: 'livetag-pad'}); } catch { return; } // the extension was reloaded
    port.onMessage.addListener(m => fn(m));
    claim(); // on show: the pad is this tab's (the worker gives it to no one else)
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      port = null;
      fn({t: 'down'});
      if(!stopped) retry = setTimeout(connect, 15_000);
    });
  };
  connect();
  window.addEventListener('focus', claim);
  document.addEventListener('visibilitychange', claim);
  return {
    send: m => port?.postMessage(m),
    onMessage: f => { fn = f; },
    close: () => {
      stopped = true;
      clearTimeout(retry);
      window.removeEventListener('focus', claim);
      document.removeEventListener('visibilitychange', claim);
      port?.disconnect();
    },
  };
}

let current: { source: VideoSource; key: string; host: HTMLElement; cleanup: () => void } | null = null;

/* Hiding only collapses the panel: it stays mounted, so tags, autosave and
   the half-following carry on. Kept across matches for the session.
   Detached, the panel is in its own window and Veo has its full width. */
let hidden = false;
let detached = false;

/* Docked with the event list beside it, the panel is wider by the list's
   column, and Veo narrower (veo-skin.css reads --livetag-w). */
const PANEL_W = 440, SIDE_W = 360;
function layout(){
  current?.host.classList.toggle('lt-hidden', hidden || detached);
  current?.host.classList.toggle('lt-detached', detached);
  const on = !!current && !hidden && !detached;
  document.documentElement.classList.toggle('livetag-on', on);
  const w = (on && listPlace() === 'side' ? PANEL_W + SIDE_W : PANEL_W)+'px';
  if(document.documentElement.style.getPropertyValue('--livetag-w') !== w) document.documentElement.style.setProperty('--livetag-w', w);
}
subscribe(layout);

function storageFor(key: string): StorageAdapter {
  return {
    autoResume: true,
    load: async () => {
      const v = (await chrome.storage.local.get(key))[key];
      return typeof v === 'string' ? v : null;
    },
    save: json => { chrome.storage.local.set({[key]: json}); },
    clear: () => { chrome.storage.local.remove(key); },
  };
}

/* The windows detached from this tab connect here (panel.tsx), each on
   a port named for its kind (windowDefs.ts). This tab counts them into
   state.windowsOpen, which the windows' menus and the panels read (a
   panel shows no list while the list has a window, a line for the match
   bar while it has one). While a panel window is open the docked panel
   steps aside. The counts are kept here too, as startApp resets state. */
const hub = hubBus();
const opened: Partial<Record<WinKind, number>> = {};
chrome.runtime.onConnect.addListener(port => {
  const kind = kindOfPort(port.name);
  if(!current || !kind) return;
  hub.add(port);
  const count = (by: number) => {
    opened[kind] = Math.max(0, (opened[kind] ?? 0) + by);
    countWindow(kind, by);
    if(kind !== 'panel') return;
    // The last panel window closed: the panel comes back beside the video.
    detached = (opened.panel ?? 0) > 0;
    layout();
  };
  count(1);
  port.onDisconnect.addListener(() => count(-1));
});

async function mount(source: VideoSource, key: string){
  const host = document.createElement('div');
  host.id = 'livetag-host';
  document.body.appendChild(host);
  const entry = {source, key, host, cleanup: () => {}};
  current = entry;
  layout();

  // Keys typed into the panel must not reach the page's shortcut handlers.
  // (The pass keys are caught on the document, host.ts, so they work with
  // the focus on the page's player too.)
  for(const type of ['keydown','keyup','keypress']) host.addEventListener(type, e => e.stopPropagation());

  const cleanup = await mountRecording(source, key, {
    storage: storageFor(source.storageKey(key)),
    bus: hub,
    panel: {el: host, env: {veo: true}, controls: {
      hide: () => { hidden = true; layout(); },
      show: () => { hidden = false; layout(); },
    }},
    pad: padPort,
    isCurrent: () => current === entry,
    keepSport: k => rememberSport(key, k, true),
    afterStart: () => {
      state.windowsOpen = {...opened}; // startApp reset it
      setWindowHost(extWindowHost(key));
      onCommand('signIn', () => signIn());
      onCommand('signOut', () => signOut());
      // startApp reset the session: who's signed in, then this recording to the club.
      mirrorAccount();
      saveToClub();
    },
  });
  if(!cleanup) return;
  entry.cleanup = () => {
    cleanup();
    if(isSharing()) stopSharing();
  };
}

function unmount(){
  if(!current) return;
  current.cleanup();
  current.host.remove();
  current = null;
  detached = false;
  for(const k of Object.keys(opened) as WinKind[]) delete opened[k];
  document.documentElement.style.removeProperty('--livetag-w');
  document.documentElement.classList.remove('livetag-on');
}

let waiting: string | null = null;

/* The recording the page booted on (content.ts chose its sport). A match
   found to be of another sport (its club copy, set on another device, or
   this browser's save) is this browser's choice for it from then on. */
const bootSlug = matchSlug();
reloadInto(key => { const slug = current?.key ?? bootSlug; if(slug) return rememberSport(slug, key, true); });

/* Veo moves between pages without reloading, so watch the address and
   mount or unmount as recordings come and go. */
function sync(){
  const source = sourceHere(), key = source?.recording() ?? null;
  if(current && current.source === source && current.key === key) return;
  if(current) unmount();
  if(!source || !key || waiting === key) return;
  waiting = key;
  const started = Date.now();
  const poll = () => {
    if(source.recording() !== key){ waiting = null; return; }
    if(source.player()){
      waiting = null;
      // Veo moved to another recording: one of another sport reloads the page into it (content.ts boots on it).
      if(source === VEO && key !== bootSlug) void recordingSport(key).then(async k => {
        if((k ?? DEFAULT_SPORT) === pageSport() || source.recording() !== key) return mount(source, key);
        await rememberSport(key, k ?? DEFAULT_SPORT);
        if(lastRecordingSport(key) === (k ?? DEFAULT_SPORT)) location.reload();
      }).catch(err => console.error('[Live Tag]', err));
      else mount(source, key).catch(err => console.error('[Live Tag]', err));
      return;
    }
    if(Date.now() - started < 30000) setTimeout(poll, 300);
    else waiting = null;
  };
  poll();
}

/* The source's restyling of its page round the panel, and the panel's
   fonts (@font-face does not work from inside a shadow root). */
function injectPageStyles(){
  const lay = sourceHere()?.layout;
  if(!lay || document.getElementById('livetag-skin')) return;
  const style = document.createElement('style');
  style.id = 'livetag-skin';
  style.textContent = lay.css;
  document.head.appendChild(style);
  if(!lay.fonts) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = lay.fonts;
  document.head.appendChild(link);
}

injectPageStyles();
sync();
setInterval(sync, 500);
window.addEventListener('popstate', sync);
