/* The session's host for a recording on a video source: the window that
   has the video, so it owns everything that follows or drives it — the
   time, the source's cues, the overlays and buttons on the picture, the
   pass keys, what each pass plays — plus the autosave. It reads the source
   only through its interface (source.ts), so any source runs the same way:
   Veo in the extension (content.ts mounts it), a fake one in the harness.
   A capability the source lacks is simply never there: no cues, no camera
   (no placing on the video), no match info (Setup asks). */

import { setSport } from '../sportChoice';
import type { SportKey } from '../sports';
import { startApp } from '../app';
import { state } from '../state';
import { changed, subscribe } from '../store';
import { say } from '../flash';
import { setDate, setTeams, setTime, setHalf, fixTagMode } from '../tagging';
import { setCameraLook, suggestFromTrack, suggestLog } from '../engines';
import { setExternalMarks } from '../track';
import { matchLoaded } from '../sync/sync';
import type { StorageAdapter } from '../persistence';
import type { TrackMark } from '../types';
import { disconnect, onCommand, postVideo } from '../session/link';
import type { Bus } from '../session/bus';
import { getVideo, periodOf, periodsKnown, type VideoState } from '../session/video';
import { cueAt, cueTrackMarks, cueWindowMarkers, periodStarts, ownStart, playerTime, rehalveEvents, setCues, whenFrom, withinVideo } from './cues';
import type { Player, SourceInfo, VideoSource } from './source';
import { movePlace } from '../measure';
import { createVideoPlace, type VideoPlace } from './video-place';
import { createPlayFollower } from './play';
import { mountPanel, type PanelControls } from './ui/Panel';
import { startPad } from './pad';
import type { PadLink } from '../padLink';
import type { Env } from '../ui/hooks';
import { PASS_DEFS, halfNow, openingPass, passKey, videoOverlay, videoPins, viewSets, watchScan } from './passes';

/** What differs between the builds that host a recording. */
export interface HostDeps {
  storage: StorageAdapter;
  bus: Bus;
  /** Where the panel goes, and its controls (Hide / Show). */
  panel: {el: HTMLElement; env: Env; controls: PanelControls};
  /** Opens the pad's link, once the recording has mounted: opened before,
      a mount given up (the page moved on) left it open for good. */
  pad?: () => PadLink;
  /** Still the recording on show (the page may have moved on while loading). */
  isCurrent(): boolean;
  /** Right after the session starts, before the panel mounts: the build's
      windows, sign-in, the club. */
  afterStart?(): void;
  /** Setup's Set sport: keep the sport where this build's boot reads it (content.ts, harness.tsx), before the page reloads. */
  keepSport?(key: SportKey): void | Promise<void>;
}

/** Mounts the app on a recording. Returns its cleanup, or null if the
    recording went away while it loaded. */
export async function mountRecording(source: VideoSource, key: string, deps: HostDeps): Promise<(() => void) | null> {
  const player = (): Player | null => source.player();
  const time = playerTime(player);
  setCues(() => source.cues?.() ?? []);

  // Never opened on this browser: start on Setup (names, date, calibration).
  const firstVisit = !(await deps.storage.load());
  await startApp({timeSource: time, storage: deps.storage, session: {bus: deps.bus, role: 'host'}});
  if(!deps.isCurrent()) return null;
  fixTagMode('detailed');
  // Until what decides the opening pass has loaded (below): Setup on a
  // first visit, else Tag (an autosave may have been left on another pass).
  state.view = firstVisit ? 'setup' : 'tag';
  deps.afterStart?.();

  const panel = mountPanel(deps.panel.el, deps.panel.env, deps.panel.controls);
  const stopPad = deps.pad ? startPad(deps.pad()) : () => {};

  /* ---- the video, as every window sees it ---- */

  let videoPlace: VideoPlace | null = null;
  let noCam = !source.camera; // no camera data for this recording
  let markers: VideoState['markers'] = [];
  let info: SourceInfo | null = null;
  const sendVideo = () => {
    const p = player();
    postVideo(p ? {
      t: p.time(), at: Date.now(), paused: p.paused(), rate: p.rate(), muted: p.muted(), duration: p.duration(), status: p.status(),
      periodStarts: periodStarts(), markers, cam: videoPlace?.status() ?? null, noCam,
      source: {name: source.name, cues: !!source.cues, camera: !!source.camera, rates: p.rates, ...(info?.score ? {score: info.score} : {})},
    } : null);
  };

  /* Track's ⇧→ / ⇧←: on (or back) to the next of the source's cues from
     the video's time, from 3 s before it so it can be seen forming,
     playing. Back skips the one just jumped to, so presses step through. */
  const nextCue = (dir: number) => {
    const p = player();
    if(!p) return;
    const now = p.time();
    const cs = (source.cues?.() ?? []).map(c => ({label: c.label, t: cueAt(c)})).sort((a, b) => a.t - b.t);
    const next = dir < 0 ? cs.filter(c => c.t - 3 < now - 1).pop() : cs.find(c => c.t > now + 3.5);
    if(!next){ say('track', dir < 0 ? 'No '+source.name+' events before here.' : 'No more '+source.name+' events after here.'); return; }
    p.seek(Math.max(0, next.t - 3));
    p.play();
    say('track', (dir < 0 ? 'Back to: ' : 'Next: ')+next.label);
  };

  /* What the windows ask of the video. */
  onCommand('seek', (s: number) => time.seek(Number(s) || 0));
  onCommand('play', () => time.play!());
  onCommand('pause', () => time.pause!());
  onCommand('togglePlay', () => { const p = player(); if(p){ if(p.paused()) p.play(); else p.pause(); } });
  onCommand('toggleMute', () => { const p = player(); if(p) p.setMuted(!p.muted()); });
  // Kept within the video (withinVideo): its very end would end Veo's player.
  onCommand('skip', (d: number) => {
    const p = player(); if(!p) return;
    p.seek(withinVideo(p, p.time() + (Number(d) || 0)));
  });
  // Only a speed the player can do: the nearest it has.
  onCommand('rate', (r: number) => {
    const p = player(); if(!p) return;
    const want = Number(r) || 1;
    p.setRate(p.rates.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a, 1));
    sendVideo();
  });
  onCommand('nextVeoEvent', (d: number) => nextCue(Number(d) || 1));
  onCommand('togglePlace', () => videoPlace?.togglePlace());
  onCommand('toggleLines', () => videoPlace?.toggleLines());
  onCommand('toggleZoneLines', () => videoPlace?.toggleZoneLines());
  onCommand('calibrate', () => videoPlace?.calibrate());
  onCommand('toggleAttack', () => videoPlace?.toggleAttack());
  onCommand('setSport', (key: unknown) => { void setSport(key, k => deps.keepSport?.(k)); });

  /* The video's clicks, buttons and overlay follow the pass on
     show, wherever it was chosen. */
  let clicksSig = '';
  function setVideoClicks(){
    const view = state.view, v = PASS_DEFS[view].video ?? {};
    // A pass may take clicks only while something wants placing, so that
    // otherwise a click on the video is the source's own.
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

  const p0 = player();
  if(source.camera && p0) source.camera(key).then(model => {
    if(!deps.isCurrent()) return;
    if(!model){ noCam = true; sendVideo(); return; }
    // The half of the frame being clicked, else the half being tagged.
    videoPlace = createVideoPlace(model, p0, key, halfNow, () => sendVideo(), () => periodStarts()[0] ?? null);
    const vp = videoPlace;
    setCameraLook(t => vp.lookAt(t));
    setVideoClicks();
    autoSuggest();
    sendVideo();
  });

  /* What the source's records say of the match: the names, and the date
     and kick-off time from the recording's start plus the first half's
     (whenFrom). Each only where the match has none, and once the club's
     copy is in (its own may be there). A date or time this filled in
     follows a half start moved later (Confirm's Time row, Trace's own);
     one typed by hand is kept. */
  let infoIn = !source.info, auto = {date: '', time: ''};
  source.info?.(key).then(i => { info = i; infoIn = true; if(deps.isCurrent()){ defaults(); sendVideo(); } });
  function defaults(){
    if(!info || !matchLoaded()) return;
    if(!state.team && !state.opp && info.teams) setTeams(info.teams[0], info.teams[1]);
    const w = whenFrom(info, periodStarts()[0]);
    if(w.date && state.date !== w.date && (!state.date || state.date === auto.date)) setDate(w.date);
    if(w.time && state.time !== w.time && (!state.time || state.time === auto.time)) setTime(w.time);
    auto = {date: w.date || auto.date, time: w.time || auto.time};
  }

  /* Each pass plays what its video control's filter says (play.ts). */
  const followPlay = createPlayFollower(s => time.seek(s), () => player()?.pause());

  /* Suggestions are made as Trace and the source's cues come in, not only
     from Review's button: re-run whenever what they read from changes. Not
     before the cues have been read (or a minute has gone by, for a
     recording without any): until then every rule that reads them (Veo's
     set pieces and scores, turnovers, a penalty's option, the goal kicks'
     time) would work from too little, and on a club match that reaches
     everyone. Veo can take a while to draw them, longer in a background
     tab. A source with no cues has nothing to wait for. */
  let suggestSig = '', cuesSettled = !source.cues, cueSig = '';
  const autoSuggest = () => {
    if(!cuesSettled) return;
    // The camera says whose a try or conversion was (engines/veo.ts cameraSide).
    const sig = cueSig+'#'+state.dismissed.length+'#'+!!videoPlace+(state.camera.attack ?? '')+(state.camera.cal ? JSON.stringify(state.camera.cal) : '')+'#'+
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
  const settleTimer = setTimeout(() => { cuesSettled = true; autoSuggest(); }, 60_000);

  /* The cues: evidence for the events the rules suggest from them
     (engines/veo.ts); their half starts and ends are Trace's halves. One
     dismissed stays out, so no suggestion comes back. */
  let cueMarks: TrackMark[] = [];
  const applyCues = () => setExternalMarks(cueMarks.filter(m => !state.dismissed.includes(m.id)));

  /* Whatever changes, from any window: cues dismissed, the pass switched,
     suggestions to make, the date and time to default. */
  let decisionsSig = '';
  const unsub = subscribe(() => {
    if(!deps.isCurrent()) return;
    // Trace's own half starts set the halves when the source has none (periodStarts).
    const d = state.dismissed.join()+'#'+state.accepted.join()+'#'+JSON.stringify(state.veoTimes)+'#'+ownStart(1)+'/'+ownStart(2);
    // Read the cues afresh: a half start rejected, restored or moved
    // moves the halves the others fall in.
    if(d !== decisionsSig){ decisionsSig = d; cueSig = ''; readCues(); }
    setVideoClicks();
    autoSuggest();
    defaults();
  });

  // Follow the video: the half once the source has marked them, the
  // playlist, the scan.
  const onTime = () => {
    const p = player();
    if(!p) return;
    sendVideo();
    watchScan(); // before the playlist jumps the dead spell
    followPlay(p.time(), !p.paused(), p.duration());
    const starts = periodStarts();
    if(!periodsKnown(starts)) return;
    // As the suggestions: not from a club match that's still loading.
    let dirty = matchLoaded() && rehalveEvents(starts);
    // On Stats the half buttons pick what to show, so playback leaves them be.
    const h = periodOf(p.time(), starts);
    if(state.currentHalf !== 'all' && state.view !== 'stats' && h !== state.currentHalf){ setHalf(h, true); dirty = true; }
    if(dirty) changed();
  };
  const unwatch = p0 ? p0.watch(what => what === 'time' ? onTime() : sendVideo()) : () => {};
  // Playing, the windows run their clocks on from the last report; this
  // keeps them from drifting between time updates.
  const videoTimer = setInterval(() => { if(getVideo() && !getVideo()!.paused) sendVideo(); }, 1000);

  /* A source may mark its cues a while after the video loads, and add to
     them (Veo does), so they're re-read every couple of seconds rather
     than only on a time update (which a paused video never sends). */
  const readCues = () => {
    const cs = source.cues?.() ?? [];
    const sig = cs.map(c => c.label+c.seconds.toFixed(1)).join('|');
    if(sig === cueSig) return;
    cueSig = sig;
    markers = cueWindowMarkers(cs);
    if(cs.length) cuesSettled = true;
    cueMarks = cueTrackMarks(cs);
    applyCues();
    onTime();
    changed();
  };
  readCues();
  const cueTimer = source.cues ? setInterval(readCues, 2000) : undefined;

  /* The pass to open on (passes.ts openingPass), once the club's copy,
     the cues, the camera and the match info are in (or have had long
     enough): Setup while it isn't done, else Confirm's first cue to
     confirm, else Tag. Not if a pass was picked meanwhile: here (even
     the one on show, so a click on Setup isn't taken back) or in another
     window (the view changed). */
  const provisional = state.view, picks = viewSets(), openedAt = Date.now();
  const openTimer = setInterval(() => {
    if(!deps.isCurrent()){ clearInterval(openTimer); return; }
    const late = Date.now() - openedAt > 90_000;
    if(!late && !(cuesSettled && infoIn && matchLoaded() && (videoPlace || noCam))) return;
    clearInterval(openTimer);
    if(state.view !== provisional || viewSets() !== picks) return;
    const cam = videoPlace?.status();
    openingPass(!!(state.team && state.opp && state.date && (!cam || (cam.calibrated && cam.attack))));
  }, 500);

  /* Pass keys, wherever the focus is on this page: caught before the
     page's own shortcuts see them. */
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

  return () => {
    disconnect();
    panel.react.unmount();
    stopPad();
    unsub();
    unwatch();
    videoPlace?.destroy();
    setCameraLook(null);
    clearInterval(cueTimer);
    clearInterval(videoTimer);
    clearTimeout(settleTimer);
    clearInterval(openTimer);
    setExternalMarks([]);
    setCues(() => []);
    for(const type of ['keydown', 'keyup', 'keypress'] as const) document.removeEventListener(type, onKey, true);
  };
}
