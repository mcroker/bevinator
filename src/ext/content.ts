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
import { setTeams, setHalf, fixTagMode } from '../tagging';
import { reviewPlayback } from '../review';
import { suggestFromTrack } from '../infer';
import { liveSpans, markZone, setExternalMarks } from '../track';
import { measureClick } from '../measure';
import { isSharing, joinSharing, patchEvent, putMark, sharedMatchExists, stopSharing } from '../sync/sync';
import type { StorageAdapter } from '../persistence';
import type { TimeSource, TrackMark } from '../types';
import { disconnect, onCommand, postVideo } from '../session/link';
import { hubBus } from '../session/bus';
import { getVideo, halfOf, halvesKnown, videoLabelAt, type VideoState } from '../session/video';
import { findVideo, halfStarts, loadCameraData, matchSlug, matchTeams, readMarkers } from './veo';
import { createVideoPlace, type VideoPlace } from './video-place';
import { createTimelineRows } from './timeline-rows';
import { createPlaylist } from './playlist';
import { mountPanel } from './ui/Panel';
import {
  answerTag, askSuggestion, askVeo, chooseInAsk, decideVeoNow, halfNow, measureControls, passKey, pressControl,
  pressMeasure, questionKey, tagOverlay, trackBand, trackControls, watchWhistles,
} from './passes';

const FONTS = 'https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700&display=swap';

/* Veo's markers sit a little ahead of the moment itself, by a different
   amount for each kind, so what Track takes from them comes this many
   seconds later. Half start is on the kick-off. */
const VEO_DELAYS: [RegExp, number][] = [
  [/^half start$/i, 0],
  [/^half end$/i, 3],
  [/^try$/i, 3],
  [/^conversion$/i, 3],
  [/^lineout$/i, 3],
  [/^scrum$/i, 3],
];
const delayFor = (label: string) => VEO_DELAYS.find(([re]) => re.test(label))?.[1] ?? 0;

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
   ('livetag') or the timeline ('livetag-timeline'). While a panel window
   is open the docked panel steps aside; a timeline window leaves it be. */
const hub = hubBus();
let panelWindows = 0;
chrome.runtime.onConnect.addListener(port => {
  if(!current || (port.name !== 'livetag' && port.name !== 'livetag-timeline')) return;
  hub.add(port);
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

  await startApp({
    timeSource: veoTime,
    storage: storageFor(slug),
    shareId: () => sharedIdFor(slug),
    session: {bus: hub, role: 'host'},
  });
  if(current !== entry) return; // navigated away while it was loading
  fixTagMode('detailed');
  // An autosave may have been left on another pass; always open on Tag.
  state.view = 'tag';

  const panel = mountPanel(host, {veo: true}, {
    hide: () => { hidden = true; layout(); },
    show: () => { hidden = false; layout(); },
    detach: () => { chrome.runtime.sendMessage({open: slug}).catch(() => {}); },
    timeline: () => { chrome.runtime.sendMessage({open: slug, kind: 'timeline'}).catch(() => {}); },
  });

  // Someone already shares this recording: follow it.
  sharedMatchExists(sharedIdFor(slug)).then(yes => {
    if(yes && current === entry) joinSharing(sharedIdFor(slug));
  });

  if(!state.team && !state.opp){
    const teams = matchTeams();
    if(teams) setTeams(teams[0], teams[1]);
  }

  /* ---- the video, as every window sees it ---- */

  let videoPlace: VideoPlace | null = null;
  let markers: VideoState['markers'] = [];
  /* The speed picked here sticks, even when Veo swaps its <video>. */
  let rate = 1;
  const sendVideo = () => {
    const v = findVideo();
    postVideo(v ? {
      t: v.currentTime, at: Date.now(), paused: v.paused, rate, muted: v.muted, duration: isFinite(v.duration) ? v.duration : 0,
      halfStarts: halfStarts(), markers, cam: videoPlace?.status() ?? null,
    } : null);
  };

  /* Track's Space: on to the next of Veo's events after the video's time,
     from 3 s before it so it can be seen forming, playing. */
  const nextVeoEvent = () => {
    const v = findVideo();
    if(!v) return;
    const next = readMarkers().map(m => ({label: m.label, t: m.seconds + delayFor(m.label)}))
      .filter(m => m.t > v.currentTime + 3.5).sort((a, b) => a.t - b.t)[0];
    if(!next){ say('track', 'No more Veo events after here.'); return; }
    v.currentTime = Math.max(0, next.t - 3);
    v.play().catch(() => {});
    say('track', 'Next: '+next.label);
  };

  /* What the windows ask of the video. */
  onCommand('seek', (s: number) => veoTime.seek(Number(s) || 0));
  onCommand('play', () => veoTime.play!());
  onCommand('pause', () => veoTime.pause!());
  onCommand('togglePlay', () => { const v = findVideo(); if(v){ if(v.paused) v.play().catch(() => {}); else v.pause(); } });
  onCommand('toggleMute', () => { const v = findVideo(); if(v) v.muted = !v.muted; });
  onCommand('skip', (d: number) => { const v = findVideo(); if(v) v.currentTime = Math.max(0, v.currentTime + (Number(d) || 0)); });
  onCommand('rate', (r: number) => { rate = Number(r) || 1; const v = findVideo(); if(v) v.playbackRate = rate; sendVideo(); });
  onCommand('nextVeoEvent', nextVeoEvent);
  onCommand('togglePlace', () => videoPlace?.togglePlace());
  onCommand('toggleLines', () => videoPlace?.toggleLines());
  onCommand('calibrate', () => videoPlace?.calibrate());
  onCommand('toggleAttack', () => videoPlace?.toggleAttack());

  /* The video's clicks, buttons, overlay and questions follow the pass on
     show, wherever it was chosen. */
  let clicksSig = '';
  function setVideoClicks(){
    const view = state.view;
    const sig = view+'|'+state.tagOverlay+'|'+state.tagNames+'|'+!!videoPlace;
    if(sig === clicksSig || !videoPlace) return;
    clicksSig = sig;
    videoPlace.setOverlay(view === 'track' ? trackBand : view === 'tag' && (state.tagOverlay || state.tagNames) ? tagOverlay : null);
    videoPlace.setControls(view === 'track' ? trackControls : view === 'measure' ? measureControls : null,
      view === 'track' ? pressControl : pressMeasure);
    videoPlace.setAsk(view === 'track' ? askVeo : view === 'tag' ? askSuggestion : null,
      view === 'track' ? decideVeoNow : answerTag, chooseInAsk);
    videoPlace.setClicks(
      view === 'track' ? (p, side) => markZone(p, side ?? undefined)
      : view === 'measure' ? p => measureClick(p)
      : null);
  }

  loadCameraData(slug).then(data => {
    if(!data || current !== entry) return;
    // The half of the frame being clicked, else the half being tagged.
    videoPlace = createVideoPlace(data, slug, halfNow, () => sendVideo());
    setVideoClicks();
    sendVideo();
  });

  /* Pass 2 plays live time only: the playlist jumps each stoppage. A
     question on screen when it would skip on: stop there instead, and
     make the jump once it's answered (passes.ts afterAnswer). */
  const playlist = createPlaylist(s => veoTime.seek(s), () => findVideo()?.pause(), next => {
    if(!questionKey() || !state.pauseAsk) return false;
    findVideo()?.pause();
    state.pausedForAsk = true;
    state.heldJump = next;
    changed();
    return true;
  });
  let spansSig = '';
  const followPlaylist = (v: HTMLVideoElement) => {
    if(state.view !== 'tag' || !isFinite(v.duration)){ if(spansSig){ playlist.set(null); spansSig = ''; } return; }
    const spans = liveSpans(v.duration);
    const sig = (state.liveOnly ? '' : 'off:')+spans.map(x => x.start.toFixed(1)+'-'+x.end.toFixed(1)).join(',');
    if(sig !== spansSig){
      spansSig = sig;
      playlist.set(state.liveOnly ? spans : null);
    }
    if(state.liveOnly) playlist.tick(v.currentTime, !v.paused);
  };

  /* Suggestions (infer.ts) are made as Track and Veo's markers come in,
     not only from Review's button: re-run whenever what they read from
     changes. Not before Veo's markers have had time to appear, or the
     suggestions from them would be taken out and made again. */
  let suggestSig = '', veoSettled = false, markerSig = '';
  const autoSuggest = () => {
    if(!veoSettled) return;
    const sig = markerSig+'#'+state.dismissed.length+'#'+
      state.marks.map(m => m.id+m.t+m.kind+m.value+(m.poss ?? '')+(m.how ?? '')+(m.reason ?? '')+(m.tv ?? '')).join('|')+'#'+
      state.events.map(e => e.id+e.type+e.half+(e.outcome ?? '')+(e.videoTime ?? '')+(e.auto ? 'a' : '')+(e.attrs?.side ?? '')+(e.attrs?.by ?? '')).join('|');
    if(sig === suggestSig) return;
    suggestSig = sig;
    if(suggestFromTrack()) changed();
  };
  const settleTimer = setTimeout(() => { veoSettled = true; autoSuggest(); }, 6000);

  /* Veo's set pieces and scores count straight away, provisionally; in
     Track each is accepted (✓, Enter) or dismissed (✕, gone for good). */
  let veoMarks: TrackMark[] = [];
  const applyVeo = () => setExternalMarks(veoMarks.filter(m => !state.dismissed.includes(m.id)));

  /* Whatever changes, from any window: Veo's markers dismissed, the pass
     switched, suggestions to make. */
  let decisionsSig = '';
  const unsub = subscribe(() => {
    if(current !== entry) return;
    const d = state.dismissed.join()+'#'+state.accepted.join();
    if(d !== decisionsSig){ decisionsSig = d; applyVeo(); }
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
    followPlaylist(v);
    if(state.view === 'review') reviewPlayback(v.currentTime, !v.paused);
    const starts = halfStarts();
    if(!halvesKnown(starts)) return;
    let dirty = rehalveEvents(starts);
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
    markers = ms.map(m => ({label: m.label, seconds: m.seconds}));
    if(ms.length) veoSettled = true;
    const starts = halfStarts(ms);
    const at = (raw: number, label: string) => {
      const s = Math.max(0, raw + delayFor(label));
      const h = halfOf(s, starts);
      return {half: h, t: s, time: fmtClock(starts.length ? s - (starts[h - 1] ?? 0) : s)};
    };
    // Ids by time, not by place in Veo's list, so an accepted or dismissed
    // one stays so when Veo adds markers.
    veoMarks = ms.flatMap((m): TrackMark[] => {
      const i = Math.round(m.seconds * 10);
      if(/^half (start|end)$/i.test(m.label)) return [{id: 'veo-half-'+i, kind: 'period', value: /start/i.test(m.label) ? 'start' : 'end', ...at(m.seconds, m.label)}];
      if(/^(try|conversion)$/i.test(m.label)) return [{id: 'veo-score-'+i, kind: 'ball', value: 'dead', label: /^try$/i.test(m.label) ? 'Try' : 'Conversion', ...at(m.seconds, m.label)}];
      // Veo's lineouts and scrums are the restart: the ball goes live.
      if(/^lineout$/i.test(m.label)) return [{id: 'veo-lo-'+i, kind: 'ball', value: 'live', how: 'throw', ...at(m.seconds, m.label)}];
      if(/^scrum$/i.test(m.label)) return [{id: 'veo-sc-'+i, kind: 'ball', value: 'live', how: 'feed', ...at(m.seconds, m.label)}];
      return [];
    });
    applyVeo();
    onTime();
    changed();
  };
  readVeo();
  const veoTimer = setInterval(readVeo, 2000);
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
    unsub();
    videoPlace?.destroy();
    timelineRows.destroy();
    clearInterval(veoTimer);
    clearInterval(videoTimer);
    clearTimeout(settleTimer);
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
