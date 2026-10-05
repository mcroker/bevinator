/* Live Tag inside Veo's match page: a panel down the right-hand side,
   isolated in a shadow root, tagging against Veo's own video. */

import appHtml from '../../index.html?raw';
import appCss from '../styles.css?inline';
import extCss from './ext.css?inline';
import skinCss from './veo-skin.css?inline';
import { mountApp } from '../app';
import { fmtClock, paintClock } from '../clock';
import { setPieceGuess } from '../infer';
import { fixTagMode, log, onMetaChange, removeEvent, saveEdit, undoLast, setHalf, setTab, setWorkflow } from '../tagging';
import { PLAYER_TYPE_CHOICES, addPlayer, nextPlayerEvent, openPlayerEvent, playerList, playerName, playerTag, removePlayer, selectPlayerEvent, setPlayerType, setSquadFromText, squadText, toName } from '../players';
import { currentStep, locateList, measureChoose, measureClick, noRuck, pendingStep, ruckDone, ruckList, selectMeasure, selectRuck, skipMeasure, timeRuck, toLocate } from '../measure';
import { def, eventLabel, eventSide, isSuggested, needsInfo, optionName, shortName } from '../catalogue';
import { $input, oppName, teamName } from '../dom';
import { state } from '../state';
import { render } from '../render';
import { followVideo, openReview, reviewAccept, setReviewQueue } from '../review';
import { inferStoppage, suggestFromTrack } from '../infer';
import { createPlaylist } from './playlist';
import { undoGroup } from '../undo';
import type { StorageAdapter } from '../persistence';
import type { HalfNum, Stoppage, TagEvent, TimeSource, TrackMark } from '../types';
import { findVideo, halfStarts, loadCameraData, matchSlug, matchTeams, readMarkers } from './veo';
import { createVideoPlace, type VideoPlace } from './video-place';
import { createTimelineRows } from './timeline-rows';
import { createLogList } from './log-list';
import { isSharing, joinSharing, patchEvent, pushDismissed, putMark, sharedMatchExists, stopSharing } from '../sync/sync';
import { STOPPAGES, setStoppageReason, liveSpans, halfOver, markRestart, contextAt, isExternal, markLabel, markPeriod, marksIn, markZone, markDead, markDeadKick, markRestartKick, moveMark, setMarkPoss, removeAllMarks, removeMark, setExternalMarks, toggleMatchClock, zoneName } from '../track';
import { escapeXml } from '../maps/tools';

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
    <summary>Veo events <span class="ve-count" id="veoEventCount"></span> <span class="info" tabindex="0" data-tip="Detected by Veo. Tap one to watch from just before it, then tag what happened." aria-label="Detected by Veo. Tap one to watch from just before it, then tag what happened."></span></summary>
    <div class="ve-list" id="veoEventList"></div>
  </details>`;

const PANEL_HEAD = `
  <div class="lt-head">
    <span>Live Tag</span>
    <button class="lt-hide" data-action="hidePanel" title="Hide Live Tag and show Veo full width">Hide ›</button>
  </div>`;

/* The passes in order: Setup, Track (pass 1: where the ball is, whose it
   is, live or dead, clock), Tag (pass 2: what happened), Review (pass 3:
   outcomes and details), Locate (4), Rucks (5), Players (6), then Stats
   (7). The Simplified workflow is
   just Tag and Review. They replace the web build's Match
   button and its Review and Stats & Export tabs. Tagging needs no half
   choice here: each tag takes its half from the video. */
const PASSES: [string, string, string, string][] = [
  ['setup', '0', 'Setup', 'Pass 0 · teams, calibration, attack direction, squad, timing'],
  ['track', '1', 'Track', 'Pass 1 · at speed: where the ball is, whose, dead or live, the clock'],
  ['tag', '2', 'Tag', 'Pass 2 · live time only: tap what happens (R for a ruck)'],
  ['review', '3', 'Review', 'Pass 3 · only what still needs an outcome or detail'],
  ['measure', '4', 'Locate', 'Pass 4 · where penalties, kicks, goal kicks and restarts were'],
  ['rucks', '5', 'Rucks', 'Pass 5 · ruck speed: R when the ball comes out'],
  ['players', '6', 'Players', 'Pass 6 · who was involved'],
  ['stats', '7', 'Stats', 'Stats, observations and exports'],
];
const VIEW_BAR = '<div class="lt-views">'+PASSES.map(([key, n, name, title]) =>
  '<button class="lt-view'+(key === 'tag' ? ' active' : '')+'" data-action="showView" data-arg="'+key+'" title="'+title+'">'+
  (n ? '<b>'+n+'</b>' : '')+'<span>'+name+'</span></button>').join('')+'</div>';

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

/* Phase 0: what to get right once per recording before tagging. The team
   names and score are set once and glanced at, so in the narrow panel they
   move here from above the tagging buttons. Each row says whether it's
   done; most come from Veo. */
const SETUP_CARD = `
  <div class="card lt-details">
    <h3>Setup</h3>
    <div class="meta-inputs lt-names"></div>
    <ul class="lt-check">
      <li id="ltChkTeams"><span class="ck"></span><span class="ct">Team names</span><span class="cs"></span></li>
      <li id="ltChkHalves"><span class="ck"></span><span class="ct">Halves</span><span class="cs"></span></li>
      <li id="ltChkCal" class="lt-cam"><span class="ck"></span><span class="ct">Pitch calibration</span><span class="cs"></span>
        <button data-action="calibrateVideo">Calibrate</button></li>
      <li id="ltChkAttack" class="lt-cam"><span class="ck"></span><span class="ct">H1 attack direction</span><span class="cs"></span>
        <button data-action="toggleAttack">Swap</button></li>
      <li class="lt-chk-mode"><span class="ck">·</span><span class="ct">Workflow</span>
        <span class="mode-toggle" title="Full: Track → Tag → Review → Measure → Players. Simplified: Tag → Review.">
          <button data-action="setWorkflow" data-arg="full">Full</button>
          <button data-action="setWorkflow" data-arg="reduced">Simplified</button>
        </span></li>
    </ul>
    <p class="lt-vidmap-msg" id="ltSetupMsg"></p>
    <div class="lt-squad">
      <div class="gh">Squad <span class="info" tabindex="0" data-tip="One player a line: shirt number, then name (e.g. 9 Sam). Players picks names from this. Shared with everyone on the match."></span></div>
      <textarea id="ltSquad" rows="6" placeholder="1 Alex&#10;2 Jo&#10;…" spellcheck="false"></textarea>
      <div class="gh">Players asks who for <span class="info" tabindex="0" data-tip="The kinds of event Players (pass 6) plays, to type in who was involved."></span></div>
      <div class="lt-ptypes" id="ltPlayerTypes"></div>
    </div>
  </div>`;

/* Playback for Track and Measure, which are quickest done at speed. */
const RATES = [1, 1.5, 2, 3];
const ICON = {
  play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>',
  pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>',
  sound: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.5v11L5 10H2z"/><path d="M11 5.2a4 4 0 0 1 0 5.6M12.8 3.4a6.5 6.5 0 0 1 0 9.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  muted: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.5v11L5 10H2z"/><path d="M11 5.5l4 5M15 5.5l-4 5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
};
const PLAY_BAR = `
    <div class="lt-play">
      <button data-action="vidSkip" data-arg="-5" title="Back 5 s (←)">−5 s</button>
      <button class="lt-pp" data-action="vidPlay" title="Play (Space)" aria-label="Play">${ICON.play}</button>
      <button data-action="vidSkip" data-arg="5" title="On 5 s (→)">+5 s</button>
      <button class="lt-mute" data-action="vidMute" title="Mute (M)" aria-label="Mute">${ICON.sound}</button>
      <span class="lt-rates">${RATES.map(r => '<button data-action="vidRate" data-arg="'+r+'">'+r+'×</button>').join('')}</span>
    </div>`;

/* Pass 2's buttons when Track knows who has the ball: one tap each, the
   side taken from possession (the side without the ball tackles; the side
   with it passes, carries, knocks on, kicks and scores). Any side can be
   changed in Review, and outcomes (a carry's gainline or line break) are
   given there too. Penalties and free kicks are one button each: their
   side comes from Review. Set pieces and scores mostly come from Veo's
   markers and Track, so their buttons are the small row at the bottom. */
/* [action, label, title, key]. Keys avoid Space, M and the arrows (the
   video) and Enter / Esc (confirming a set piece); in Tag, M is a missed
   tackle, so mute is the button. Keys are typed as shown: p pass / P
   penalty, t tackle / T try, c carry / C conversion, g penalty goal / G
   drop goal, f follow up / F free kick. Only e and x take either case (PTAG_EITHER_CASE). */
const PTAGS: [string, string, string, string][] = [
  ['tackle', 'Tackle', 'A tackle, by the side without the ball', 't'],
  ['missed', 'Missed tackle', 'A missed tackle, by the side without the ball', 'm'],
  ['pass', 'Pass', 'A pass by the side with the ball', 'p'],
  ['carry', 'Carry', 'A carry by the side with the ball: gainline or line break is given in Review', 'c'],
  ['error', 'Handling error', 'A knock-on or forward pass by the side with the ball: which, in Review', 'e'],
  ['turnover', 'Turnover', 'The side without the ball wins it', 'x'],
  ['kick', 'Kick', 'A kick from hand by the side with the ball', 'k'],
  ['penalty', 'Penalty', 'Whose is answered in Review', 'P'],
  ['fk', 'Free kick', 'Whose is answered in Review', 'F'],
  ['maul', 'Maul', 'A maul, the ball with the side that had it', 'a'],
  ['flag', '⚑ Follow up', 'Something to come back to: it stays to review until marked Done (or changed into what it was) in Review', 'f'],
];
const PTAGS_MINOR: [string, string, string, string][] = [
  ['lineout', 'Lineout', 'Won or lost is suggested from Track', 'l'],
  ['scrum', 'Scrum', 'Won or lost is suggested from Track', 's'],
  ['try', 'Try', 'A try by the side with the ball', 'T'],
  ['conv', 'Conv ✓', 'A successful conversion, by the side that scored', 'C'],
  ['penGoal', 'Pen goal ✓', 'A successful penalty goal', 'g'],
  ['dropGoal', 'Drop goal', 'A drop-goal attempt by the side with the ball: made or missed in Review', 'G'],
];
const PTAG_EITHER_CASE = new Set(['e', 'x']);
const PTAG_KEYS = new Map([...PTAGS, ...PTAGS_MINOR].map(([action, , , key]) => [key, action]));
const keyName = (key: string) => key !== key.toLowerCase() ? '⇧'+key : key.toUpperCase();
const ptagBtn = ([k, label, title, key]: [string, string, string, string]) =>
  '<button class="tagbtn neutral" data-action="ptag" data-arg="'+k+'" title="'+title+' ('+keyName(key)+')">'+label+'<span class="kb">'+keyName(key)+'</span></button>';
const PTAG_CARD = `
  <div class="card lt-ptag">
    <div class="lt-ptag-head"><span class="lt-poss" id="ltPoss">—</span>
      <button class="lt-ptag-all" data-action="toggleAllTags" title="The full set of tag buttons, by tab">All buttons</button></div>
    <div class="lt-spconfirm" id="ltSpConfirm"></div>
    <div class="lt-ptag-grid">${PTAGS.map(ptagBtn).join('')}</div>
    <div class="lt-ptag-minor">${PTAGS_MINOR.map(ptagBtn).join('')}</div>
  </div>`;

/* Pass 2's list: what's been tagged against the video, like Track's.
   Events the app made itself (suggested from Track, a stoppage's event,
   an auto goal kick) show dashed until they're confirmed. */
const TAG_LOG_CARD = `
  <div class="card lt-taglog">
    <div class="lt-track-head">
      <span>Tagged so far <span class="info" tabindex="0" data-tip="Tap a row to play from it. Dashed rows were worked out by Live Tag (from Track, or a goal kick after a try) and still want confirming: ✓ takes a suggestion, the rest are answered in Review."></span></span>
      <label><input type="checkbox" id="ltTagFollow" checked> Follow video</label>
    </div>
    <div class="lt-track-log" id="ltTagLog"></div>
  </div>`;

/* Playback for Tag (pass 2: live time only) and Review (pass 3: just the
   events still needing something, one at a time). */
const PASS_BAR = `
  <div class="card lt-passbar">${PLAY_BAR}
    <label class="lt-only-tag" title="Plays ball-in-play time only, from Track, jumping the stoppages"><input type="checkbox" id="ltLiveOnly" checked> Live time only <span id="ltLiveMins"></span></label>
    <label class="lt-only-tag" title="Shades the ball's zone on the video, from Track: blue our ball, red theirs, grey dead, yellow clock stopped"><input type="checkbox" id="ltTagOverlay" checked> Show overlay</label>
    <label class="lt-only-tag" title="Questions on the video (a suggestion, why the ball went dead) show while it plays; with Live time only, playback stops at the end of the live spell until they're answered rather than skipping on"><input type="checkbox" id="ltPauseAsk" checked> Pause for questions</label>
    <label class="lt-only-tag" title="Puts each event's name over the picture as the video reaches it, where BALL DEAD shows"><input type="checkbox" id="ltTagNames" checked> Show event names</label>
    <label class="lt-only-review" title="Plays each event still needing an outcome or detail, pausing after it until you answer"><input type="checkbox" id="ltPlayQueue"> Play the queue</label>
  </div>`;

/* Pass 1. Clicks go on the video itself, which keeps playing; the panel
   shows what holds now and the latest changes, to undo a slip. */
const TRACK_CARD = `
  <div class="card lt-track">
    <h3>Track — ball position, live / dead, clock <span class="info" tabindex="0" data-tip="Pass 1, at speed. Click where the ball is: a plain click for our ball, Shift+click for theirs, Ctrl+click for nobody's (a loose ball, a contest). That is the ball live: it starts the half if needed and restarts the clock. When the ball goes dead press D (or Ball dead on the video, top right); while it's dead, K (or Kick) marks a penalty kicked to touch or a shot at goal, so Pass 2 plays it; R (or Restart) is the restart kick after a conversion or penalty goal. C stops and starts the clock; Half-time is beside them. Space jumps to Veo's next event (the scrum, lineout, try…); P plays and pauses. Veo's lineouts and scrums restart play by themselves; otherwise your next click does. The zone shades on the video: blue our ball, red theirs, yellow nobody's or clock stopped, grey dead. Space pauses, ← → skip 5 s, M mutes." aria-label="Pass 1, at speed. Click where the ball is: a plain click for our ball, Shift+click for theirs, Ctrl+click for nobody's (a loose ball, a contest). That is the ball live: it starts the half if needed and restarts the clock. When the ball goes dead press D (or Ball dead on the video, top right); while it's dead, K (or Kick) marks a penalty kicked to touch or a shot at goal, so Pass 2 plays it; R (or Restart) is the restart kick after a conversion or penalty goal. C stops and starts the clock; Half-time is beside them. Space jumps to Veo's next event (the scrum, lineout, try…); P plays and pauses. Veo's lineouts and scrums restart play by themselves; otherwise your next click does. The zone shades on the video: blue our ball, red theirs, yellow nobody's or clock stopped, grey dead. Space jumps on, ← → skip 5 s, M mutes."></span></h3>
    <div class="lt-now">
      <span class="lt-now-zone" id="ltNowZone">—</span>
      <button class="lt-tog" id="ltBallBtn" data-action="trackBall" title="L">Ball live</button>
      <button class="lt-tog" id="ltClockBtn" data-action="trackClock" title="C">Clock running</button>
    </div>
    <div class="lt-ko">
      <button data-action="trackPeriod" data-arg="start" title="The start of this half">Half start</button>
      <button data-action="trackPeriod" data-arg="end" title="The final whistle of this half: ball dead, clock stopped">Half end</button>
    </div>${PLAY_BAR}
    
    <p class="lt-vidmap-msg" id="ltTrackMsg"></p>
    <div class="lt-track-head">
      <span>Tracked so far</span>
      <label><input type="checkbox" id="ltTrackFollow" checked> Follow video</label>
      <button class="lt-accall" id="ltVeoAcceptAll" data-action="veoAcceptAll" title="Accept every Veo lineout, scrum, try and conversion still to accept" hidden>Accept all</button>
      <button class="lt-delall" data-action="deleteAllMarks" title="Delete everything tracked on this match (Veo's own markers stay). Undo puts it back.">Delete all</button>
    </div>
    <div class="lt-nudge" id="ltNudge" hidden></div>
    <div class="lt-track-log" id="ltTrackLog"></div>
  </div>`;

/* Pass 4. Pick a kick or carry and click its start and end on the video;
   R times a ruck. */
const MEASURE_CARD = `
  <div class="card lt-measure">
    <h3>Locate — penalties, kicks, goal kicks, restarts <span class="info" tabindex="0" data-tip="Each one plays from just before. The prompt on the video says what to click: where our penalty was given (then what we chose), where a kick was taken and where it landed, where a goal kick was taken (then made or missed), where a restart landed. The next one follows. Esc skips; Space pauses, ← → skip 5 s, M mutes."></span></h3>
    <div class="lt-now"><span class="lt-now-zone" id="ltMeasNow">Pick one from the list</span></div>${PLAY_BAR}
    <p class="lt-vidmap-msg" id="ltMeasMsg"></p>
    <div class="lt-meas-list" id="ltMeasList"></div>
  </div>`;

/* Pass 5 (Rucks): each ruck tagged in pass 2 plays from a second before; R when
   the ball comes out. */
const RUCKS_CARD = `
  <div class="card lt-rucks">
    <h3>Ruck speed <span class="info" tabindex="0" data-tip="A ruck may follow any tackle, so each tackle made plays from a second before it. Press R when the ball comes out of the ruck, or N if there was no ruck; the next tackle follows. Shift+R first if the ruck formed well after the tackle. Space pauses, ← → skip 5 s, M mutes."></span></h3>
    <div class="lt-now"><span class="lt-now-zone" id="ltRuckNow">Pick a tackle</span></div>${PLAY_BAR}
    <p class="lt-vidmap-msg" id="ltRuckMsg"></p>
    <div class="lt-meas-list" id="ltRuckList"></div>
  </div>`;

/* Pass 6: who was in on each event. Type the shirt number and Enter (again
   for a second player); Enter on nothing goes on to the next. */
const PLAYERS_CARD = `
  <div class="card lt-players">
    <h3>Players <span class="info" tabindex="0" data-tip="Each event of the kinds chosen in Setup plays from just before. Type the shirt number and press Enter (another number adds a second player). Enter with nothing typed moves on; Esc skips. Space pauses, ← → skip 5 s, M mutes."></span></h3>
    <div class="lt-now"><span class="lt-now-zone" id="ltPlayersNow">Pick one from the list</span><span class="lt-query" id="ltPlayerQuery"></span></div>${PLAY_BAR}
    <p class="lt-vidmap-msg" id="ltPlayersMsg"></p>
    <div class="lt-meas-list" id="ltPlayersList"></div>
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
      <span class="info tip-left" tabindex="0" id="ltVidHint" data-tip=""></span>
      <button id="ltAttackBtn" data-action="toggleAttack" title="Which end we attack in the first half, as the camera sees it. Maps are drawn with our attack going up.">H1 attack ?</button>
    </div>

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
    if(e.half !== h){ e.half = h; patchEvent(e.id, {half: h}); changed = true; }
  }
  for(const m of state.marks){
    const h = halfOf(m.t, starts);
    if(m.half !== h){ m.half = h; putMark(m); changed = true; }
  }
  return changed;
}

/* One shared match per recording, so everyone tagging it with Live Tag
   lands on the same one without passing codes around. */
const sharedIdFor = (slug: string) => 'veo-' + slug.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60);

const veoTime: TimeSource = {
  seconds: () => findVideo()?.currentTime ?? 0,
  label: () => veoTime.labelAt!(findVideo()?.currentTime ?? 0),
  labelAt: t => {
    const starts = halfStarts();
    if(!starts.length) return fmtClock(t);
    return fmtClock(t - starts[halfOf(t, starts) - 1]);
  },
  seek: s => { const v = findVideo(); if(v) v.currentTime = s; },
  play: () => { findVideo()?.play().catch(() => {}); },
  pause: () => { findVideo()?.pause(); },
  playing: () => { const v = findVideo(); return !!v && !v.paused; },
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
  const app = root.querySelector('.app')!;
  // Veo's own events are a fallback jump list: small, at the bottom.
  app.insertAdjacentHTML('beforeend', VEO_EVENTS_CARD);
  app.insertAdjacentHTML('afterbegin', VIEW_BAR);
  // Moved, not copied, so the ids the app looks up stay unique.
  root.querySelector('.topstrip')!.insertAdjacentHTML('afterend', SETUP_CARD);
  root.querySelector('.topstrip')!.insertAdjacentHTML('afterend', TRACK_CARD);
  root.querySelector('.topstrip')!.insertAdjacentHTML('afterend', MEASURE_CARD);
  root.querySelector('.topstrip')!.insertAdjacentHTML('afterend', RUCKS_CARD);
  root.querySelector('.topstrip')!.insertAdjacentHTML('afterend', PLAYERS_CARD);
  root.querySelector('.topstrip')!.insertAdjacentHTML('afterend', PASS_BAR);
  root.querySelector('.tabs')!.insertAdjacentHTML('beforebegin', PTAG_CARD);
  root.getElementById('panel-review')!.insertAdjacentHTML('beforebegin', TAG_LOG_CARD);
  const trackLog = createLogList(root.getElementById('ltTrackLog')!, {empty: 'Nothing tracked yet.', following: () => root.querySelector<HTMLInputElement>('#ltTrackFollow')!.checked});
  const tagLog = createLogList(root.getElementById('ltTagLog')!, {empty: 'Nothing tagged against the video yet.', following: () => root.querySelector<HTMLInputElement>('#ltTagFollow')!.checked});
  const details = root.querySelector('.lt-details')!;
  root.querySelectorAll('header .named-input').forEach(el => details.querySelector('.lt-names')!.appendChild(el));
  // The checklist sits under the names; score and sharing below it.
  details.appendChild(root.querySelector('.scorebar')!);
  details.appendChild(root.querySelector('#shareBar')!);
  details.querySelector('#shareBar')!.insertAdjacentHTML('beforeend', '<span class="info tip-left" tabindex="0" data-tip="Sharing lets others tag this recording at the same time. Anyone who opens it with Live Tag joins automatically." aria-label="Sharing lets others tag this recording at the same time. Anyone who opens it with Live Tag joins automatically."></span>');
  // One "Live Tag" title, the panel's, carrying the app's version.
  root.querySelector('.lt-head span')!.appendChild(root.querySelector('.brand .ver')!);
  root.querySelector('#matchTime')!.insertAdjacentHTML('afterend', HALF_BADGE);
  root.querySelector('#panel-maps .map-meta')!.insertAdjacentHTML('afterend', VIDEO_MAP_BAR);
  app.classList.add('veo-mode');
  setHidden(hidden);

  // Keys typed into the panel must not reach Veo's shortcut handlers.
  // (Pass 1's D and C are caught on the document, below, so they work
  // with the focus on Veo's player too.)
  for(const type of ['keydown','keyup','keypress']){
    host.addEventListener(type, e => e.stopPropagation());
  }

  /* Stats and Review open on the whole match; Stats' H1 / H2 / Match
     buttons only filter what is shown. Coming back to Tag returns to the
     tab and half you left, unless the video says which half. Setup leaves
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
      if(tab && tab !== 'stats' && tab !== 'review' && tab !== 'maps') lastTab = tab;
      if(state.currentHalf !== 'all') lastHalf = state.currentHalf;
    }
    view = next;
    root.querySelectorAll<HTMLElement>('.lt-view').forEach(b => b.classList.toggle('active', b.dataset.arg === next));
    app.classList.toggle('stats-view', next === 'stats');
    app.classList.toggle('setup-view', next === 'setup');
    app.classList.toggle('track-view', next === 'track');
    app.classList.toggle('tag-view', next === 'tag');
    app.classList.toggle('measure-view', next === 'measure');
    app.classList.toggle('rucks-view', next === 'rucks');
    app.classList.toggle('players-view', next === 'players');
    setVideoClicks();
    app.classList.toggle('review-view', next === 'review');
    if(next === 'measure') setTab('maps', tabBtn('maps')); // the maps sit under Locate
    if(next === 'stats' || next === 'review'){
      setHalf('all');
      setTab(next, tabBtn(next));
    } else if(next === 'setup'){
      paintSetup();
    } else if(next === 'track' || next === 'measure' || next === 'rucks' || next === 'players'){
      setHalf(veoTime.half!() ?? lastHalf);
      paintTrack();
      paintMeasure();
      paintRucks();
      paintPlayers();
    } else if(next === 'tag'){
      setHalf(veoTime.half!() ?? lastHalf);
      setTab(lastTab, tabBtn(lastTab));
      paintHalf();
      paintTagLog();
    }
  };

  let videoPlace: VideoPlace | null = null;
  const check = (id: string, ok: boolean, text: string) => {
    const li = root.getElementById(id);
    if(!li) return;
    li.classList.toggle('ok', ok);
    li.querySelector('.ck')!.textContent = ok ? '✓' : '!';
    li.querySelector('.cs')!.textContent = text;
  };
  /* What holds at the video's position, and the latest changes. */
  function paintTrack(){
    if(view !== 'track') return;
    const v = findVideo();
    const half: HalfNum = veoTime.half!() ?? (state.currentHalf === 2 ? 2 : 1);
    const c = contextAt(v?.currentTime ?? 0, half);
    root.getElementById('ltNowZone')!.textContent = c.zone ? zoneName(c.zone)+(c.poss === 'opp' ? ' · their ball' : c.poss === 'us' ? ' · our ball' : ' · nobody\'s ball') : 'Click the ball on the video';
    root.getElementById('ltNowZone')!.className = 'lt-now-zone'+(c.poss === 'opp' ? ' theirs' : c.poss === 'us' ? ' ours' : '');
    const ball = root.getElementById('ltBallBtn')!, clock = root.getElementById('ltClockBtn')!;
    ball.textContent = c.ball === 'live' ? 'Ball live' : 'Ball dead';
    ball.classList.toggle('off', c.ball === 'dead');
    clock.textContent = c.clock === 'on' ? 'Clock running' : 'Clock stopped';
    clock.classList.toggle('off', c.clock === 'off');
    if(nudge && !state.marks.some(m => m.id === nudge!.id)){ nudge = null; root.getElementById('ltNudge')!.hidden = true; }
    paintTrackLog();
    trackLog.follow(v?.currentTime ?? 0);
  }

  /* Tag's list. An event Live Tag made itself is unconfirmed while it
     still wants something: a suggestion not yet taken, a stoppage's side,
     an auto goal kick's result. What the user tagged is confirmed as it is. */
  const madeByApp = (e: TagEvent) => !!e.auto || state.marks.some(m => m.ev === e.id) || (e.type === 'goalKick' && !!e.link);
  function paintTagLog(){
    if(view !== 'tag') return;
    const evs = state.events.filter(e => e.videoTime != null);
    const kickOffs = evs.filter(e => e.type === 'kickOff').map(e => e.videoTime!);
    // Track's frame for them: half start / end, and the restarts (kick-offs,
    // restart kicks, drop-outs, quick throws…). Veo's lineouts and scrums
    // are events already, as is a kick-off tagged with K.
    const marks = marksIn('all').filter(m => m.kind === 'period' || (m.kind === 'ball' && m.value === 'dead')
      || (m.how && !m.id.startsWith('veo-lo-') && !m.id.startsWith('veo-sc-') && !(m.how === 'kickOff' && kickOffs.some(t => Math.abs(t - m.t) <= 2))));
    const markRows = marks.map(m => ({id: m.id, t: m.t, when: 'H'+m.half+' '+m.time, label: markLabel(m), cls: m.kind === 'period' ? 'k-period' : m.kind === 'ball' && m.value === 'dead' ? 'k-dead' : 'k-restart',
      badge: needsWhy(m) ? 'why?' : ''}));
    tagLog.paint([...markRows, ...evs.map(e => {
      const unconfirmed = !!e.auto || (madeByApp(e) && needsInfo(e));
      return {
        // A suggestion reads with what it suggests.
        id: e.id, t: e.videoTime!, when: 'H'+e.half+' '+e.time,
        label: eventLabel(e.auto ? {...e, outcome: e.outcome ?? e.auto.outcome, attrs: {...e.auto.attrs, ...e.attrs}} : e),
        cls: (unconfirmed ? 'unconfirmed' : 'confirmed')+(e.type === 'flag' && !e.outcome ? ' k-flag' : ''),
        badge: e.auto ? 'suggested' : unconfirmed ? 'to confirm' : '',
        buttons: (e.auto ? '<button class="lt-accept" data-action="tagAccept" data-arg="'+escapeXml(e.id)+'" title="Take the suggestion">✓</button>' : '')+
          '<button data-action="removeEvent" data-arg="'+escapeXml(e.id)+'" title="Remove">✕</button>',
      };
    })].sort((a, b) => a.t - b.t));
    tagLog.follow(findVideo()?.currentTime ?? 0);
  }

  /* Track's changes in match order: half start / end, position and
     possession, live / dead, clock. */
  function paintTrackLog(){
    trackLog.paint(marksIn('all').sort((a, b) => a.t - b.t).map(m => {
      const pending = veoPending(m);
      return {
        id: m.id, t: m.t, when: 'H'+m.half+' '+m.time, label: markLabel(m),
        cls: 'k-'+m.kind+(m.id === nudge?.id ? ' nudging' : '')+(pending ? ' unconfirmed' : ''),
        badge: pending ? 'Veo' : '',
        buttons: veoChoice(m) ? (pending ? '<button class="lt-accept" data-action="veoAccept" data-arg="'+escapeXml(m.id)+'" title="Accept (Enter)">✓</button>' : '')+
            '<button data-action="veoDismiss" data-arg="'+escapeXml(m.id)+'" title="Reject: Veo got this wrong (Esc)">✕</button>'
          : isExternal(m) ? '' : '<button class="lt-nudge-btn" data-action="nudgeMark" data-arg="'+escapeXml(m.id)+'" title="Adjust the time">⇆</button>'+
          '<button data-action="removeMark" data-arg="'+escapeXml(m.id)+'" title="Remove">✕</button>',
      };
    }));
    const n = marksIn('all').filter(veoPending).length;
    const all = root.getElementById('ltVeoAcceptAll')!;
    all.hidden = !n;
    all.textContent = 'Accept all ('+n+')';
  }
  /* Veo's set pieces and scores: in force at once, accepted or dismissed here. */
  const veoChoice = (m: TrackMark) => /^veo-(lo|sc|score)-/.test(m.id);
  const veoPending = (m: TrackMark) => veoChoice(m) && !state.accepted.includes(m.id);
  function veoDecide(ids: string[], ok: boolean){
    for(const id of ids){
      state.accepted = state.accepted.filter(x => x !== id);
      state.dismissed = state.dismissed.filter(x => x !== id);
      (ok ? state.accepted : state.dismissed).push(id);
    }
    pushDismissed();
    if(!ok) applyVeo();
    paintTrack();
    render();
  }
  /* Accepting while watching: the suggestion the video has just reached
     (up to 10 s back) is asked about in a box over the picture
     (VideoPlace.setAsk), Enter to accept and Esc to reject. Track asks
     about Veo's markers, Tag about suggested events. */
  const ASK_FOR = 10;
  function justReached<T>(items: T[], at: (x: T) => number): T | undefined {
    const now = findVideo()?.currentTime ?? 0;
    return items.filter(x => at(x) <= now + 1 && now - at(x) <= ASK_FOR).sort((a, b) => at(a) - at(b)).pop();
  }
  // Only what playback has run past since the last seek (`armed`).
  const veoNow = () => justReached(marksIn('all').filter(m => veoPending(m) && armed.has(m.id)), m => m.t);
  const suggestionNow = () => justReached(state.events.filter(e => e.auto && e.videoTime != null && armed.has(e.id)), e => e.videoTime!);
  const veoName = (m: TrackMark) => m.id.startsWith('veo-lo-') ? 'Lineout' : m.id.startsWith('veo-sc-') ? 'Scrum' : m.label ?? markLabel(m);
  const suggestedLabel = (e: TagEvent) => eventLabel(e.auto ? {...e, outcome: e.outcome ?? e.auto.outcome, attrs: {...e.auto.attrs, ...e.attrs}} : e);
  function decideVeoNow(ok: boolean){
    const m = veoNow();
    if(!m) return;
    veoDecide([m.id], ok);
    root.getElementById('ltTrackMsg')!.textContent = (ok ? 'Accepted: ' : 'Rejected: ')+'Veo '+veoName(m).toLowerCase();
    afterAnswer();
  }
  function decideSuggestionNow(ok: boolean){
    const e = suggestionNow();
    if(!e) return;
    if(ok) reviewAccept(e.id);
    else if(isSuggested(e)) removeEvent(e.id); // made by the app: it goes
    else { delete e.auto; patchEvent(e.id, {auto: null}); render(); } // yours: just the suggestion goes
    afterAnswer();
  }
  const askVeo = () => { const m = veoNow(); return m ? {title: 'Veo: '+veoName(m), detail: 'H'+m.half+' '+m.time} : null; };
  /* Tag's box: a lineout or scrum just tagged being confirmed (it has
     Enter / Esc first), else the suggestion just reached. Set pieces get
     their throw or feed and who won it, to change before accepting. */
  type Team = 'us' | 'opp';
  const sideChoices = (label: string, what: string, now: Team | 'none' | undefined, notDone = false) =>
    ({label, options: [...(['us', 'opp'] as const).map(t => ({key: what+':'+t, label: t === 'us' ? 'Ours' : 'Theirs', on: now === t, tone: t})),
      ...(notDone ? [{key: what+':none', label: 'Not completed', on: now === 'none'}] : [])]});
  const LIVE_OPTIONS = ['tap', 'shotMissed', 'kickMissed'];
  const isSetPiece = (e: TagEvent) => e.type === 'lineout' || e.type === 'scrum';
  const spKey = (e: TagEvent) => e.type === 'scrum' ? 'feed' : 'throw';
  /* Ball dead with no reason from Track (D, or an older build): when the
     video plays past the whistle, Tag asks why, pausing first if "Pause to
     ask why" is on. The answer is Track's stoppage button after the fact
     (setStoppageReason: a penalty, free kick or handling error makes its
     event); Other stops it asking. Enter takes the guess from how play
     restarted (inferStoppage), lit; 1–6 pick. Esc leaves it for now. */
  // [reason, name, key]: Tag's keys where there is one (e handling error,
  // l lineout for touch, T try, P penalty, F free kick), o for other.
  const WHY: [Stoppage | 'other', string, string][] = [['handling', 'Handling error', 'e'], ['touch', 'Touch', 'l'], ['try', 'Score', 'T'],
    ['penalty', 'PK', 'P'], ['freeKick', 'FK', 'F'], ['other', 'Other', 'o']];
  const whyFor = (key: string, k: string) => WHY.find(w => w[2] === key || (w[2] === 'e' && k === 'e'))?.[0]
    ?? (/^[1-6]$/.test(k) ? WHY[Number(k) - 1][0] : null);
  const GUESS: Record<string, Stoppage> = {'knock-on': 'handling', scrum: 'handling', touch: 'touch', try: 'try', penalty: 'penalty', 'free kick': 'freeKick'};
  function needsWhy(m: TrackMark){
    return !isExternal(m) && m.kind === 'ball' && m.value === 'dead' && (!m.reason || m.reason === 'other')
      && !state.dismissed.includes(m.id)
      && !state.events.some(e => !isSuggested(e) && e.half === m.half && ['penalty', 'freeKick', 'handlingError'].includes(e.type) && Math.abs((e.videoTime ?? -1e9) - m.t) <= 3);
  }
  let whyMark: TrackMark | null = null, lastSeen = -1;
  const armed = new Set<string>();
  /* "Already tagged (advantage played)": answer for Track, but make no
     event, as one was tagged before the whistle. Ticked to start with when
     a penalty, free kick or handling error was tagged in the 30 s before. */
  let whyTagged: boolean | null = null;
  const taggedBefore = (m: TrackMark) => state.events.some(e => !isSuggested(e) && e.half === m.half && ['penalty', 'freeKick', 'handlingError'].includes(e.type)
    && (e.videoTime ?? -1e9) <= m.t + 1 && m.t - (e.videoTime ?? -1e9) <= 30);
  const whyNoEvent = (m: TrackMark) => whyTagged ?? taggedBefore(m);
  const whyGuess = (m: TrackMark) => GUESS[inferStoppage(m)];
  /** On each time update: has playback just run past a whistle to ask about? */
  /* Questions are asked as playback runs past their moment. A seek (back,
     or on more than a couple of seconds) clears the box; each comes back
     when playback reaches it again. A lineout or scrum being confirmed is
     left for later on a seek, so it comes back the same way. */
  function watchWhistles(v: HTMLVideoElement){
    const now = v.currentTime, prev = lastSeen;
    lastSeen = now;
    if(prev < 0 || now === prev) return;
    if(now < prev || now - prev > 2){
      armed.clear();
      whyMark = null;
      if(sp) settleSetPiece(false);
      return;
    }
    const passed = (t: number) => t > prev && t <= now + 0.05;
    for(const e of state.events) if(e.auto && e.videoTime != null && passed(e.videoTime)) armed.add(e.id);
    for(const m of marksIn('all')) if(veoPending(m) && passed(m.t)) armed.add(m.id);
    if(view !== 'tag') return;
    const m = state.marks.filter(x => passed(x.t) && needsWhy(x)).pop();
    if(!m) return;
    whyMark = m;
    whyTagged = null;
  }
  function answerWhy(r: Stoppage | 'other' | null){
    const m = whyMark;
    whyMark = null;
    if(m && r === 'other'){ state.dismissed.push(m.id); pushDismissed(); render(); }
    else if(m && r) setStoppageReason(m.id, r, !whyNoEvent(m));
    paintTagLog();
    afterAnswer();
  }

  /* A question shows over the running video. Only when Live time only
     would skip on past it (the playlist's hold) is playback stopped, with
     "Pause for questions" ticked; once it's answered and no other is
     waiting, the jump is made and play goes on. */
  let pausedForAsk = false, heldJump: number | null = null;
  function questionKey(): string {
    if(view === 'tag'){
      if(sp) return 'sp:'+sp.id;
      const w = whyNow();
      if(w) return 'why:'+w.id;
      const e = suggestionNow();
      return e ? 'sug:'+e.id : '';
    }
    if(view === 'track'){ const m = veoNow(); return m ? 'veo:'+m.id : ''; }
    return '';
  }
  function afterAnswer(){
    if(questionKey() || !pausedForAsk) return;
    pausedForAsk = false;
    if(heldJump !== null) veoTime.seek(heldJump);
    heldJump = null;
    findVideo()?.play().catch(() => {});
  }
  // Asked until answered, Later, or play is well past it (or back before it).
  const whyNow = () => {
    const now = findVideo()?.currentTime ?? 0;
    return whyMark && needsWhy(whyMark) && now >= whyMark.t - 2 && now - whyMark.t <= 30 ? whyMark : null;
  };
  const askSuggestion = () => {
    const w = sp ? null : whyNow();
    if(w){
      const g = whyGuess(w);
      return {title: 'Ball dead: why?', detail: 'H'+w.half+' '+w.time, noLabel: 'Later', okLabel: g ? STOPPAGES[g].name : 'Other',
        choices: [{label: '', options: WHY.map(([k, n, key]) => ({key: 'why:'+k, label: n+' · '+keyName(key), on: k === g}))}],
        ticks: [{key: 'whyTagged:', label: 'Already tagged (advantage played): don\'t count it again', on: whyNoEvent(w)}]};
    }
    if(sp) return {
      title: sp.key === 'feed' ? 'Scrum' : 'Lineout', okLabel: 'Confirm', noLabel: 'Later',
      choices: [sideChoices(sp.key === 'feed' ? 'Feed' : 'Throw', 'team', sp.team), sideChoices('Won by', 'win', sp.winner, sp.key === 'feed')],
    };
    const e = suggestionNow();
    if(!e) return null;
    // Played on quickly after a penalty or free kick: a tap, or a kick that
    // missed (the goal, or touch). Which, to pick before accepting.
    const opt = e.attrs?.option ?? e.auto?.attrs?.option;
    if((e.type === 'penalty' || e.type === 'freeKick') && opt && LIVE_OPTIONS.includes(opt)){
      const opts = LIVE_OPTIONS.filter(k => e.type === 'penalty' || k !== 'shotMissed');
      return {title: 'Suggested: '+def(e.type).name+' · H'+e.half+' '+e.time, detail: 'Taken as',
        choices: [{label: '', options: opts.map(k => ({key: 'opt:'+k, label: optionName(e.type, 'option', k), on: k === opt}))}]};
    }
    if(!isSetPiece(e)) return {title: 'Suggested', detail: suggestedLabel(e)};
    const team = (e.attrs?.[spKey(e)] ?? e.auto?.attrs?.[spKey(e)]) as Team | undefined;
    const out = e.outcome ?? e.auto?.outcome;
    return {title: 'Suggested: '+def(e.type).name+' · H'+e.half+' '+e.time,
      choices: [sideChoices(spKey(e) === 'feed' ? 'Feed' : 'Throw', 'team', team), sideChoices('Won by', 'win', out === 'won' ? 'us' : out === 'lost' ? 'opp' : out === 'notCompleted' ? 'none' : undefined, e.type === 'scrum')]};
  };
  /* A choice in the box. On a suggestion it's the answer itself (set on
     the event, so the suggestion rules leave it be); Accept takes the rest. */
  const chooseInAsk = (key: string) => {
    const [what, t] = key.split(':') as [string, Team];
    if(what === 'why') return answerWhy(t as unknown as Stoppage | 'other');
    if(what === 'whyTagged'){ const w = whyNow(); if(w) whyTagged = !whyNoEvent(w); return; }
    if(sp){
      if(what === 'team') sp.team = t; else sp.winner = t as Team | 'none';
      paintSetPiece();
      return;
    }
    const e = suggestionNow();
    if(e && what === 'opt'){ e.attrs = {...e.attrs, option: t}; saveEdit(e); render(); return; }
    if(!e || !isSetPiece(e)) return;
    if(what === 'team') e.attrs = {...e.attrs, [spKey(e)]: t};
    else e.outcome = (t as string) === 'none' ? 'notCompleted' : t === 'us' ? 'won' : 'lost';
    saveEdit(e);
    render();
  };
  const answerTag = (ok: boolean) => {
    if(sp) return settleSetPiece(ok);
    const w = whyNow();
    if(w) return answerWhy(ok ? whyGuess(w) ?? 'other' : null);
    decideSuggestionNow(ok);
  };

  /* Adjusting a change's time: a slider of ±5 s around where it was. The
     video follows the slider, so the moment can be seen; Save keeps it,
     Cancel puts the video back. ← → step a tenth of a second (Shift: one). */
  const NUDGE = 5;
  let nudge: {id: string; t0: number; poss?: 'us' | 'opp'} | null = null;
  const nudgeRange = () => root.getElementById('ltNudgeRange') as HTMLInputElement | null;
  function openNudge(id: string){
    const m = state.marks.find(x => x.id === id);
    if(!m) return;
    nudge = {id, t0: m.t, poss: m.kind === 'zone' ? m.poss : undefined};
    findVideo()?.pause();
    const box = root.getElementById('ltNudge')!;
    box.innerHTML =
      '<div class="lt-nudge-head"><span class="nl">'+escapeXml(markLabel(m))+'</span><span id="ltNudgeTime"></span></div>'+
      '<input type="range" id="ltNudgeRange" min="'+(-Math.min(NUDGE, m.t))+'" max="'+NUDGE+'" step="0.1" value="0">'+
      '<div class="lt-nudge-scale"><span>−'+NUDGE+' s</span><span>original</span><span>+'+NUDGE+' s</span></div>'+
      // A position: whose ball it was, too.
      (m.kind === 'zone' ? '<div class="lt-nudge-poss">Ball <button data-action="nudgePoss" id="ltNudgePoss" title="Swap whose ball it was"></button></div>' : '')+
      '<div class="lt-nudge-btns"><button data-action="nudgeCancel" title="Esc">Cancel</button><button class="primary" data-action="nudgeSave" title="Enter">Save</button></div>';
    box.hidden = false;
    nudgeRange()!.addEventListener('input', nudgeMoved);
    nudgeMoved();
    paintNudgePoss();
    paintTrackLog();
  }
  function paintNudgePoss(){
    const b = root.getElementById('ltNudgePoss');
    if(!b || !nudge?.poss) return;
    b.textContent = nudge.poss === 'us' ? 'Ours' : 'Theirs';
    b.className = nudge.poss;
  }
  function nudgeMoved(){
    const r = nudgeRange();
    if(!nudge || !r) return;
    const off = Number(r.value), t = nudge.t0 + off;
    veoTime.seek(t);
    root.getElementById('ltNudgeTime')!.textContent = 'H'+(state.marks.find(x => x.id === nudge!.id)?.half ?? '')+' '+veoTime.labelAt!(t)+
      ' · '+(off === 0 ? 'original' : (off > 0 ? '+' : '−')+Math.abs(off).toFixed(1)+' s');
  }
  function stepNudge(by: number){
    const r = nudgeRange();
    if(!r) return;
    r.value = String(Math.max(Number(r.min), Math.min(Number(r.max), Math.round((Number(r.value) + by)*10)/10)));
    nudgeMoved();
  }
  function closeNudge(save: boolean){
    if(!nudge) return;
    const {id, t0, poss} = nudge, off = Number(nudgeRange()?.value ?? 0);
    nudge = null;
    const before = state.marks.find(x => x.id === id);
    const swapped = save && poss && before?.kind === 'zone' && before.poss !== poss;
    root.getElementById('ltNudge')!.hidden = true;
    root.getElementById('ltNudge')!.innerHTML = '';
    // A swap and a move undo as one step.
    if(swapped || (save && off)) undoGroup('adjusting a tracked change', () => {
      if(swapped) setMarkPoss(id, poss!);
      if(save && off) moveMark(id, t0 + off);
    });
    if(save && off){
      const m = state.marks.find(x => x.id === id);
      root.getElementById('ltTrackMsg')!.textContent = m ? 'Moved '+Math.abs(off).toFixed(1)+' s '+(off > 0 ? 'later' : 'earlier')+': '+markLabel(m) : '';
    } else if(swapped){
      const m = state.marks.find(x => x.id === id);
      root.getElementById('ltTrackMsg')!.textContent = m ? 'Now '+markLabel(m) : '';
      veoTime.seek(t0);
    } else veoTime.seek(t0);
    paintTrack();
  }

  const kickOff = (by: 'us' | 'opp') => {
    const e = log('kickOff', undefined, {by});
    root.getElementById('ltTrackMsg')!.textContent = e ? (by === 'us' ? 'Our' : 'Their')+' kick-off · ball live' : '';
    paintTrack();
  };
  const track = (fn: () => TrackMark | null) => () => {
    const m = fn();
    root.getElementById('ltTrackMsg')!.textContent = m ? markLabel(m) : 'The ball is already dead. Click the ball on the video to restart.';
    paintTrack();
  };

  /* Pass 4's list: kicks and carries with their distances (or still to
     do), and rucks with their times. */
  /* Pass 4's list: every moment to place, with what's still wanted. */
  const STEP_NAMES: Record<string, string> = {pos: 'where from', end: 'where it landed', option: 'our choice', result: 'made or missed'};
  function paintMeasure(){
    if(view !== 'measure') return;
    const cur = currentStep();
    root.getElementById('ltMeasNow')!.textContent = cur ? promptFor(cur.e, cur.step)+' · '+eventLabel(cur.e) : toLocate().length+' to place · pick one';
    const list = locateList();
    root.getElementById('ltMeasList')!.innerHTML = list.length ? list.map(e => {
      const step = pendingStep(e);
      return '<div class="lt-mark'+(e.id === state.measureId ? ' open' : '')+(step ? ' todo' : '')+'">'+
        '<span class="lt">H'+e.half+' '+escapeXml(e.time)+'</span>'+
        '<span class="lm" data-action="pickMeasure" data-arg="'+escapeXml(e.id)+'">'+escapeXml(eventLabel(e))+'</span>'+
        (step ? '<span class="rv-badge">'+STEP_NAMES[step]+'</span>' : '')+'</div>';
    }).join('')
      : '<div class="empty">Nothing to place yet: our penalties, kicks from hand, goal kicks and restarts tagged against the video show here.</div>';
  }
  /* Pass 5's list: the rucks, timed or not. */
  function paintRucks(){
    if(view !== 'rucks') return;
    const list = ruckList();
    const open = list.find(e => e.id === state.measureId);
    root.getElementById('ltRuckNow')!.textContent = open ? 'R ball out · N no ruck · '+eventLabel(open)
      : list.filter(e => !ruckDone(e)).length+' to do · pick one';
    root.getElementById('ltRuckList')!.innerHTML = list.length ? list.map(e =>
      '<div class="lt-mark'+(e.id === state.measureId ? ' open' : '')+(ruckDone(e) ? '' : ' todo')+'">'+
        '<span class="lt">H'+e.half+' '+escapeXml(e.time)+'</span>'+
        '<span class="lm" data-action="pickRuck" data-arg="'+escapeXml(e.id)+'">'+escapeXml(eventLabel(e))+'</span>'+
        '<button data-action="removeEvent" data-arg="'+escapeXml(e.id)+'" title="Remove">✕</button></div>').join('')
      : '<div class="empty">No tackles tagged against the video yet.</div>';
  }
  /* Pass 2 with possession known: who has the ball now, and one tap per
     event with the side worked out. */
  const possNow = (): 'us' | 'opp' | undefined => {
    const half: HalfNum = veoTime.half!() ?? (state.currentHalf === 2 ? 2 : 1);
    return contextAt(findVideo()?.currentTime ?? 0, half).poss;
  };
  function paintPossTag(){
    const half: HalfNum = veoTime.half!() ?? (state.currentHalf === 2 ? 2 : 1);
    const tracked = state.marks.some(m => m.half === half && m.kind === 'zone');
    app.classList.toggle('poss-tag', tracked);
    if(!tracked) return;
    const p = possNow();
    const el = root.getElementById('ltPoss')!;
    el.textContent = p === 'opp' ? 'Their ball' : p === 'us' ? 'Our ball' : 'Ball: not known';
    el.className = 'lt-poss'+(p ? ' '+p : '');
  }
  function ptag(key: string){
    const p = possNow() ?? 'us';
    const them = p === 'opp';
    const ask = (e: TagEvent | null) => { if(e && !e.attrs?.side){ e.needs = ['side']; patchEvent(e.id, {needs: e.needs}); } };
    switch(key){
      case 'tackle': log('tackle', 'made', {side: them ? 'us' : 'opp'}); break;
      case 'missed': log('tackle', 'missed', {side: them ? 'us' : 'opp'}); break;
      case 'pass': log(them ? 'oppPass' : 'ourPass'); break;
      case 'carry': log(them ? 'oppCarry' : 'carry'); break;
      case 'error': log('handlingError', undefined, {side: p}); break;
      case 'turnover': log('turnover', them ? 'won' : 'lost'); break;
      case 'kick': log('kick', undefined, {by: p}); break;
      case 'penalty': ask(log('penalty')); break;
      case 'fk': ask(log('freeKick')); break;
      case 'lineout': confirmSetPiece(log('lineout')); break;
      case 'scrum': confirmSetPiece(log('scrum')); break;
      case 'try': log(them ? 'oppTry' : 'ourTry'); break;
      case 'conv': log(them ? 'oppConv' : 'ourConv'); break;
      case 'penGoal': log(them ? 'oppPen' : 'ourPen'); break;
      case 'dropGoal': log('dropGoal', undefined, {side: p}); break;
      case 'maul': log('maul', undefined, {side: p}); break;
      case 'flag': log('flag'); break;
    }
  }

  /* A scrum or lineout tagged in pass 2: who fed or threw and who won it
     are worked out (knock-ons tagged before the whistle count, for
     advantage), then confirmed there and then with the video paused.
     Enter takes it as shown; Esc leaves it as a suggestion for Review. */
  // winner 'none': a scrum not completed.
  let sp: {id: string; key: 'feed' | 'throw'; team?: 'us' | 'opp'; winner?: 'us' | 'opp' | 'none'} | null = null;
  function confirmSetPiece(e: TagEvent | null){
    if(!e) return;
    const g = setPieceGuess(e);
    sp = {id: e.id, key: e.type === 'scrum' ? 'feed' : 'throw', ...g};
    paintSetPiece();
  }
  function paintSetPiece(){
    const box = root.getElementById('ltSpConfirm')!;
    if(!sp){ box.innerHTML = ''; return; }
    const chip = (what: string, t: 'us' | 'opp', on: boolean) =>
      '<button class="lt-spchip '+t+(on ? ' on' : '')+'" data-action="spSet" data-arg="'+what+':'+t+'">'+(t === 'us' ? 'Ours' : 'Theirs')+'</button>';
    box.innerHTML = '<b>'+(sp.key === 'feed' ? 'Scrum' : 'Lineout')+'</b>'+
      '<span>'+(sp.key === 'feed' ? 'Feed' : 'Throw')+chip('team', 'us', sp.team === 'us')+chip('team', 'opp', sp.team === 'opp')+'</span>'+
      '<span>Won by'+chip('winner', 'us', sp.winner === 'us')+chip('winner', 'opp', sp.winner === 'opp')+
        (sp.key === 'feed' ? '<button class="lt-spchip'+(sp.winner === 'none' ? ' on' : '')+'" data-action="spSet" data-arg="winner:none">Not completed</button>' : '')+'</span>'+
      '<button class="lt-spok" data-action="spOk" title="Enter">✓</button><button class="lt-splater" data-action="spLater" title="Esc: leave it for Review">Later</button>';
  }
  function settleSetPiece(confirm: boolean){
    if(!sp) return;
    const e = state.events.find(x => x.id === sp!.id);
    if(e){
      const attrs: Record<string, string> = sp.team ? {[sp.key]: sp.team} : {};
      const outcome = sp.winner ? (sp.winner === 'none' ? 'notCompleted' : sp.winner === 'us' ? 'won' : 'lost') : undefined;
      if(confirm){
        e.attrs = {...e.attrs, ...attrs};
        if(outcome) e.outcome = outcome;
        saveEdit(e);
      } else if(outcome || sp.team){
        e.auto = {...(outcome ? {outcome} : {}), ...(sp.team ? {attrs} : {})};
        patchEvent(e.id, {auto: e.auto});
      }
    }
    sp = null;
    paintSetPiece();
    render();
    afterAnswer();
  }

  /* Pass 6's list: each event and who's named on it. */
  function paintPlayers(){
    if(view !== 'players') return;
    const open = openPlayerEvent();
    root.getElementById('ltPlayersNow')!.textContent = open ? 'Who? · '+eventLabel(open) : toName().length+' to name · pick one';
    root.getElementById('ltPlayerQuery')!.textContent = state.playerQuery ? '#'+state.playerQuery+(playerName(Number(state.playerQuery)) ? ' '+playerName(Number(state.playerQuery)) : '') : '';
    const list = playerList();
    root.getElementById('ltPlayersList')!.innerHTML = list.length ? list.map(e =>
      '<div class="lt-mark'+(e.id === state.measureId ? ' open' : '')+(e.players?.length ? '' : ' todo')+'">'+
        '<span class="lt">H'+e.half+' '+escapeXml(e.time)+'</span>'+
        '<span class="lm" data-action="pickPlayerEvent" data-arg="'+escapeXml(e.id)+'">'+escapeXml(eventLabel(e))+'</span>'+
        (e.players ?? []).map(p => '<button class="lt-pchip" data-action="dropPlayer" data-arg="'+escapeXml(e.id)+':'+p.num+'" title="Remove">'+escapeXml(playerTag(p.num))+' ✕</button>').join('')+
      '</div>').join('')
      : '<div class="empty">Nothing to name yet: events of the kinds chosen in Setup show here.</div>';
  }
  const playersSay = (text: string) => { root.getElementById('ltPlayersMsg')!.textContent = text; paintPlayers(); };
  function paintSquad(){
    const box = root.getElementById('ltPlayerTypes')!;
    box.innerHTML = PLAYER_TYPE_CHOICES.map(c => '<label><input type="checkbox" data-ptype="'+c.type+'"'+(state.playerTypes.includes(c.type) ? ' checked' : '')+'> '+escapeXml(c.name)+'</label>').join('');
    const ta = root.getElementById('ltSquad') as HTMLTextAreaElement;
    if(root.activeElement !== ta) ta.value = squadText();
  }
  const ruckSay = (text: string) => { root.getElementById('ltRuckMsg')!.textContent = text; paintRucks(); };
  const promptFor = (e: TagEvent, step: string) =>
    step === 'pos' ? (e.type === 'penalty' ? 'Click: where the penalty was given' : 'Click: where it was kicked from')
    : step === 'end' ? 'Click: where it landed'
    : step === 'option' ? 'What did we choose?'
    : 'Made or missed?';
  /* Pass 4's prompt on the video, and the choices it needs. */
  const measureControls = () => {
    const cur = currentStep();
    if(!cur) return [];
    const list: {key: string; label: string; on: boolean; title?: string; row?: number; info?: boolean}[] = [{key: '', label: promptFor(cur.e, cur.step), on: false, info: true}];
    const suggested = cur.e.auto?.attrs?.option;
    if(cur.step === 'option') for(const [k, n] of [['shot', 'Shot'], ['kick', 'Kick to touch'], ['tap', 'Tap'], ['scrum', 'Scrum']]) list.push({key: 'choose:'+k, label: n, on: k === suggested, row: 1, title: k === suggested ? 'Suggested from Track' : undefined});
    if(cur.step === 'result') list.push({key: 'choose:made', label: 'Made', on: false, row: 1}, {key: 'choose:missed', label: 'Missed', on: false, row: 1});
    list.push({key: 'skip', label: 'Skip', on: false, row: 1, title: 'Esc'});
    return list;
  };
  const pressMeasure = (key: string) => {
    if(key === 'skip') return measureSay(skipMeasure());
    if(key.startsWith('choose:')) measureSay(measureChoose(key.slice(7)));
  };
  const measureSay = (text: string) => { root.getElementById('ltMeasMsg')!.textContent = text; paintMeasure(); };

  /* The video's clicks: Track takes them for the ball's position, Measure
     for start and end points; elsewhere they're Veo's (or map placing). */
  /* Track's band on the video: the ball's zone (try line to 22, 22 to
     halfway, …), coloured by what holds: clock stopped yellow, then ball
     dead grey, else blue for our ball and red for theirs. */
  const BANDS: Record<string, [number, number]> = {opp22: [100, 320], oppHalf: [320, 600], ourHalf: [600, 880], our22: [880, 1100]};
  const trackBand = () => {
    const v = findVideo();
    if(!v) return null;
    const c = contextAt(v.currentTime, veoTime.half!() ?? (state.currentHalf === 2 ? 2 : 1));
    // Stopped: say so over the picture, no band.
    if(c.clock === 'off') return {words: [{text: 'CLOCK OFF'}]};
    if(c.ball === 'dead') return {words: [{text: 'BALL DEAD'}]};
    if(!c.zone) return null;
    const [y0, y1] = BANDS[c.zone];
    // Live with nobody's ball (a Ctrl-click, or a set piece before the
    // click says whose): yellow.
    const colour = c.poss === 'opp' ? '#E8452C' : c.poss === 'us' ? '#2F80ED' : '#F5D000';
    return {y0, y1, colour};
  };

  /* Tag's overlay: the band (Show overlay) and, with Show event names, the
     name of the event the video has just reached in place of the word. */
  const NAME_FOR = 1.8; // seconds an event's name stays up
  const checked = (id: string) => !!(root.getElementById(id) as HTMLInputElement | null)?.checked;
  const tagOverlay = () => {
    const band = checked('ltTagOverlay') ? trackBand() : null;
    const now = findVideo()?.currentTime ?? 0;
    // Every event still up, in time order, one box each.
    const evs = checked('ltTagNames') ? state.events.filter(x => !isSuggested(x) && x.videoTime != null && x.videoTime <= now + 0.3 && now - x.videoTime <= NAME_FOR)
      .sort((a, b) => a.videoTime! - b.videoTime!) : [];
    return evs.length ? {...band, words: evs.map(e => ({text: shortName(e), tone: eventSide(e)}))} : band;
  };

  /* Track's buttons on the video itself, top right. Pass 1 is kept to
     the minimum at speed: the ball dead (why is worked out afterwards,
     from Veo's lineouts and scrums and from Pass 2's events), the clock,
     and the half's whistle. Clicking the ball is play on; Veo's lineouts
     and scrums restart it by themselves. Before a half has kicked off, a
     Kick-off pair starts it. */
  const trackControls = () => {
    const v = findVideo();
    const half: HalfNum = veoTime.half!() ?? (state.currentHalf === 2 ? 2 : 1);
    const c = contextAt(v?.currentTime ?? 0, half);
    const list: {key: string; label: string; on: boolean; title?: string; row?: number; tone?: 'us' | 'opp'}[] = [
      {key: 'dead', label: 'Ball dead', on: c.ball === 'dead', title: 'D: the ball is dead. Click the ball (or Veo\'s lineout / scrum) to restart.'},
      ...(c.ball === 'dead' ? [
        {key: 'kick', label: 'Kick', on: false, title: 'K: a kick while the ball is dead (a penalty to touch, a shot at goal). Pass 2 plays it.'},
        {key: 'restart', label: 'Restart', on: false, title: 'R: the restart kick (after a conversion or penalty goal, a drop-out). Ball live; click whose after.'},
      ] : []),
      {key: 'clock', label: 'Clock stopped', on: c.clock === 'off', title: 'C'},
      {key: 'ht', label: half === 2 ? 'Full-time' : 'Half-time', on: halfOver(), title: 'The final whistle of this half: ball dead, clock stopped'},
    ];
    if(c.ball === 'dead' && !halfOver() && !marksIn(half).some(m => m.kind === 'zone' || (m.kind === 'ball' && m.value === 'live'))){
      for(const t of ['us', 'opp'] as const) list.push({key: 'go:kickOff:'+t, label: 'Kick-off', on: false, row: 1, tone: t, title: 'Kick-off'+(t === 'us' ? ' (ours)' : ' (theirs)')+': starts the half'});
    }
    return list;
  };
  const pressControl = (key: string) => {
    const [what, arg] = key.split(':');
    const say = (m: TrackMark | null) => { root.getElementById('ltTrackMsg')!.textContent = m ? markLabel(m) : ''; paintTrack(); };
    if(what === 'clock') return track(toggleMatchClock)();
    if(what === 'dead') return track(markDead)();
    if(what === 'kick') return track(markDeadKick)();
    if(what === 'restart') return track(markRestartKick)();
    if(what === 'ht'){
      if(halfOver()) return;
      const half = veoTime.half!() ?? (state.currentHalf === 2 ? 2 : 1);
      say(markPeriod('end'));
      // No half markers from Veo: tagging moves on to the second half.
      if(half === 1 && !halvesKnown(halfStarts())){ setHalf(2); paintHalf(); }
      return;
    }
    if(what === 'go') say(markRestart(arg, key.split(':')[2] === 'opp' ? 'opp' : 'us'));
  };

  function setVideoClicks(){
    videoPlace?.setOverlay(view === 'track' ? trackBand : view === 'tag' && (checked('ltTagOverlay') || checked('ltTagNames')) ? tagOverlay : null);
    videoPlace?.setControls(view === 'track' ? trackControls : view === 'measure' ? measureControls : null,
      view === 'track' ? pressControl : pressMeasure);
    videoPlace?.setAsk(view === 'track' ? askVeo : view === 'tag' ? askSuggestion : null,
      view === 'track' ? decideVeoNow : answerTag, chooseInAsk);
    videoPlace?.setClicks(
      view === 'track' ? (p, side) => { const msg = markZone(p, side ?? undefined); paintTrack(); return msg; }
      : view === 'measure' ? p => { const msg = measureClick(p); paintMeasure(); return msg; }
      : null);
  }

  /* The speed picked here sticks, even when Veo swaps its <video>. */
  let rate = 1;
  function paintPlay(){
    const v = findVideo();
    const playing = !!v && !v.paused;
    root.querySelectorAll<HTMLElement>('.lt-pp').forEach(b => {
      b.innerHTML = playing ? ICON.pause : ICON.play;
      b.title = (playing ? 'Pause' : 'Play')+(view === 'track' ? ' (P)' : ' (Space)');
      b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    });
    root.querySelectorAll<HTMLElement>('[data-action="vidRate"]').forEach(b => b.classList.toggle('active', Number(b.dataset.arg) === rate));
    root.querySelectorAll<HTMLElement>('.lt-mute').forEach(b => {
      b.innerHTML = v?.muted ? ICON.muted : ICON.sound;
      b.title = (v?.muted ? 'Unmute' : 'Mute')+(view === 'tag' || view === 'players' ? '' : ' (M)');
      b.setAttribute('aria-label', v?.muted ? 'Unmute' : 'Mute');
      b.classList.toggle('active', !!v?.muted);
    });
  }
  /* Track's Space: on to the next of Veo's events after the video's time,
     from 3 s before it so it can be seen forming, playing. */
  const nextVeoEvent = () => {
    const v = findVideo();
    if(!v) return;
    const next = readMarkers().map(m => ({label: m.label, t: m.seconds + delayFor(m.label)}))
      .filter(m => m.t > v.currentTime + 3.5).sort((a, b) => a.t - b.t)[0];
    const msg = root.getElementById('ltTrackMsg');
    if(!next){ if(msg) msg.textContent = 'No more Veo events after here.'; return; }
    v.currentTime = Math.max(0, next.t - 3);
    v.play().catch(() => {});
    if(msg) msg.textContent = 'Next: '+next.label;
  };
  const vidMute = () => { const v = findVideo(); if(v) v.muted = !v.muted; paintPlay(); };
  const vidPlay = () => { const v = findVideo(); if(v){ if(v.paused) v.play().catch(() => {}); else v.pause(); } };
  const vidSkip = (d: number) => { const v = findVideo(); if(v) v.currentTime = Math.max(0, v.currentTime + d); };
  const vidRate = (r: number) => { rate = r; const v = findVideo(); if(v) v.playbackRate = r; paintPlay(); };

  function paintSetup(){
    const named = !!(teamName() && oppName());
    check('ltChkTeams', named, named ? teamName()+' v '+oppName() : 'Fill in both above');
    const halves = halvesKnown(halfStarts());
    check('ltChkHalves', halves, halves ? 'From Veo\'s Half start markers' : 'No Half start markers in Veo: pick H1 / H2 while tagging');
    const st = videoPlace?.status();
    if(st){
      check('ltChkCal', st.calibrated, st.calibrated ? 'Done' : 'Click halfway, then a 22, on the video');
      check('ltChkAttack', st.attack !== null, st.attack ? 'Towards the camera\'s '+st.attack : 'Not set');
    }
  }
  await mountApp({
    root,
    timeSource: veoTime,
    storage: storageFor(slug),
    shareId: () => sharedIdFor(slug),
    extraActions: {
      seekVeo: arg => veoTime.seek(Number(arg) - 5),
      vidPlay, vidMute,
      vidSkip: arg => vidSkip(Number(arg)),
      vidRate: arg => vidRate(Number(arg) || 1),
      pickMeasure: arg => { selectMeasure(arg); measureSay(''); },
      pickRuck: arg => { selectRuck(arg); ruckSay(''); },
      ptag: arg => ptag(arg),
      spSet: arg => { if(!sp) return; const [what, t] = arg.split(':'); if(what === 'team') sp.team = t as 'us' | 'opp'; else sp.winner = t as 'us' | 'opp' | 'none'; paintSetPiece(); },
      spOk: () => settleSetPiece(true),
      spLater: () => settleSetPiece(false),
      toggleAllTags: () => app.classList.toggle('all-tags'),
      tagAccept: arg => { reviewAccept(arg); afterAnswer(); },
      veoAccept: arg => veoDecide([arg], true),
      veoDismiss: arg => veoDecide([arg], false),
      veoAcceptAll: () => veoDecide(marksIn('all').filter(veoPending).map(m => m.id), true),
      pickPlayerEvent: arg => { selectPlayerEvent(arg); playersSay(''); },
      dropPlayer: arg => { const [id, n] = arg.split(':'); removePlayer(id, Number(n)); paintPlayers(); },
      removeEvent: arg => { removeEvent(arg); paintMeasure(); paintRucks(); paintPlayers(); paintTrack(); },
      // Leaving Reduced for Full, or back: Track and Measure come and go.
      setWorkflow: arg => {
        setWorkflow(arg === 'reduced' ? 'reduced' : 'full');
        if(state.workflow === 'reduced' && (view === 'track' || view === 'measure')) showView('tag');
      },
      // Undo can bring back Track marks, which these lists show.
      undoLast: () => { undoLast(); paintTrack(); paintMeasure(); paintRucks(); paintPlayers(); },
      deleteAllMarks: () => {
        const n = state.marks.length;
        if(!n){ root.getElementById('ltTrackMsg')!.textContent = 'Nothing tracked to delete.'; return; }
        if(!confirm('Delete all '+n+' tracked changes on this match'+(isSharing() ? ', for everyone on it' : '')+'? Veo\'s own markers stay. Undo last puts them back.')) return;
        const gone = removeAllMarks();
        root.getElementById('ltTrackMsg')!.textContent = 'Deleted '+gone+'. Undo last puts them back.';
        paintTrack();
      },
      seekTo: arg => veoTime.seek(Math.max(0, Number(arg) - 1)),
      trackKickOff: arg => kickOff(arg === 'opp' ? 'opp' : 'us'),
      trackPeriod: arg => track(() => markPeriod(arg === 'end' ? 'end' : 'start'))(),
      trackBall: track(markDead),
      trackClock: track(toggleMatchClock),
      removeMark: arg => { removeMark(arg); paintTrack(); },
      nudgeMark: arg => nudge?.id === arg ? closeNudge(false) : openNudge(arg),
      nudgeSave: () => closeNudge(true),
      nudgePoss: () => { if(nudge?.poss){ nudge.poss = nudge.poss === 'us' ? 'opp' : 'us'; paintNudgePoss(); } },
      nudgeCancel: () => closeNudge(false),
      // The event log is on Stats; its ✎ opens the event in Review.
      editEvent: arg => { openReview(arg); showView('review'); },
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
  fixTagMode('detailed');

  // Someone already shares this recording: follow it.
  sharedMatchExists(sharedIdFor(slug)).then(yes => {
    if(yes && current === entry) joinSharing(sharedIdFor(slug));
  });

  loadCameraData(slug).then(data => {
    if(!data || current !== entry) return;
    // The half of the frame being clicked, else the half being tagged.
    videoPlace = createVideoPlace(root, data, slug, () => veoTime.half!() ?? (state.currentHalf === 2 ? 2 : 1), paintSetup);
    setVideoClicks();
    app.classList.add('has-camera');
  });

  // An autosave may have been left in Match view; always open on Tagging.
  showView('tag');

  $input('matchTime').readOnly = true;
  $input('teamName').addEventListener('input', paintSetup);
  $input('oppName').addEventListener('input', paintSetup);
  if(!teamName() && !oppName()){
    const teams = matchTeams();
    if(teams){
      $input('teamName').value = teams[0];
      $input('oppName').value = teams[1];
      onMetaChange();
    }
  }
  paintSetup();
  paintSquad();
  root.getElementById('ltSquad')!.addEventListener('change', ev => { setSquadFromText((ev.target as HTMLTextAreaElement).value); paintSquad(); });
  root.getElementById('ltPlayerTypes')!.addEventListener('change', ev => {
    const el = ev.target as HTMLInputElement;
    if(el.dataset.ptype) setPlayerType(el.dataset.ptype, el.checked);
  });
  /* Pass 2 plays live time only: the playlist jumps each stoppage. */
  // A question on screen when the playlist would skip on: stop there
  // instead, and make the jump once it's answered (afterAnswer).
  const playlist = createPlaylist(s => veoTime.seek(s), () => findVideo()?.pause(), next => {
    if(!questionKey() || !checked('ltPauseAsk')) return false;
    findVideo()?.pause();
    pausedForAsk = true;
    heldJump = next;
    return true;
  });
  let spansSig = '';
  const liveOnly = root.getElementById('ltLiveOnly') as HTMLInputElement;
  const followPlaylist = (v: HTMLVideoElement) => {
    if(view !== 'tag' || !isFinite(v.duration)){ if(spansSig){ playlist.set(null); spansSig = ''; } return; }
    const spans = liveSpans(v.duration);
    const sig = (liveOnly.checked ? '' : 'off:')+spans.map(x => x.start.toFixed(1)+'-'+x.end.toFixed(1)).join(',');
    if(sig !== spansSig){
      spansSig = sig;
      playlist.set(liveOnly.checked ? spans : null);
      // How long Pass 2 plays: the live spans, in minutes.
      const mins = Math.round(spans.reduce((n, x) => n + x.end - x.start, 0) / 60);
      root.getElementById('ltLiveMins')!.textContent = '('+mins+' min)';
    }
    if(!liveOnly.checked) return;
    playlist.tick(v.currentTime, !v.paused);
  };
  liveOnly.addEventListener('change', () => { spansSig = ''; });
  root.getElementById('ltTagOverlay')!.addEventListener('change', setVideoClicks);
  root.getElementById('ltTagNames')!.addEventListener('change', setVideoClicks);
  // render() rewrites the app's own event log on every change (a tag, an
  // edit, another device's), so Tag's list follows it.
  // Another device's dismissals take Veo's markers out here too.
  let decisionsSig = '';
  new MutationObserver(() => {
    const d = state.dismissed.join()+'#'+state.accepted.join();
    if(d !== decisionsSig){ decisionsSig = d; applyVeo(); paintTrack(); }
    paintTagLog();
    autoSuggest();
  }).observe(root.getElementById('eventLog')!, {childList: true});

  /* Suggestions (infer.ts) are made as Track and Veo's markers come in,
     not only from Review's button: re-run whenever what they read from
     changes. Not before Veo's markers have had time to appear, or the
     suggestions from them would be taken out and made again. */
  let suggestSig = '', veoSettled = false;
  const autoSuggest = () => {
    if(!veoSettled) return;
    const sig = markerSig+'#'+state.dismissed.length+'#'+
      state.marks.map(m => m.id+m.t+m.kind+m.value+(m.poss ?? '')+(m.how ?? '')+(m.reason ?? '')+(m.tv ?? '')).join('|')+'#'+
      state.events.map(e => e.id+e.type+e.half+(e.outcome ?? '')+(e.videoTime ?? '')+(e.auto ? 'a' : '')+(e.attrs?.side ?? '')+(e.attrs?.by ?? '')).join('|');
    if(sig === suggestSig) return;
    suggestSig = sig;
    if(suggestFromTrack()) render();
  };
  const settleTimer = setTimeout(() => { veoSettled = true; autoSuggest(); }, 6000);
  // Pass 3: the queue of events still needing something, played in turn.
  root.getElementById('ltPlayQueue')!.addEventListener('change', ev => setReviewQueue((ev.target as HTMLInputElement).checked));

  // Follow the video: the time display, and the half once Veo has marked them.
  const timeLabel = root.querySelector('label[for="matchTime"]')!;
  const onTime = () => {
    const v = findVideo();
    if(!v) return;
    paintClock();
    followVideo(v.currentTime, !v.paused);
    watchWhistles(v); // before the playlist jumps the dead spell
    followPlaylist(v);
    if(view === 'tag'){ paintPossTag(); paintTagLog(); }
    paintTrack();
    const starts = halfStarts();
    const known = halvesKnown(starts);
    const h = halfOf(v.currentTime, starts);
    if(app.classList.contains('no-halves') === known){ app.classList.toggle('no-halves', !known); paintSetup(); }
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
  const onMeta = fromVeoVideo(() => {
    paintVeoEvents(root);
    // A new <video> (Veo swaps it while loading) starts at normal speed.
    const v = findVideo();
    if(v && v.playbackRate !== rate) v.playbackRate = rate;
  });
  const onPlayState = fromVeoVideo(paintPlay);
  document.addEventListener('timeupdate', onTimeEvt, true);
  document.addEventListener('seeked', onTimeEvt, true);
  // 'seeking' already carries the target time, so the half is right even
  // while a long jump is still buffering.
  document.addEventListener('seeking', onTimeEvt, true);
  document.addEventListener('loadedmetadata', onMeta, true);
  for(const t of ['play', 'pause', 'ratechange', 'volumechange']) document.addEventListener(t, onPlayState, true);
  paintPlay();
  root.getElementById('veoEvents')!.addEventListener('toggle', () => paintVeoEvents(root));
  paintVeoEvents(root);
  onTime();

  /* Veo draws its markers a while after the video loads, and adds to them,
     so they're re-read every couple of seconds rather than only on a time
     update (which a paused video never sends). Its "Half start" and "Half
     end" become Track's half marks, and its tries and conversions dead
     ball. */
  let markerSig = '';
  let veoMarks: TrackMark[] = [];
  /* Veo's set pieces and scores count straight away, provisionally; in
     Track each is accepted (✓, Enter) or dismissed (✕, gone for good). */
  const applyVeo = () => setExternalMarks(veoMarks.filter(m => !state.dismissed.includes(m.id)));
  const readVeo = () => {
    const ms = readMarkers();
    const sig = ms.map(m => m.label+m.seconds.toFixed(1)).join('|');
    if(sig === markerSig) return;
    markerSig = sig;
    if(ms.length) veoSettled = true;
    const starts = halfStarts(ms);
    const at = (raw: number, label: string) => {
      const s = Math.max(0, raw + delayFor(label));
      const h = halfOf(s, starts);
      return {half: h, t: s, time: fmtClock(starts.length ? s - (starts[h - 1] ?? 0) : s)};
    };
    // Half start / end set the halves; a try or conversion is dead ball
    // until the restart (the next position click, or a kick-off).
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
    paintVeoEvents(root);
    onTime();
    paintSetup();
    paintTrack();
    render();
  };
  readVeo();
  const veoTimer = setInterval(readVeo, 2000);
  const timelineRows = createTimelineRows(s => veoTime.seek(s));

  /* Pass keys, wherever the focus is. On Track, D flips the ball live /
     dead, C the clock and K (Shift+K) tags a kick-off; on Measure, R times a ruck and Esc drops a
     half-done measurement. On both, Space plays / pauses, ← → skip and M mutes. Caught before Veo's own shortcuts see them. */
  const onTrackKey = (e: KeyboardEvent) => {
    if(!['track', 'measure', 'rucks', 'tag', 'players'].includes(view) || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.composedPath()[0] as Element | undefined;
    const k = e.key.toLowerCase();
    // Adjusting a time on Track: the arrows move the slider, not the video,
    // whether or not the slider has the focus.
    if(view === 'track' && nudge && ['arrowleft', 'arrowright', 'enter', 'escape'].includes(k)
      && (target?.id === 'ltNudgeRange' || !target?.closest?.('input, textarea, select, [contenteditable]'))){
      e.preventDefault();
      e.stopPropagation();
      if(e.type !== 'keydown') return;
      if(k === 'enter' || k === 'escape'){ if(!e.repeat) closeNudge(k === 'enter'); }
      else stepNudge((k === 'arrowleft' ? -1 : 1)*(e.shiftKey ? 1 : 0.1));
      return;
    }
    if(target?.closest?.('input, textarea, select, [contenteditable]')) return;
    // Tag (pass 2): a letter for each button of its grid (shown on the
    // button), R for a ruck forming, and the video keys.
    // Players (pass 6) types numbers, so it has no M: mute with the button.
    // As typed (P is a penalty, p a pass); e and x in either case.
    const tagKey = view === 'tag' && app.classList.contains('poss-tag')
      ? PTAG_KEYS.get(e.key) ?? (PTAG_EITHER_CASE.has(k) ? PTAG_KEYS.get(k) : undefined) : undefined;
    const why = view === 'tag' && !sp ? whyNow() : null;
    const asking = view === 'tag' ? !!why || !!suggestionNow() : view === 'track' && !!veoNow();
    const whyKey = why ? whyFor(e.key, k) : null;
    const keys = view === 'tag' ? [' ', 'arrowleft', 'arrowright', ...(tagKey && !whyKey ? [k] : []), ...(whyKey ? [k] : []), ...(sp || asking ? ['enter', 'escape'] : [])]
      : view === 'players' ? [' ', 'arrowleft', 'arrowright', 'enter', 'escape', 'backspace', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
      : [' ', 'arrowleft', 'arrowright', 'm', ...(view === 'track' ? ['d', 'c', 'k', 'r', 'p', ...(asking ? ['enter', 'escape'] : [])] : view === 'rucks' ? ['r', 'n'] : ['escape'])];
    if(!keys.includes(k)) return;
    e.preventDefault();
    e.stopPropagation();
    if(e.type !== 'keydown' || e.repeat) return;
    // Track: Space jumps to Veo's next event (D, then Space, and there's
    // the scrum); P plays / pauses instead.
    if(whyKey) answerWhy(whyKey);
    else if(tagKey) ptag(tagKey);
    else if(k === ' ' && view === 'track') nextVeoEvent();
    else if(k === 'p' && view === 'track') vidPlay();
    else if((k === 'enter' || k === 'escape') && view === 'track') decideVeoNow(k === 'enter');
    else if(k === ' ') vidPlay();
    else if(k === 'm') vidMute();
    else if(k === 'arrowleft' || k === 'arrowright') vidSkip(k === 'arrowleft' ? -5 : 5);
    else if(k === 'k') track(markDeadKick)();
    else if(k === 'r' && view === 'track') track(markRestartKick)();
    else if(k === 'd') track(markDead)();
    else if(k === 'c') track(toggleMatchClock)();
    else if(view === 'tag' && sp && (k === 'enter' || k === 'escape')) settleSetPiece(k === 'enter');
    else if(view === 'tag' && (k === 'enter' || k === 'escape')) answerTag(k === 'enter');
    else if(k === 'r') ruckSay(timeRuck(e.shiftKey));
    else if(k === 'n' && view === 'rucks') ruckSay(noRuck());
    else if(view === 'players' && /^[0-9]$/.test(k)){ state.playerQuery = (state.playerQuery + k).slice(-2); paintPlayers(); }
    else if(view === 'players' && k === 'backspace'){ state.playerQuery = state.playerQuery.slice(0, -1); paintPlayers(); }
    else if(view === 'players' && k === 'enter'){
      const q = state.playerQuery;
      state.playerQuery = '';
      playersSay(q ? addPlayer(Number(q)) : nextPlayerEvent());
    }
    else if(view === 'players' && k === 'escape'){ state.playerQuery = ''; playersSay(nextPlayerEvent()); }
    else if(k === 'escape') measureSay(skipMeasure());
  };
  for(const type of ['keydown', 'keyup', 'keypress'] as const) document.addEventListener(type, onTrackKey, true);

  entry.cleanup = () => {
    stopSharing();
    videoPlace?.destroy();
    timelineRows.destroy();
    clearInterval(veoTimer);
    clearTimeout(settleTimer);
    setExternalMarks([]);
    for(const type of ['keydown', 'keyup', 'keypress'] as const) document.removeEventListener(type, onTrackKey, true);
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
