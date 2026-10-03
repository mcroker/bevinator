/* Live Tag inside Veo's match page: a panel down the right-hand side,
   isolated in a shadow root, tagging against Veo's own video. */

import appHtml from '../../index.html?raw';
import appCss from '../styles.css?inline';
import extCss from './ext.css?inline';
import skinCss from './veo-skin.css?inline';
import { mountApp } from '../app';
import { fmtClock, paintClock } from '../clock';
import { onMetaChange, setHalf, setTab } from '../tagging';
import { $input, oppName, teamName } from '../dom';
import { state } from '../state';
import { render } from '../render';
import type { StorageAdapter } from '../persistence';
import type { HalfNum, TimeSource } from '../types';
import { findVideo, halfStarts, loadCameraData, matchSlug, matchTeams, readMarkers } from './veo';
import { createVideoPlace, type VideoPlace } from './video-place';
import { createTimelineRows } from './timeline-rows';

const FONTS = 'https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@500;600;700&display=swap';

/* The app's markup is index.html's body, minus the web build's script tag. */
const BODY = appHtml.slice(appHtml.indexOf('<body>') + 6, appHtml.lastIndexOf('<script'));

/* styles.css is written for a whole page. In a shadow root :root and body
   match nothing, and viewport media queries would see the full-width Veo
   window rather than our narrow column — so they become container queries
   on the panel itself. */
const PANEL_CSS = appCss
  .replace(/:root\s*\{/g, ':host{')
  .replace(/(^|\})\s*body\s*\{/g, '$1 .lt-body{')
  .replace(/@media\s*\(max-width/g, '@container (max-width')
  + extCss;

const VEO_EVENTS_CARD = `
  <details class="card veo-events" id="veoEvents">
    <summary>Veo events <span class="ve-count" id="veoEventCount"></span></summary>
    <p class="ve-note">Detected by Veo. Tap one to watch from just before it, then tag what happened.</p>
    <div class="ve-list" id="veoEventList"></div>
  </details>`;

const PANEL_HEAD = `
  <div class="lt-head">
    <span>Live Tag</span>
    <button class="lt-hide" data-action="hidePanel" title="Hide Live Tag and show Veo full width">Hide ›</button>
  </div>`;

/* Replaces the web build's Match button and Stats & Export tab. Tagging
   needs no half choice here: each tag takes its half from the video. */
const VIEW_BAR = `
  <div class="lt-views">
    <button class="lt-view active" data-action="showView" data-arg="tag">Tagging</button>
    <button class="lt-view" data-action="showView" data-arg="stats">Stats</button>
    <button class="lt-view" data-action="showView" data-arg="details">Match Details</button>
  </div>`;

/* The team names and score are set once and glanced at, so in the narrow
   panel they move here from above the tagging buttons. */
const DETAILS_CARD = `
  <div class="card lt-details">
    <h3>Match Details</h3>
    <div class="meta-inputs lt-names"></div>
  </div>`;

/* The half beside the match time on Tagging. Read-only once Veo has
   marked both halves; until then it is the manual H1/H2 choice. */
const HALF_BADGE = `
  <span class="lt-half">
    <span class="lt-half-now" id="ltHalfNow" title="From Veo's Half start markers">H1</span>
    <button data-action="pickHalf" data-arg="1">H1</button>
    <button data-action="pickHalf" data-arg="2">H2</button>
  </span>`;

/* Above the map tools. Shown once Veo's camera data has loaded. */
const VIDEO_MAP_BAR = `
  <div class="lt-vidmap">
    <div class="lt-vidmap-btns">
      <button id="ltPlaceBtn" data-action="toggleVideoPlace">Place on video</button>
      <button id="ltLinesBtn" data-action="toggleVideoLines">Show lines</button>
      <button id="ltCalBtn" data-action="calibrateVideo">Calibrate</button>
      <button id="ltAttackBtn" data-action="toggleAttack" title="Which end we attack in the first half, as the camera sees it. Maps are drawn with our attack going up.">H1 attack ?</button>
    </div>
    <p class="lt-vidmap-hint" id="ltVidHint"></p>
    <p class="lt-vidmap-msg" id="ltVidMsg"></p>
  </div>`;

/* Shown in place of the panel while it is hidden. */
const PANEL_TAB = '<button class="lt-tab" data-action="showPanel" title="Show Live Tag">Live Tag</button>';

let current: { slug: string; host: HTMLElement; cleanup: () => void } | null = null;

/* Hiding only collapses the panel: it stays mounted, so tags, autosave and
   the half-following carry on. Kept across matches for the session. */
let hidden = false;

function setHidden(h: boolean){
  hidden = h;
  current?.host.classList.toggle('lt-hidden', h);
  document.documentElement.classList.toggle('livetag-on', !!current && !h);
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

/* Tag times read as match time within the half (video time less that
   half's kick-off), the way analysts talk about a game. With no half
   markers it is plain video time. */
function halfOf(t: number, starts: number[]): 1 | 2 {
  return starts.length > 1 && t >= starts[1] ? 2 : 1;
}

/* Both "Half start" markers are needed to tell the halves apart. With
   fewer, the H1/H2 buttons stay as the fallback. */
const halvesKnown = (starts: number[]) => starts.length > 1;

/* Events tagged before Veo marked the halves, or on the wrong manual
   button, take their half from where they sit in the video. */
function rehalveEvents(starts: number[]): boolean {
  let changed = false;
  for(const e of state.events){
    if(e.videoTime == null) continue;
    const h = halfOf(e.videoTime, starts);
    if(e.half !== h){ e.half = h; changed = true; }
  }
  return changed;
}

const veoTime: TimeSource = {
  seconds: () => findVideo()?.currentTime ?? 0,
  label: () => {
    const t = findVideo()?.currentTime ?? 0;
    const starts = halfStarts();
    if(!starts.length) return fmtClock(t);
    return fmtClock(t - starts[halfOf(t, starts) - 1]);
  },
  seek: s => { const v = findVideo(); if(v) v.currentTime = s; },
  half: () => {
    const v = findVideo();
    const starts = halfStarts();
    return v && halvesKnown(starts) ? halfOf(v.currentTime, starts) : null;
  },
};

function paintVeoEvents(root: ShadowRoot){
  const markers = readMarkers();
  const list = root.getElementById('veoEventList')!;
  root.getElementById('veoEventCount')!.textContent = markers.length ? '· '+markers.length : '';
  list.innerHTML = markers.length
    ? markers.map(m =>
        '<button class="ve" data-action="seekVeo" data-arg="'+m.seconds.toFixed(1)+'">'+
        '<span class="lt">'+fmtClock(m.seconds)+'</span>'+m.label.replace(/</g,'&lt;')+'</button>').join('')
    : '<div class="empty">No Veo events on this recording yet.</div>';
}

async function mount(slug: string){
  const host = document.createElement('div');
  host.id = 'livetag-host';
  document.body.appendChild(host);
  const entry = {slug, host, cleanup: () => {}};
  current = entry;
  const root = host.attachShadow({mode: 'open'});
  root.innerHTML = '<style>'+PANEL_CSS+'</style><div class="lt-body"><div class="lt-scroll">'+PANEL_HEAD+BODY+'</div></div>'+PANEL_TAB;
  root.querySelector('.topstrip')!.insertAdjacentHTML('afterend', VEO_EVENTS_CARD);
  const app = root.querySelector('.app')!;
  app.insertAdjacentHTML('afterbegin', VIEW_BAR);
  // Moved, not copied, so the ids the app looks up stay unique.
  root.querySelector('.topstrip')!.insertAdjacentHTML('afterend', DETAILS_CARD);
  const details = root.querySelector('.lt-details')!;
  root.querySelectorAll('header .named-input').forEach(el => details.querySelector('.lt-names')!.appendChild(el));
  details.appendChild(root.querySelector('.scorebar')!);
  // One "Live Tag" title, the panel's, carrying the app's version.
  root.querySelector('.lt-head span')!.appendChild(root.querySelector('.brand .ver')!);
  root.querySelector('#matchTime')!.insertAdjacentHTML('afterend', HALF_BADGE);
  root.querySelector('#panel-maps .map-meta')!.insertAdjacentHTML('afterend', VIDEO_MAP_BAR);
  app.classList.add('veo-mode');
  setHidden(hidden);

  // Keys typed into the panel must not reach Veo's shortcut handlers.
  for(const type of ['keydown','keyup','keypress']){
    host.addEventListener(type, e => e.stopPropagation());
  }

  /* Stats opens on the whole match; its H1 / H2 / Match buttons only
     filter what is shown. Coming back to Tagging returns to the tab and
     half you left, unless the video says which half. Match Details leaves
     the half alone. */
  let view = 'tag';
  let lastTab = 'defence';
  let lastHalf: HalfNum = 1;
  const tabBtn = (name: string) => root.querySelector('.tab[data-arg="'+name+'"]')!;
  const paintHalf = () => {
    if(state.currentHalf === 'all') return;
    root.getElementById('ltHalfNow')!.textContent = 'H'+state.currentHalf;
    root.querySelectorAll<HTMLElement>('.lt-half button').forEach(b => b.classList.toggle('active', b.dataset.arg === String(state.currentHalf)));
  };
  const showView = (next: string) => {
    if(view === 'tag'){
      const tab = root.querySelector<HTMLElement>('.tab.active')?.dataset.arg;
      if(tab && tab !== 'stats') lastTab = tab;
      if(state.currentHalf !== 'all') lastHalf = state.currentHalf;
    }
    view = next;
    root.querySelectorAll<HTMLElement>('.lt-view').forEach(b => b.classList.toggle('active', b.dataset.arg === next));
    app.classList.toggle('stats-view', next === 'stats');
    app.classList.toggle('details-view', next === 'details');
    if(next === 'stats'){
      setHalf('all');
      setTab('stats', tabBtn('stats'));
    } else if(next === 'tag'){
      setHalf(veoTime.half!() ?? lastHalf);
      setTab(lastTab, tabBtn(lastTab));
      paintHalf();
    }
  };

  let videoPlace: VideoPlace | null = null;
  await mountApp({
    root,
    timeSource: veoTime,
    storage: storageFor(slug),
    extraActions: {
      seekVeo: arg => veoTime.seek(Number(arg) - 5),
      hidePanel: () => setHidden(true),
      showPanel: () => setHidden(false),
      showView,
      pickHalf: arg => { setHalf(Number(arg) as HalfNum); paintHalf(); },
      toggleVideoPlace: () => videoPlace?.togglePlace(),
      toggleVideoLines: () => videoPlace?.toggleLines(),
      calibrateVideo: () => videoPlace?.calibrate(),
      toggleAttack: () => videoPlace?.toggleAttack(),
    },
  });
  if(!host.isConnected) return; // navigated away while it was loading

  loadCameraData(slug).then(data => {
    if(!data || current !== entry) return;
    // The half of the frame being clicked, else the half being tagged.
    videoPlace = createVideoPlace(root, data, slug, () => veoTime.half!() ?? (state.currentHalf === 2 ? 2 : 1));
    app.classList.add('has-camera');
  });

  // An autosave may have been left in Match view; always open on Tagging.
  showView('tag');

  $input('matchTime').readOnly = true;
  if(!teamName() && !oppName()){
    const teams = matchTeams();
    if(teams){
      $input('teamName').value = teams[0];
      $input('oppName').value = teams[1];
      onMetaChange();
    }
  }

  // Follow the video: the time display, and the half once Veo has marked them.
  const timeLabel = root.querySelector('label[for="matchTime"]')!;
  const onTime = () => {
    const v = findVideo();
    if(!v) return;
    paintClock();
    const starts = halfStarts();
    const known = halvesKnown(starts);
    const h = halfOf(v.currentTime, starts);
    app.classList.toggle('no-halves', !known);
    // With no half markers the time is plain video time.
    timeLabel.textContent = known ? 'Match time' : 'Video time';
    if(!known){ paintHalf(); return; }
    let dirty = rehalveEvents(starts);
    // On Stats the half buttons pick what to show, so playback leaves them be.
    if(state.currentHalf !== 'all' && !app.classList.contains('stats-view') && h !== state.currentHalf){
      setHalf(h, true);
      dirty = true;
    }
    if(dirty) render();
    paintHalf();
  };
  /* Media events don't bubble, but they can be caught on the way down.
     Listening on the document (capture) keeps working when Veo swaps its
     <video> element, which it does while a recording loads. */
  const fromVeoVideo = (fn: () => void) => (e: Event) => { if(e.target === findVideo()) fn(); };
  const onTimeEvt = fromVeoVideo(onTime);
  const onMeta = fromVeoVideo(() => paintVeoEvents(root));
  document.addEventListener('timeupdate', onTimeEvt, true);
  document.addEventListener('seeked', onTimeEvt, true);
  // 'seeking' already carries the target time, so the half is right even
  // while a long jump is still buffering.
  document.addEventListener('seeking', onTimeEvt, true);
  document.addEventListener('loadedmetadata', onMeta, true);
  root.getElementById('veoEvents')!.addEventListener('toggle', () => paintVeoEvents(root));
  paintVeoEvents(root);
  onTime();
  const timelineRows = createTimelineRows(s => veoTime.seek(s));

  entry.cleanup = () => {
    videoPlace?.destroy();
    timelineRows.destroy();
    document.removeEventListener('timeupdate', onTimeEvt, true);
    document.removeEventListener('seeked', onTimeEvt, true);
    document.removeEventListener('seeking', onTimeEvt, true);
    document.removeEventListener('loadedmetadata', onMeta, true);
  };
}

function unmount(){
  if(!current) return;
  current.cleanup();
  current.host.remove();
  current = null;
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
