/* Live Tag inside Veo's match page. This tab is the session's host: it
   has the <video>, so it owns everything that follows or drives it — the
   time, Veo's markers, the overlays and buttons on the picture, the
   pass keys, live-time-only playback and the questions asked as the
   video plays — plus the autosave and the shared match. The panel
   (ext/ui/Panel.tsx) sits docked down the right-hand side in a shadow
   root, or in its own window (panel.tsx), kept in step over a port. */

import skinCss from './veo-skin.css?inline';
import { startApp } from '../app';
import { state } from '../state';
import { changed, subscribe } from '../store';
import { fmtClock } from '../clock';
import { say } from '../flash';
import { setDate, setTeams, setHalf, fixTagMode } from '../tagging';
import { setCameraLook, suggestFromTrack, suggestLog } from '../engines';
import { setExternalMarks } from '../track';
import { flashShareMsg, isSharing, joinSharing, matchLoaded, patchEvent, putMark, startSharing, stopSharing, uploadSaved } from '../sync/sync';
import { cleanCamera } from '../sanitize';
import { savedMatchId, type StorageAdapter } from '../persistence';
import { auth, memoryAuth } from '../sync/firebase';
import { currentAccount, setSignIn, signIn, signInWithIdToken, signOut, subscribeAccount, watchAccount } from '../sync/account';
import { signOut as firebaseSignOut } from 'firebase/auth';
import type { HalfNum, TimeSource, TrackMark } from '../types';
import { disconnect, onCommand, postVideo } from '../session/link';
import { hubBus } from '../session/bus';
import { getVideo, halfOf, halvesKnown, videoLabelAt, type VideoState } from '../session/video';
import { clearOldFirestoreKeys, delayFor, findVideo, loadCameraData, matchDate, matchSlug, matchTeams, readMarkers } from './veo';
import { movePlace } from '../measure';
import { createVideoPlace, type VideoPlace } from './video-place';
import { createTimelineRows } from './timeline-rows';
import { createPlayFollower } from './play';
import { mountPanel } from './ui/Panel';
import { startPad } from './pad';
import type { FromPad, PadLink } from '../padLink';
import {
  PASS_DEFS, halfNow, openingPass, passKey, videoOverlay, videoPins, watchWhistles,
} from './passes';

/* ---- the club: Google sign-in, and every recording saved ----
   The login is in memory only (memoryAuth), so on each load the
   background worker gets a fresh Google token silently; the panel's
   Sign in asks interactively (background.ts). */

memoryAuth();
// Earlier builds cached shared matches in Veo's storage: take it away.
// The names are our project's, so nothing of Veo's is touched.
try{ indexedDB.deleteDatabase('firestore/[DEFAULT]/livetag-4fe27/main'); }catch(e){}
clearOldFirestoreKeys();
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
      const id = sharedIdFor(slug);
      const camera = cleanCamera({cal: all['livetag-cal:'+slug], attack: all['livetag-attack:'+slug]});
      // The recording on show is saveToClub's, racing it here would make
      // two matches of one; it's done on a later page.
      if(current?.slug === slug) continue;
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
   sending them again would bring back any removed since. */
function saveToClub(){
  const entry = current;
  if(!entry || isSharing() || currentAccount().status !== 'in') return;
  const id = sharedIdFor(entry.slug);
  if(savedMatchId() === id) joinSharing(id);
  else startSharing(id, entry.slug);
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

const FONTS = 'https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700&display=swap';

let current: { slug: string; host: HTMLElement; cleanup: () => void } | null = null;

/* Hiding only collapses the panel: it stays mounted, so tags, autosave and
   the half-following carry on. Kept across matches for the session.
   Detached, the panel is in its own window and Veo has its full width. */
let hidden = false;
let detached = false;

function layout(){
  current?.host.classList.toggle('lt-hidden', hidden || detached);
  current?.host.classList.toggle('lt-detached', detached);
  document.documentElement.classList.toggle('livetag-on', !!current && !hidden && !detached);
}

function storageFor(slug: string): StorageAdapter {
  const key = 'livetag:' + slug;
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

/* Events tagged before Veo marked the halves, or on the wrong manual
   button, take their half from where they sit in the video. */
function rehalveEvents(starts: number[]): boolean {
  let moved = false;
  for(const e of state.events){
    if(e.videoTime == null) continue;
    const h = halfOf(e.videoTime, starts);
    if(e.half !== h){ e.half = h; patchEvent(e.id, {half: h}); moved = true; }
  }
  for(const m of state.marks){
    const h = halfOf(m.t, starts);
    if(m.half !== h){ m.half = h; putMark(m); moved = true; }
  }
  return moved;
}

/* One shared match per recording, so everyone tagging it with Live Tag
   lands on the same one without passing codes around. */
const sharedIdFor = (slug: string) => 'veo-' + slug.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60);

/* A Veo marker's id, by its kind and Veo's own time (so an accepted,
   dismissed or corrected one stays so when Veo adds markers), and where
   it counts from: Veo's time plus its delay, unless Confirm corrected it
   (state.veoTimes). */
type VeoMarker = {label: string; seconds: number};
const VEO_KINDS: [RegExp, string][] = [[/^half (start|end)$/i, 'half'], [/^(try|conversion)$/i, 'score'], [/^lineout$/i, 'lo'], [/^scrum$/i, 'sc']];
const veoIdOf = (m: VeoMarker) => { const k = VEO_KINDS.find(([re]) => re.test(m.label))?.[1]; return k ? 'veo-'+k+'-'+Math.round(m.seconds * 10) : null; };
const veoOwn = (m: VeoMarker) => Math.max(0, m.seconds + delayFor(m.label));
function veoAt(m: VeoMarker): number {
  const id = veoIdOf(m);
  const t = id ? state.veoTimes[id] : undefined;
  return t ?? veoOwn(m);
}

/* Veo's "Half start" markers, less any rejected (✕): a stray one would
   otherwise set the halves; at their corrected time. */
const veoHalfStarts = (ms: VeoMarker[]) =>
  ms.filter(m => /^half start$/i.test(m.label) && !state.dismissed.includes(veoIdOf(m)!)).map(veoAt).sort((a, b) => a - b);
/** Trace's own Half start for a half (its button, or the half's first click). */
const ownStart = (h: HalfNum) => state.marks.filter(m => m.kind === 'period' && m.value === 'start' && m.half === h).map(m => m.t).sort((a, b) => a - b)[0];
/* Where the halves start: Veo's two Half start markers, else Trace's own
   second-half start with whichever first-half start there is (Veo's
   before it, else Trace's, else the video's start). Without it, every
   one of Veo's markers counted as the first half's, so a second-half
   try was read with the first half's attack and given to the wrong side. */
function halfStarts(ms = readMarkers()): number[] {
  const veo = veoHalfStarts(ms);
  if(halvesKnown(veo)) return veo;
  const h2 = ownStart(2);
  if(h2 == null) return veo;
  return [veo.find(t => t < h2) ?? ownStart(1) ?? 0, h2];
}

const veoTime: TimeSource = {
  seconds: () => findVideo()?.currentTime ?? 0,
  label: () => videoLabelAt(findVideo()?.currentTime ?? 0, halfStarts()),
  labelAt: t => videoLabelAt(t, halfStarts()),
  seek: s => { const v = findVideo(); if(v) v.currentTime = Math.max(0, s); },
  play: () => { findVideo()?.play().catch(() => {}); },
  pause: () => { findVideo()?.pause(); },
  playing: () => { const v = findVideo(); return !!v && !v.paused; },
  half: () => {
    const v = findVideo();
    const starts = halfStarts();
    return v && halvesKnown(starts) ? halfOf(v.currentTime, starts) : null;
  },
};

/* The windows detached from this tab connect here (panel.tsx): the panel
   ('livetag'), the timeline ('livetag-timeline'), the keys ('livetag-keys'),
   the video control ('livetag-control') or the stats ('livetag-stats'). While a panel window is open
   the docked panel steps aside; while a control window is open the panels
   show a line in the control's place (state.controlOut); the others leave
   it be. */
const hub = hubBus();
let panelWindows = 0, controlWindows = 0;
const setControlOut = (n: number) => {
  controlWindows = Math.max(0, n);
  if(state.controlOut === controlWindows > 0) return;
  state.controlOut = controlWindows > 0;
  changed();
};
chrome.runtime.onConnect.addListener(port => {
  if(!current || !['livetag', 'livetag-timeline', 'livetag-keys', 'livetag-control', 'livetag-stats'].includes(port.name)) return;
  hub.add(port);
  if(port.name === 'livetag-control'){
    setControlOut(controlWindows + 1);
    port.onDisconnect.addListener(() => setControlOut(controlWindows - 1));
    return;
  }
  if(port.name !== 'livetag') return;
  panelWindows++;
  detached = true;
  layout();
  port.onDisconnect.addListener(() => {
    // The last panel window closed: the panel comes back beside the video.
    if(--panelWindows <= 0){ panelWindows = 0; detached = false; layout(); }
  });
});

async function mount(slug: string){
  const host = document.createElement('div');
  host.id = 'livetag-host';
  document.body.appendChild(host);
  const entry = {slug, host, cleanup: () => {}};
  current = entry;
  layout();

  // Keys typed into the panel must not reach Veo's shortcut handlers.
  // (The pass keys are caught on the document, below, so they work with
  // the focus on Veo's player too.)
  for(const type of ['keydown','keyup','keypress']) host.addEventListener(type, e => e.stopPropagation());

  const storage = storageFor(slug);
  // Never opened on this browser: start on Setup (names, date, calibration).
  const firstVisit = !(await storage.load());
  await startApp({
    timeSource: veoTime,
    storage,
    session: {bus: hub, role: 'host'},
  });
  if(current !== entry) return; // navigated away while it was loading
  fixTagMode('detailed');
  // Until what decides the opening pass has loaded (below): Setup on a
  // first visit, else Tag (an autosave may have been left on another pass).
  state.view = firstVisit ? 'setup' : 'tag';
  state.controlOut = controlWindows > 0; // startApp reset it

  const panel = mountPanel(host, {veo: true}, {
    hide: () => { hidden = true; layout(); },
    show: () => { hidden = false; layout(); },
    detach: () => { chrome.runtime.sendMessage({open: slug}).catch(() => {}); },
    timeline: () => { chrome.runtime.sendMessage({open: slug, kind: 'timeline'}).catch(() => {}); },
    keys: () => { chrome.runtime.sendMessage({open: slug, kind: 'keys'}).catch(() => {}); },
    control: () => { chrome.runtime.sendMessage({open: slug, kind: 'control'}).catch(() => {}); },
    stats: () => { chrome.runtime.sendMessage({open: slug, kind: 'stats'}).catch(() => {}); },
  });

  const stopPad = startPad(padPort());

  // startApp reset the session: who's signed in, then this recording to the club.
  mirrorAccount();
  saveToClub();

  if(!state.team && !state.opp){
    const teams = matchTeams();
    if(teams) setTeams(teams[0], teams[1]);
  }
  if(!state.date && matchDate(slug)) setDate(matchDate(slug));

  /* ---- the video, as every window sees it ---- */

  let videoPlace: VideoPlace | null = null;
  let noCam = false; // Veo gave no camera data for this recording
  let markers: VideoState['markers'] = [];
  /* The speed picked here sticks, even when Veo swaps its <video>. */
  let rate = 1;
  const sendVideo = () => {
    const v = findVideo();
    postVideo(v ? {
      t: v.currentTime, at: Date.now(), paused: v.paused, rate, muted: v.muted, duration: isFinite(v.duration) ? v.duration : 0,
      halfStarts: halfStarts(), markers, cam: videoPlace?.status() ?? null, noCam,
    } : null);
  };

  /* Track's ⇧→ / ⇧←: on (or back) to the next of Veo's events from the
     video's time, from 3 s before it so it can be seen forming, playing.
     Back skips the one just jumped to, so presses step through them. */
  const nextVeoEvent = (dir: number) => {
    const v = findVideo();
    if(!v) return;
    const ms = readMarkers().map(m => ({label: m.label, t: veoAt(m)})).sort((a, b) => a.t - b.t);
    const next = dir < 0 ? ms.filter(m => m.t - 3 < v.currentTime - 1).pop() : ms.find(m => m.t > v.currentTime + 3.5);
    if(!next){ say('track', dir < 0 ? 'No Veo events before here.' : 'No more Veo events after here.'); return; }
    v.currentTime = Math.max(0, next.t - 3);
    v.play().catch(() => {});
    say('track', (dir < 0 ? 'Back to: ' : 'Next: ')+next.label);
  };

  /* What the windows ask of the video. */
  onCommand('signIn', () => signIn());
  onCommand('signOut', () => signOut());
  onCommand('seek', (s: number) => veoTime.seek(Number(s) || 0));
  onCommand('play', () => veoTime.play!());
  onCommand('pause', () => veoTime.pause!());
  onCommand('togglePlay', () => { const v = findVideo(); if(v){ if(v.paused) v.play().catch(() => {}); else v.pause(); } });
  onCommand('toggleMute', () => { const v = findVideo(); if(v) v.muted = !v.muted; });
  // Kept within the video: past its end would end it (and Veo's player with it).
  onCommand('skip', (d: number) => {
    const v = findVideo(); if(!v) return;
    const end = Number.isFinite(v.duration) ? v.duration : Infinity;
    v.currentTime = Math.min(end, Math.max(0, v.currentTime + (Number(d) || 0)));
  });
  onCommand('rate', (r: number) => { rate = Number(r) || 1; const v = findVideo(); if(v) v.playbackRate = rate; sendVideo(); });
  onCommand('nextVeoEvent', (d: number) => nextVeoEvent(Number(d) || 1));
  onCommand('togglePlace', () => videoPlace?.togglePlace());
  onCommand('toggleLines', () => videoPlace?.toggleLines());
  onCommand('calibrate', () => videoPlace?.calibrate());
  onCommand('toggleAttack', () => videoPlace?.toggleAttack());

  /* The video's clicks, buttons and overlay follow the pass on
     show, wherever it was chosen. */
  let clicksSig = '';
  function setVideoClicks(){
    const view = state.view, v = PASS_DEFS[view].video ?? {};
    // A pass may take clicks only while something wants placing, so that
    // otherwise a click on the video is Veo's own.
    const clicks = !!v.clicks && (v.clicksWhen?.() ?? true);
    const sig = view+'|'+clicks+'|'+state.overlay+'|'+state.tagNames+'|'+!!videoPlace;
    if(sig === clicksSig || !videoPlace) return;
    clicksSig = sig;
    // Always on: with neither option it draws nothing but the pad's
    // POSSESSION? / LOCATION? while half a position is held.
    videoPlace.setOverlay(videoOverlay);
    // Where located events were: the open item's on a discrete pass, and
    // each as it comes up with Position & possession on.
    videoPlace.setPins(PASS_DEFS[view].kind === 'discrete' || state.overlay ? videoPins : null, movePlace);
    // What the pass puts on the video (PASS_DEFS): adding is in the panel (AddPad).
    videoPlace.setControls(v.prompt ?? null);
    videoPlace.setClicks(clicks ? v.clicks! : null);
  }

  loadCameraData(slug).then(data => {
    if(current !== entry) return;
    if(!data){ noCam = true; sendVideo(); return; }
    // The half of the frame being clicked, else the half being tagged.
    videoPlace = createVideoPlace(data, slug, halfNow, () => sendVideo(), () => halfStarts()[0] ?? null);
    const vp = videoPlace;
    setCameraLook(t => vp.lookAt(t));
    setVideoClicks();
    autoSuggest();
    sendVideo();
  });

  /* Each pass plays what its video control's filter says (play.ts). */
  const followPlay = createPlayFollower(s => veoTime.seek(s), () => findVideo()?.pause());

  /* Suggestions (infer.ts) are made as Track and Veo's markers come in,
     not only from Review's button: re-run whenever what they read from
     changes. Not before Veo's markers have been read (or a minute has
     gone by, for a recording without any): until then every rule that
     reads them (Veo's set pieces and scores, turnovers, a penalty's
     option, the goal kicks' time) would work from too little, and on a
     club match that reaches everyone. Veo can take a while to draw them,
     longer in a background tab. */
  let suggestSig = '', veoSettled = false, markerSig = '';
  const autoSuggest = () => {
    if(!veoSettled) return;
    // The camera says whose a try or conversion was (infer.ts cameraSide).
    const sig = markerSig+'#'+state.dismissed.length+'#'+!!videoPlace+(state.camera.attack ?? '')+(state.camera.cal ? JSON.stringify(state.camera.cal) : '')+'#'+
      state.marks.map(m => m.id+m.t+m.kind+m.value+(m.poss ?? '')+(m.how ?? '')+(m.reason ?? '')+(m.tv ?? '')).join('|')+'#'+
      // All of an event's details and suggestion: a rule may read any (a
      // penalty's option makes its goal kick).
      state.events.map(e => e.id+e.type+e.half+(e.outcome ?? '')+(e.videoTime ?? '')+JSON.stringify(e.attrs ?? '')+JSON.stringify(e.auto ?? '')).join('|');
    if(sig === suggestSig) return;
    suggestSig = sig;
    // Not on a club match still loading: they'd remake it from a fraction.
    if(!matchLoaded()){ suggestSig = ''; return; }
    // A rule and the synced match disagreeing would rewrite without end
    // (once, over key order, freezing the tab): give up for the second.
    const now = Date.now();
    if(now - burstAt > 1000){ burstAt = now; burst = 0; }
    if(burst > 20){ suggestSig = ''; return; } // the next change runs them again
    const n = suggestFromTrack();
    if(!n) return;
    if(++burst === 21) console.warn('Live Tag: suggestions keep changing; paused for a second. Last run:\n'+suggestLog.slice(0, 12).join('\n'));
    changed();
  };
  let burstAt = 0, burst = 0;
  const settleTimer = setTimeout(() => { veoSettled = true; autoSuggest(); }, 60_000);

  /* Veo's markers: evidence for the events the rules suggest from them
     (infer.ts veoEvents); its half starts and ends are Trace's halves. One
     dismissed by an older build stays out, so no suggestion comes back. */
  let veoMarks: TrackMark[] = [];
  const applyVeo = () => setExternalMarks(veoMarks.filter(m => !state.dismissed.includes(m.id)));

  /* Whatever changes, from any window: Veo's markers dismissed, the pass
     switched, suggestions to make. */
  let decisionsSig = '';
  const unsub = subscribe(() => {
    if(current !== entry) return;
    // Trace's own half starts set the halves when Veo has none (halfStarts).
    const d = state.dismissed.join()+'#'+state.accepted.join()+'#'+JSON.stringify(state.veoTimes)+'#'+ownStart(1)+'/'+ownStart(2);
    // Read Veo's markers afresh: a half start rejected, restored or moved
    // moves the halves the others fall in.
    if(d !== decisionsSig){ decisionsSig = d; markerSig = ''; readVeo(); }
    setVideoClicks();
    autoSuggest();
  });

  // Follow the video: the half once Veo has marked them, the questions,
  // the playlist, Review's queue.
  const onTime = () => {
    const v = findVideo();
    if(!v) return;
    sendVideo();
    watchWhistles(v.currentTime); // before the playlist jumps the dead spell
    followPlay(v.currentTime, !v.paused, v.duration);
    const starts = halfStarts();
    if(!halvesKnown(starts)) return;
    // As the suggestions: not from a club match that's still loading.
    let dirty = matchLoaded() && rehalveEvents(starts);
    // On Stats the half buttons pick what to show, so playback leaves them be.
    const h = halfOf(v.currentTime, starts);
    if(state.currentHalf !== 'all' && state.view !== 'stats' && h !== state.currentHalf){ setHalf(h, true); dirty = true; }
    if(dirty) changed();
  };
  /* Media events don't bubble, but they can be caught on the way down.
     Listening on the document (capture) keeps working when Veo swaps its
     <video> element, which it does while a recording loads. */
  const fromVeoVideo = (fn: () => void) => (e: Event) => { if(e.target === findVideo()) fn(); };
  const onTimeEvt = fromVeoVideo(onTime);
  const onMeta = fromVeoVideo(() => {
    // A new <video> (Veo swaps it while loading) starts at normal speed.
    const v = findVideo();
    if(v && v.playbackRate !== rate) v.playbackRate = rate;
    sendVideo();
  });
  const onPlayState = fromVeoVideo(sendVideo);
  document.addEventListener('timeupdate', onTimeEvt, true);
  document.addEventListener('seeked', onTimeEvt, true);
  // 'seeking' already carries the target time, so the half is right even
  // while a long jump is still buffering.
  document.addEventListener('seeking', onTimeEvt, true);
  document.addEventListener('loadedmetadata', onMeta, true);
  for(const t of ['play', 'pause', 'ratechange', 'volumechange']) document.addEventListener(t, onPlayState, true);
  // Playing, the windows run their clocks on from the last report; this
  // keeps them from drifting between time updates.
  const videoTimer = setInterval(() => { if(getVideo() && !getVideo()!.paused) sendVideo(); }, 1000);

  /* Veo draws its markers a while after the video loads, and adds to them,
     so they're re-read every couple of seconds rather than only on a time
     update (which a paused video never sends). Its "Half start" and "Half
     end" become Track's half marks, and its tries and conversions dead
     ball. */
  const readVeo = () => {
    const ms = readMarkers();
    const sig = ms.map(m => m.label+m.seconds.toFixed(1)).join('|');
    if(sig === markerSig) return;
    markerSig = sig;
    // For the windows (queues, the timeline, jumps): at their corrected
    // time, less the delay they add back.
    markers = ms.map(m => ({label: m.label, seconds: veoAt(m) - delayFor(m.label)}));
    if(ms.length) veoSettled = true;
    const starts = halfStarts(ms);
    const at = (m: VeoMarker) => {
      const s = veoAt(m), own = veoOwn(m);
      const h = halfOf(s, starts);
      return {half: h, t: s, time: fmtClock(starts.length ? s - (starts[h - 1] ?? 0) : s), ...(s !== own ? {veoT: own} : {})};
    };
    veoMarks = ms.flatMap((m): TrackMark[] => {
      const id = veoIdOf(m);
      if(!id) return [];
      if(id.startsWith('veo-half-')) return [{id, kind: 'period', value: /start/i.test(m.label) ? 'start' : 'end', ...at(m)}];
      if(id.startsWith('veo-score-')) return [{id, kind: 'ball', value: 'dead', label: /^try$/i.test(m.label) ? 'Try' : 'Conversion', ...at(m)}];
      // Veo's lineouts and scrums are the restart: the ball goes live.
      return [{id, kind: 'ball', value: 'live', how: id.startsWith('veo-lo-') ? 'throw' : 'feed', ...at(m)}];
    });
    applyVeo();
    onTime();
    changed();
  };
  readVeo();
  const veoTimer = setInterval(readVeo, 2000);

  /* The pass to open on (passes.ts openingPass), once the club's copy,
     Veo's markers and its camera data are in (or have had long enough):
     Setup while it isn't done, else Confirm's first marker to confirm,
     else Tag. Not if a pass was picked meanwhile. */
  const provisional = state.view, openedAt = Date.now();
  const openTimer = setInterval(() => {
    if(current !== entry){ clearInterval(openTimer); return; }
    const late = Date.now() - openedAt > 90_000;
    if(!late && !(veoSettled && matchLoaded() && (videoPlace || noCam))) return;
    clearInterval(openTimer);
    if(state.view !== provisional) return;
    const cam = videoPlace?.status();
    openingPass(!!(state.team && state.opp && state.date && (!cam || (cam.calibrated && cam.attack))));
  }, 500);
  const timelineRows = createTimelineRows(s => veoTime.seek(s));

  /* Pass keys, wherever the focus is on this page: caught before Veo's
     own shortcuts see them. */
  const onKey = (e: KeyboardEvent) => {
    if(e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.composedPath()[0] as Element | undefined;
    const taken = passKey({
      key: e.key, shift: e.shiftKey, repeat: e.repeat, down: e.type === 'keydown',
      inField: !!target?.closest?.('input, textarea, select, [contenteditable]'), onNudge: target?.id === 'ltNudgeRange',
    });
    if(!taken) return;
    e.preventDefault();
    e.stopPropagation();
  };
  for(const type of ['keydown', 'keyup', 'keypress'] as const) document.addEventListener(type, onKey, true);
  sendVideo();

  entry.cleanup = () => {
    disconnect();
    if(isSharing()) stopSharing();
    panel.react.unmount();
    stopPad();
    unsub();
    videoPlace?.destroy();
    setCameraLook(null);
    timelineRows.destroy();
    clearInterval(veoTimer);
    clearInterval(videoTimer);
    clearTimeout(settleTimer);
    clearInterval(openTimer);
    setExternalMarks([]);
    for(const type of ['keydown', 'keyup', 'keypress'] as const) document.removeEventListener(type, onKey, true);
    document.removeEventListener('timeupdate', onTimeEvt, true);
    document.removeEventListener('seeked', onTimeEvt, true);
    document.removeEventListener('seeking', onTimeEvt, true);
    document.removeEventListener('loadedmetadata', onMeta, true);
    for(const t of ['play', 'pause', 'ratechange', 'volumechange']) document.removeEventListener(t, onPlayState, true);
  };
}

function unmount(){
  if(!current) return;
  current.cleanup();
  current.host.remove();
  current = null;
  detached = false;
  panelWindows = 0;
  document.documentElement.classList.remove('livetag-on');
}

let waiting: string | null = null;

/* Veo moves between pages without reloading, so watch the address and
   mount or unmount as recordings come and go. */
function sync(){
  const slug = matchSlug();
  if(current && current.slug === slug) return;
  if(current) unmount();
  if(!slug || waiting === slug) return;
  waiting = slug;
  const started = Date.now();
  const poll = () => {
    if(matchSlug() !== slug){ waiting = null; return; }
    if(findVideo()){
      waiting = null;
      mount(slug).catch(err => console.error('[Live Tag]', err));
      return;
    }
    if(Date.now() - started < 30000) setTimeout(poll, 300);
    else waiting = null;
  };
  poll();
}

function injectPageStyles(){
  if(document.getElementById('livetag-skin')) return;
  const style = document.createElement('style');
  style.id = 'livetag-skin';
  style.textContent = skinCss;
  document.head.appendChild(style);
  // @font-face does not work from inside a shadow root, so fonts load here.
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = FONTS;
  document.head.appendChild(link);
}

injectPageStyles();
sync();
setInterval(sync, 500);
window.addEventListener('popstate', sync);
