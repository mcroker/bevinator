/* The extension's passes: what each button and key does, the questions
   asked over the video, and what the video's overlay shows. Everything
   here works on `state` (the session tier: the pass on show, the question
   open…), so it runs the same in the Veo tab and in a window detached
   from it; anything that needs the video itself goes through the clock's
   time source or a command to the Veo tab (session/link.ts). */

import { state, type View } from '../state';
import { changed } from '../store';
import { say } from '../flash';
import type { EventType, HalfNum, Stoppage, TagEvent, TrackMark } from '../types';
import { pauseVideo, playVideo, seekVideo, timeLabelAt, videoHalf, videoSeconds } from '../clock';
import { def, eventLabel, eventSide, isSuggested, needsInfo, optionName, shortName } from '../catalogue';
import { inferStoppage, setPieceGuess } from '../infer';
import { log, removeEvent, saveEdit, setHalf, setWorkflow } from '../tagging';
import { REVIEW_KEYS, reviewAccept, reviewStep } from '../review';
import { DIGITS, bind, dirOf, keyFor, runKey, type Binding, type KeyAction, type KeyIn } from '../keys';
import { patchEvent, pushDismissed } from '../sync/sync';
import { undoGroup } from '../undo';
import {
  STOPPAGES, contextAt, halfOver, isExternal, markDead, markDeadKick, markLabel, markPeriod, markRestart, markRestartKick,
  marksIn, moveEvent, moveMark, setMarkPoss, setStoppageReason, toggleMatchClock,
} from '../track';
import { currentStep, locateList, measureChoose, noRuck, pendingStep, ruckDone, ruckList, selectMeasure, selectRuck, skipMeasure, timeRuck } from '../measure';
import { addPlayer, nextPlayerEvent, playerList, selectPlayerEvent } from '../players';
import { command } from '../session/link';
import { getVideo, halvesKnown } from '../session/video';
import type { Workflow } from '../types';

/* ---- the passes ---- */

/* The passes in order: Setup, Track (pass 1: where the ball is, whose it
   is, live or dead, clock), Tag (pass 2: what happened), Review (pass 3:
   outcomes and details), Locate (4), Rucks (5), Players (6), then Stats
   (7). The Simplified workflow is just Tag and Review. Tagging needs no
   half choice: each tag takes its half from the video. */
export const PASSES: [View, string, string, string][] = [
  ['setup', '0', 'Setup', 'Pass 0 · teams, calibration, attack direction, squad, timing'],
  ['track', '1', 'Track', 'Pass 1 · at speed: where the ball is, whose, dead or live, the clock'],
  ['tag', '2', 'Tag', 'Pass 2 · live time only: tap what happens'],
  ['review', '3', 'Review', 'Pass 3 · only what still needs an outcome or detail'],
  ['measure', '4', 'Locate', 'Pass 4 · where penalties, kicks, goal kicks and restarts were'],
  ['rucks', '5', 'Rucks', 'Pass 5 · ruck speed: '+keyFor('ballOut')+' when the ball comes out'],
  ['players', '6', 'Players', 'Pass 6 · who was involved'],
  ['stats', '7', 'Stats', 'Stats, observations and exports'],
];
export const FULL_ONLY: View[] = ['track', 'measure', 'rucks', 'players'];

/** The half the video is in, else the one being tagged. */
export const halfNow = (): HalfNum => videoHalf() ?? (state.currentHalf === 2 ? 2 : 1);
const now = () => videoSeconds();

/* Stats and Review open on the whole match; Stats' H1 / H2 / Match only
   filter what is shown. Coming back to a tagging pass returns to the half
   you left, unless the video says which half. Setup leaves it alone. */
let lastHalf: HalfNum = 1;
export function setView(next: View){
  if(state.view === 'tag' && state.currentHalf !== 'all') lastHalf = state.currentHalf;
  state.view = next;
  if(next === 'stats' || next === 'review') setHalf('all', true);
  else if(next !== 'setup') setHalf(videoHalf() ?? lastHalf, true);
  changed();
}

/** Leaving Simplified for Full, or back: Track and Measure come and go. */
export function chooseWorkflow(w: Workflow){
  setWorkflow(w);
  if(w === 'reduced' && FULL_ONLY.includes(state.view)) setView('tag');
}

/** No Veo half markers: the H1 / H2 buttons beside the time. */
export function pickHalf(h: HalfNum){ setHalf(h); }

/* ---- Track's messages ---- */

const trackSay = (m: TrackMark | null) => say('track', m ? markLabel(m) : 'The ball is already dead. Click the ball on the video to restart.');
export const track = (fn: () => TrackMark | null) => () => trackSay(fn());

/** Track's Advantage: where the referee starts playing it, nobody's in
    particular (whose is for Tag and Review). */
export function markAdvantage(){
  const e = log('advantage');
  say('track', e ? 'Advantage' : '');
}

export function kickOff(by: 'us' | 'opp'){
  const e = log('kickOff', undefined, {by});
  say('track', e ? (by === 'us' ? 'Our' : 'Their')+' kick-off · ball live' : '');
}

/* ---- Veo's markers in Track: accepted or dismissed ---- */

/* Veo's set pieces, scores and half starts / ends: in force at once,
   accepted or dismissed here. */
export const veoChoice = (m: TrackMark) => /^veo-(lo|sc|score|half)-/.test(m.id);
export const veoPending = (m: TrackMark) => veoChoice(m) && !state.accepted.includes(m.id);
export function veoDecide(ids: string[], ok: boolean){
  for(const id of ids){
    state.accepted = state.accepted.filter(x => x !== id);
    state.dismissed = state.dismissed.filter(x => x !== id);
    (ok ? state.accepted : state.dismissed).push(id);
  }
  pushDismissed();
  changed();
}
export const veoAcceptAll = () => veoDecide(marksIn('all').filter(veoPending).map(m => m.id), true);
const veoName = (m: TrackMark) => m.id.startsWith('veo-lo-') ? 'Lineout' : m.id.startsWith('veo-sc-') ? 'Scrum'
  : m.kind === 'period' ? 'Half '+m.value : m.label ?? markLabel(m);

/* ---- questions over the video ----
   Accepting while watching: the suggestion the video has just reached (up
   to 10 s back) is asked about in a box over the picture, Enter to accept
   and Esc to reject. Track asks about Veo's markers, Tag about suggested
   events, set pieces just tagged and dead balls with no reason. */

const ASK_FOR = 10;
function justReached<T>(items: T[], at: (x: T) => number): T | undefined {
  const t = now();
  return items.filter(x => at(x) <= t + 1 && t - at(x) <= ASK_FOR).sort((a, b) => at(a) - at(b)).pop();
}
// Only what playback has run past since the last seek (`armed`).
export const veoNow = () => justReached(marksIn('all').filter(m => veoPending(m) && state.armed.includes(m.id)), m => m.t);
export const suggestionNow = () => justReached(state.events.filter(e => e.auto && e.videoTime != null && state.armed.includes(e.id)), e => e.videoTime!);
export const suggestedLabel = (e: TagEvent) => eventLabel(e.auto ? {...e, outcome: e.outcome ?? e.auto.outcome, attrs: {...e.auto.attrs, ...e.attrs}} : e);

export function decideVeoNow(ok: boolean){
  const m = veoNow();
  if(!m) return;
  veoDecide([m.id], ok);
  say('track', (ok ? 'Accepted: ' : 'Rejected: ')+'Veo '+veoName(m).toLowerCase());
  afterAnswer();
}

function decideSuggestionNow(ok: boolean){
  const e = suggestionNow();
  if(!e) return;
  if(ok) reviewAccept(e.id);
  else if(isSuggested(e)) removeEvent(e.id); // made by the app: it goes
  else { delete e.auto; patchEvent(e.id, {auto: null}); changed(); } // yours: just the suggestion goes
  afterAnswer();
}

/** The box's ✕: closes the question for now, unanswered. A suggestion or
    a Veo marker is disarmed, so it's asked again when playback next runs
    past it; a dead ball's why and a set piece go as Later. */
export function skipAsk(){
  const disarm = (id: string) => { state.armed = state.armed.filter(x => x !== id); changed(); };
  if(state.view === 'track'){ const m = veoNow(); if(m) disarm(m.id); }
  else if(state.sp) return settleSetPiece(false);
  else if(whyNow()) return answerWhy(null);
  else { const e = suggestionNow(); if(e) disarm(e.id); }
  afterAnswer();
}

export const askVeo = () => { const m = veoNow(); return m ? {title: 'Veo: '+veoName(m), detail: 'H'+m.half+' '+m.time} : null; };

type Team = 'us' | 'opp';
const sideChoices = (label: string, what: string, cur: Team | 'none' | undefined, notDone = false) =>
  ({label, options: [...(['us', 'opp'] as const).map(t => ({key: what+':'+t, label: t === 'us' ? 'Ours' : 'Theirs', on: cur === t, tone: t})),
    ...(notDone ? [{key: what+':none', label: 'Not completed', on: cur === 'none'}] : [])]});
const LIVE_OPTIONS = ['tap', 'shotMissed', 'kickMissed'];
const isSetPiece = (e: TagEvent) => e.type === 'lineout' || e.type === 'scrum';
const spKey = (e: TagEvent) => e.type === 'scrum' ? 'feed' : 'throw';

/* Ball dead with no reason from Track (D, or an older build): when the
   video plays past the whistle, Tag asks why. The answer is Track's
   stoppage button after the fact (setStoppageReason: a penalty, free kick
   or handling error makes its event); Other stops it asking. Enter takes
   the guess from how play restarted (inferStoppage), lit; 1–6 pick. Esc
   leaves it for now. */
// [reason, name, key]: Tag's keys (handling error, lineout for touch,
// try, penalty, free kick), and other.
export const WHY: [Stoppage | 'other', string, KeyAction][] = [['handling', 'Handling error', 'handlingError'], ['touch', 'Touch', 'lineout'], ['try', 'Score', 'try'],
  ['penalty', 'PK', 'penalty'], ['freeKick', 'FK', 'freeKick'], ['other', 'Other', 'other']];
const GUESS: Record<string, Stoppage> = {'knock-on': 'handling', scrum: 'handling', touch: 'touch', try: 'try', penalty: 'penalty', 'free kick': 'freeKick'};
export function needsWhy(m: TrackMark){
  return !isExternal(m) && m.kind === 'ball' && m.value === 'dead' && (!m.reason || m.reason === 'other')
    && !state.dismissed.includes(m.id)
    && !state.events.some(e => !isSuggested(e) && e.half === m.half && ['penalty', 'freeKick', 'handlingError'].includes(e.type) && Math.abs((e.videoTime ?? -1e9) - m.t) <= 3);
}
/* "Already tagged (advantage played)": answer for Track, but make no
   event, as one was tagged before the whistle. Ticked to start with when
   a penalty, free kick or handling error was tagged in the 30 s before. */
const taggedBefore = (m: TrackMark) => state.events.some(e => !isSuggested(e) && e.half === m.half && ['penalty', 'freeKick', 'handlingError'].includes(e.type)
  && (e.videoTime ?? -1e9) <= m.t + 1 && m.t - (e.videoTime ?? -1e9) <= 30);
const whyNoEvent = (m: TrackMark) => state.whyTagged ?? taggedBefore(m);
const whyGuess = (m: TrackMark) => GUESS[inferStoppage(m)];

// Asked until answered, Later, or play is well past it (or back before it).
export function whyNow(): TrackMark | null {
  const m = state.whyId ? state.marks.find(x => x.id === state.whyId) : null;
  const t = now();
  return m && needsWhy(m) && t >= m.t - 2 && t - m.t <= 30 ? m : null;
}

/* Questions are asked as playback runs past their moment. A seek (back,
   or on more than a couple of seconds) clears the box; each comes back
   when playback reaches it again. A lineout or scrum being confirmed is
   left for later on a seek, so it comes back the same way. On each time
   update, in the Veo tab. */
let lastSeen = -1;
export function watchWhistles(t: number){
  const prev = lastSeen;
  lastSeen = t;
  if(prev < 0 || t === prev) return;
  if(t < prev || t - prev > 2){
    if(state.armed.length || state.whyId){ state.armed = []; state.whyId = null; changed(); }
    if(state.sp) settleSetPiece(false);
    return;
  }
  const passed = (x: number) => x > prev && x <= t + 0.05;
  const add = [...state.events.filter(e => e.auto && e.videoTime != null && passed(e.videoTime)).map(e => e.id),
    ...marksIn('all').filter(m => veoPending(m) && passed(m.t)).map(m => m.id)].filter(id => !state.armed.includes(id));
  if(add.length){ state.armed = [...state.armed, ...add]; changed(); }
  if(state.view !== 'tag') return;
  const m = state.marks.filter(x => passed(x.t) && needsWhy(x)).pop();
  if(!m) return;
  state.whyId = m.id;
  state.whyTagged = null;
  changed();
}

export function answerWhy(r: Stoppage | 'other' | null){
  const m = state.whyId ? state.marks.find(x => x.id === state.whyId) : null;
  state.whyId = null;
  if(m && r === 'other'){ state.dismissed.push(m.id); pushDismissed(); }
  else if(m && r) setStoppageReason(m.id, r, !whyNoEvent(m));
  changed();
  afterAnswer();
}

/* A question shows over the running video. Only when Live time only
   would skip on past it (the playlist's hold) is playback stopped, with
   "Pause for questions" ticked; once it's answered and no other is
   waiting, the jump is made and play goes on. */
export function questionKey(): string {
  if(state.view === 'tag'){
    if(state.sp) return 'sp:'+state.sp.id;
    const w = whyNow();
    if(w) return 'why:'+w.id;
    const e = suggestionNow();
    return e ? 'sug:'+e.id : '';
  }
  if(state.view === 'track'){ const m = veoNow(); return m ? 'veo:'+m.id : ''; }
  return '';
}

export function afterAnswer(){
  if(questionKey() || !state.pausedForAsk) return;
  state.pausedForAsk = false;
  if(state.heldJump !== null) seekVideo(state.heldJump);
  state.heldJump = null;
  changed();
  playVideo();
}

/** What Tag's box over the video asks: a dead ball's why, a set piece
    being confirmed, else the suggestion just reached. */
export function askSuggestion(){
  const sp = state.sp;
  const w = sp ? null : whyNow();
  if(w){
    const g = whyGuess(w);
    return {title: 'Ball dead: why?', detail: 'H'+w.half+' '+w.time, noLabel: 'Later', okLabel: g ? STOPPAGES[g].name : 'Other',
      choices: [{label: '', options: WHY.map(([k, n, key]) => ({key: 'why:'+k, label: n+' · '+keyFor(key), on: k === g}))}],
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
}

/* A choice in the box. On a suggestion it's the answer itself (set on
   the event, so the suggestion rules leave it be); Accept takes the rest. */
export function chooseInAsk(key: string){
  const [what, t] = key.split(':') as [string, Team];
  if(what === 'why') return answerWhy(t as unknown as Stoppage | 'other');
  if(what === 'whyTagged'){ const w = whyNow(); if(w){ state.whyTagged = !whyNoEvent(w); changed(); } return; }
  if(state.sp){
    spSet(what === 'team' ? 'team' : 'winner', t);
    return;
  }
  const e = suggestionNow();
  if(e && what === 'opt'){ e.attrs = {...e.attrs, option: t}; saveEdit(e); changed(); return; }
  if(!e || !isSetPiece(e)) return;
  if(what === 'team') e.attrs = {...e.attrs, [spKey(e)]: t};
  else e.outcome = (t as string) === 'none' ? 'notCompleted' : t === 'us' ? 'won' : 'lost';
  saveEdit(e);
  changed();
}

export function answerTag(ok: boolean){
  if(state.sp) return settleSetPiece(ok);
  const w = whyNow();
  if(w) return answerWhy(ok ? whyGuess(w) ?? 'other' : null);
  decideSuggestionNow(ok);
}

/* ---- Pass 2: one tap per event, the side from possession ---- */

/* [action, label, title, key]. The keys are in KEY (keys.ts). */
export type PTag = [string, string, string, KeyAction];
export const PTAGS: PTag[] = [
  ['tackle', 'Tackle', 'A tackle, by the side without the ball', 'tackle'],
  ['missed', 'Missed tackle', 'A missed tackle, by the side without the ball', 'missed'],
  ['pass', 'Pass', 'A pass by the side with the ball', 'pass'],
  ['carry', 'Carry', 'A carry by the side with the ball: gainline or line break is given in Review', 'carry'],
  ['error', 'Handling error', 'A knock-on or forward pass by the side with the ball: which, in Review', 'handlingError'],
  ['turnover', 'Turnover', 'The side without the ball wins it', 'turnover'],
  ['kick', 'Kick', 'A kick from hand by the side with the ball', 'kick'],
  ['penalty', 'Penalty', 'Whose is answered in Review', 'penalty'],
  ['fk', 'Free kick', 'Whose is answered in Review', 'freeKick'],
  ['maul', 'Maul', 'A maul, the ball with the side that had it', 'maul'],
  ['advantage', 'Advantage', 'The referee signals advantage: to the side with the ball (change it in Review)', 'advantage'],
  ['flag', '⚑ Follow up', 'Something to come back to: it stays to review until marked Done (or changed into what it was) in Review', 'followUp'],
];
/* Set pieces and scores mostly come from Veo's markers and Track, so their
   buttons are the small row at the bottom. */
export const PTAGS_MINOR: PTag[] = [
  ['lineout', 'Lineout', 'Won or lost is suggested from Track', 'lineout'],
  ['scrum', 'Scrum', 'Won or lost is suggested from Track', 'scrum'],
  ['try', 'Try', 'A try by the side with the ball', 'try'],
  ['conv', 'Conv ✓', 'A successful conversion, by the side that scored', 'conversion'],
  ['penGoal', 'Pen goal ✓', 'A successful penalty goal', 'penGoal'],
  ['dropGoal', 'Drop goal', 'A drop-goal attempt by the side with the ball: made or missed in Review', 'dropGoal'],
];

/** Who has the ball now, from Track. */
export const possNow = (): Team | undefined => contextAt(now(), halfNow()).poss;
/** Possession is tracked in this half: Tag shows its possession grid. */
export const possTracked = () => state.marks.some(m => m.half === halfNow() && m.kind === 'zone');

export function ptag(key: string){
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
    case 'advantage': log('advantage', undefined, {side: p}); break;
    case 'flag': log('flag'); break;
  }
}

/* A scrum or lineout tagged in pass 2: who fed or threw and who won it
   are worked out (knock-ons tagged before the whistle count, for
   advantage), then confirmed there and then. Enter takes it as shown;
   Esc leaves it as a suggestion for Review. */
function confirmSetPiece(e: TagEvent | null){
  if(!e) return;
  const g = setPieceGuess(e);
  state.sp = {id: e.id, key: e.type === 'scrum' ? 'feed' : 'throw', ...g};
  changed();
}

export function spSet(what: 'team' | 'winner', t: string){
  if(!state.sp) return;
  if(what === 'team') state.sp = {...state.sp, team: t as Team};
  else state.sp = {...state.sp, winner: t as Team | 'none'};
  changed();
}

export function settleSetPiece(confirm: boolean){
  const sp = state.sp;
  if(!sp) return;
  const e = state.events.find(x => x.id === sp.id);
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
  state.sp = null;
  changed();
  afterAnswer();
}

/** ✓ on a suggestion in Tag's list. */
export function tagAccept(id: string){ reviewAccept(id); afterAnswer(); }

/* Tag's list. An event Live Tag made itself is unconfirmed while it
   still wants something: a suggestion not yet taken, a stoppage's side,
   an auto goal kick's result. What the user tagged is confirmed as it is. */
export const madeByApp = (e: TagEvent) => !!e.auto || state.marks.some(m => m.ev === e.id) || (e.type === 'goalKick' && !!e.link);
export const unconfirmed = (e: TagEvent) => !!e.auto || (madeByApp(e) && needsInfo(e));

/* ---- Track's ⇆: adjusting a change's time ----
   A slider of ±5 s around where it was. The video follows the slider, so
   the moment can be seen; Save keeps it, Cancel puts the video back. ← →
   step a tenth of a second (Shift: one). */
export const NUDGE = 5;
export function nudgeRange(): [number, number] {
  const n = state.nudge;
  return n ? [-Math.min(NUDGE, n.t0), NUDGE] : [0, 0];
}

export function openNudge(id: string){
  if(state.nudge?.id === id) return closeNudge(false);
  const m = state.marks.find(x => x.id === id);
  // Or an event Track lists (advantage), by its video time.
  const e = m ? undefined : state.events.find(x => x.id === id && x.videoTime != null);
  if(m) state.nudge = {id, t0: m.t, poss: m.kind === 'zone' ? m.poss : undefined, off: 0};
  else if(e) state.nudge = {id, t0: e.videoTime!, off: 0};
  else return;
  pauseVideo();
  changed();
}

export function nudgeTo(off: number){
  const n = state.nudge;
  if(!n) return;
  const [lo, hi] = nudgeRange();
  state.nudge = {...n, off: Math.max(lo, Math.min(hi, Math.round(off * 10) / 10))};
  seekVideo(n.t0 + state.nudge.off);
  changed();
}

export const stepNudge = (by: number) => { if(state.nudge) nudgeTo(state.nudge.off + by); };

export function nudgePoss(){
  const n = state.nudge;
  if(n?.poss){ state.nudge = {...n, poss: n.poss === 'us' ? 'opp' : 'us'}; changed(); }
}

export function nudgeLabel(): string {
  const n = state.nudge;
  if(!n) return '';
  const half = (state.marks.find(x => x.id === n.id) ?? state.events.find(x => x.id === n.id))?.half ?? '';
  return 'H'+half+' '+timeLabelAt(n.t0 + n.off)+' · '+(n.off === 0 ? 'original' : (n.off > 0 ? '+' : '−')+Math.abs(n.off).toFixed(1)+' s');
}

export function closeNudge(save: boolean){
  const n = state.nudge;
  if(!n) return;
  const {id, t0, poss, off} = n;
  state.nudge = null;
  const ev = state.marks.some(x => x.id === id) ? undefined : state.events.find(x => x.id === id);
  if(ev){
    if(save && off){
      moveEvent(id, t0 + off);
      say('track', 'Moved '+Math.abs(off).toFixed(1)+' s '+(off > 0 ? 'later' : 'earlier')+': '+eventLabel(ev));
    } else seekVideo(t0);
    changed();
    return;
  }
  const before = state.marks.find(x => x.id === id);
  const swapped = save && poss && before?.kind === 'zone' && before.poss !== poss;
  // A swap and a move undo as one step.
  if(swapped || (save && off)) undoGroup('adjusting a tracked change', () => {
    if(swapped) setMarkPoss(id, poss!);
    if(save && off) moveMark(id, t0 + off);
  });
  const m = state.marks.find(x => x.id === id);
  if(save && off) say('track', m ? 'Moved '+Math.abs(off).toFixed(1)+' s '+(off > 0 ? 'later' : 'earlier')+': '+markLabel(m) : '');
  else {
    if(swapped) say('track', m ? 'Now '+markLabel(m) : '');
    seekVideo(t0);
  }
  changed();
}

/* ---- Locate (pass 4) ---- */

export const STEP_NAMES: Record<string, string> = {pos: 'where from', end: 'where it landed', option: 'our choice', result: 'made or missed'};
export const promptFor = (e: TagEvent, step: string) =>
  step === 'pos' ? (e.type === 'penalty' ? 'Click: where the penalty was given' : 'Click: where it was kicked from')
  : step === 'end' ? 'Click: where it landed'
  : step === 'option' ? 'What did we choose?'
  : 'Made or missed?';

export type Control = {key: string; label: string; on: boolean; title?: string; row?: number; tone?: Team; info?: boolean};

/** Pass 4's prompt on the video, and the choices it needs. */
export function measureControls(): Control[] {
  const cur = currentStep();
  if(!cur) return [];
  const list: Control[] = [{key: '', label: promptFor(cur.e, cur.step), on: false, info: true}];
  const suggested = cur.e.auto?.attrs?.option;
  if(cur.step === 'option') for(const [k, n] of [['shot', 'Shot'], ['kick', 'Kick to touch'], ['tap', 'Tap'], ['scrum', 'Scrum']]) list.push({key: 'choose:'+k, label: n, on: k === suggested, row: 1, title: k === suggested ? 'Suggested from Track' : undefined});
  if(cur.step === 'result') list.push({key: 'choose:made', label: 'Made', on: false, row: 1}, {key: 'choose:missed', label: 'Missed', on: false, row: 1});
  list.push({key: 'skip', label: 'Skip', on: false, row: 1, title: keyFor('reject')});
  return list;
}

export function pressMeasure(key: string){
  if(key === 'skip') return say('meas', skipMeasure());
  if(key.startsWith('choose:')) say('meas', measureChoose(key.slice(7)));
}

/* ---- Track on the video ---- */

/* Track's band on the video: the ball's zone (try line to 22, 22 to
   halfway, …), coloured by what holds: clock stopped yellow, then ball
   dead grey, else blue for our ball and red for theirs. */
const BANDS: Record<string, [number, number]> = {opp22: [100, 320], oppHalf: [320, 600], ourHalf: [600, 880], our22: [880, 1100]};
export type Overlay = {y0?: number; y1?: number; colour?: string; words?: {text: string; tone?: Team}[]} | null;

export function trackBand(): Overlay {
  const c = contextAt(now(), halfNow());
  // Stopped: say so over the picture, no band.
  if(c.clock === 'off') return {words: [{text: 'CLOCK OFF'}]};
  if(c.ball === 'dead') return {words: [{text: 'BALL DEAD'}]};
  if(!c.zone) return null;
  const [y0, y1] = BANDS[c.zone];
  // Live with nobody's ball (a Ctrl-click, or a set piece before the
  // click says whose): yellow.
  const colour = c.poss === 'opp' ? '#E8452C' : c.poss === 'us' ? '#2F80ED' : '#F5D000';
  return {y0, y1, colour};
}

/* The video's overlay on every pass: Track's band (Show overlay, Z) and,
   with Show event names, the name of each event the video has just reached
   in place of the word. Track's dead-ball kicks (K) show as Kick too, and
   Advantage, an event, by its name. */
const NAME_FOR = 1.8; // seconds an event's name stays up
export function videoOverlay(): Overlay {
  const band = state.overlay ? trackBand() : null;
  const t = now();
  const up = (s: number) => s <= t + 0.3 && t - s <= NAME_FOR;
  // Every event still up, in time order, one box each.
  const words = !state.tagNames ? [] : [
    ...state.events.filter(x => !isSuggested(x) && x.videoTime != null && up(x.videoTime) && !state.hideTypes.includes(x.type))
      .map(e => ({t: e.videoTime!, text: shortName(e), tone: eventSide(e)})),
    ...state.marks.filter(m => m.kind === 'kick' && up(m.t)).map(m => ({t: m.t, text: 'Kick', tone: undefined})),
  ].sort((a, b) => a.t - b.t);
  return words.length ? {...band, words: words.map(({text, tone}) => ({text, tone}))} : band;
}

/* Track's buttons on the video itself, top right. Pass 1 is kept to the
   minimum at speed: the ball dead (why is worked out afterwards, from
   Veo's lineouts and scrums and from Pass 2's events), the clock, and the
   half's whistle. Clicking the ball is play on; Veo's lineouts and scrums
   restart it by themselves. Before a half has kicked off, a Kick-off pair
   starts it. */
export function trackControls(): Control[] {
  const half = halfNow();
  const c = contextAt(now(), half);
  const list: Control[] = [
    {key: 'dead', label: 'Ball dead', on: c.ball === 'dead', title: keyFor('dead')+': the ball is dead. Click the ball (or Veo\'s lineout / scrum) to restart.'},
    ...(c.ball === 'dead' ? [
      {key: 'kick', label: 'Kick', on: false, title: keyFor('kick')+': a kick while the ball is dead (a penalty to touch, a shot at goal). Pass 2 plays it.'},
      {key: 'restart', label: 'Restart', on: false, title: keyFor('restart')+': the restart kick (after a conversion or penalty goal, a drop-out). Ball live; click whose after.'},
    ] : []),
    ...(c.ball === 'live' ? [{key: 'advantage', label: 'Advantage', on: false, title: keyFor('advantage')+': the referee is playing advantage'}] : []),
    {key: 'clock', label: 'Clock stopped', on: c.clock === 'off', title: keyFor('clock')},
    {key: 'ht', label: half === 2 ? 'Full-time' : 'Half-time', on: halfOver(), title: 'The final whistle of this half: ball dead, clock stopped'},
  ];
  // A half start puts the ball live, so the pair stays until the first
  // click says whose it is.
  if(!halfOver() && !marksIn(half).some(m => m.kind === 'zone' || (m.kind === 'ball' && m.value === 'live'))){
    for(const t of ['us', 'opp'] as const) list.push({key: 'go:kickOff:'+t, label: 'Kick-off', on: false, row: 1, tone: t, title: 'Kick-off'+(t === 'us' ? ' (ours)' : ' (theirs)')+': starts the half'});
  }
  return list;
}

export function pressControl(key: string){
  const [what, arg] = key.split(':');
  if(what === 'clock') return track(toggleMatchClock)();
  if(what === 'dead') return track(markDead)();
  if(what === 'kick') return track(markDeadKick)();
  if(what === 'restart') return track(markRestartKick)();
  if(what === 'advantage') return markAdvantage();
  if(what === 'ht'){
    if(halfOver()) return;
    const half = halfNow();
    trackSay(markPeriod('end'));
    // No half markers from Veo: tagging moves on to the second half.
    if(half === 1 && !halvesKnown(getVideo()?.halfStarts ?? [])) setHalf(2);
    return;
  }
  if(what === 'go') trackSay(markRestart(arg, key.split(':')[2] === 'opp' ? 'opp' : 'us'));
}

/* ---- keys ----
   Pass keys, wherever the focus is: in the Veo tab they're caught before
   Veo's own shortcuts, and a detached window takes the same. Each pass's
   keys are one table (keys.ts): passKey runs it and the keys pane lists
   it, so a key is written once. Tag's letters come from PTAGS and the
   why box's from WHY. Review's are REVIEW_KEYS (review.ts), run by the
   panel. ? shows the pane on every view. */

const VIDEO = 'Video';
const playPause = bind('playPause', {label: 'Play / pause', group: VIDEO, run: () => command('togglePlay')});
const skip = bind(['back5', 'on5'], {label: 'Back / on 5 s', group: VIDEO, run: e => command('skip', dirOf(e)*5)});
const click = (show: string, label: string, group: string): Binding => ({keys: [], show, label, group});

/* ⇧← ⇧→ on every pass: back / on to the pass's own next thing. Track has
   Veo's events (the Veo tab knows their delays); the rest below. */
const jumpKeys = (label: string, run: (dir: 1 | -1) => void, group = VIDEO): Binding =>
  bind(['prevItem', 'nextItem'], {label, group, run: e => run(dirOf(e))});

/** Tag: the events tagged against the video and the dead balls still
    asking why, from 3 s before, playing. Back skips the one just jumped
    to (as Track's), so presses step through them. */
function tagJump(dir: 1 | -1){
  const t = now();
  const ts = [...state.events.filter(e => e.videoTime != null).map(e => e.videoTime!), ...state.marks.filter(needsWhy).map(m => m.t)].sort((a, b) => a - b);
  const to = dir < 0 ? ts.filter(x => x - 3 < t - 1).pop() : ts.find(x => x > t + 3.5);
  if(to === undefined) return;
  seekVideo(Math.max(0, to - 3));
  playVideo();
}

/** Locate, Rucks, Players: the previous / next one still to do, from the
    open one (or the video's time when none is open). */
function queueJump(list: TagEvent[], todo: (e: TagEvent) => boolean, select: (id: string) => void, dir: 1 | -1){
  let at = list.findIndex(e => e.id === state.measureId);
  if(at < 0){ const t = now(); at = list.findIndex(e => e.videoTime! > t); if(at < 0) at = list.length; if(dir > 0) at--; }
  const e = (dir > 0 ? list.slice(at + 1) : list.slice(0, Math.max(0, at)).reverse()).find(todo);
  if(e){ select(e.id); changed(); }
}

/** Each pass's previous / next thing: ⇧← ⇧→, and the video control's ‹ ›. */
export const JUMPS: Partial<Record<View, [string, (dir: 1 | -1) => void]>> = {
  track: ['Veo\'s previous / next event', dir => command('nextVeoEvent', dir)],
  tag: ['Previous / next tagged event or dead ball to explain', tagJump],
  review: ['Previous / next event', reviewStep],
  measure: ['Previous / next still to place', dir => queueJump(locateList(), e => !!pendingStep(e), selectMeasure, dir)],
  rucks: ['Previous / next tackle still to time', dir => queueJump(ruckList(), e => !ruckDone(e), selectRuck, dir)],
  players: ['Previous / next still to name', dir => queueJump(playerList(), e => !e.players?.length, selectPlayerEvent, dir)],
};
const jumpRow = (view: View) => jumpKeys(JUMPS[view]![0], JUMPS[view]![1]);
export function jumpItem(view: View, dir: 1 | -1){ JUMPS[view]?.[1](dir); }

/** ? on any view: the keys pane, in this window. */
export function toggleKeys(){ state.keysOpen = !state.keysOpen; changed(); }
export const PANE_KEY = bind('keysPane', {label: 'Show / hide these keys', group: 'This list', run: toggleKeys});
/* The video's layers, on every view. */
export function toggleOverlay(){ state.overlay = !state.overlay; changed(); }
export function toggleTagNames(){ state.tagNames = !state.tagNames; changed(); }
/** Hides one type's names over the video, or shows them again. */
export function toggleHideType(t: EventType){
  state.hideTypes = state.hideTypes.includes(t) ? state.hideTypes.filter(x => x !== t) : [...state.hideTypes, t];
  changed();
}
const LAYER_KEYS: Binding[] = [
  bind('overlay', {label: 'Position & possession: the ball\'s zone, from Track', group: VIDEO, run: toggleOverlay}),
  bind('lines', {label: 'Show lines: the pitch lines (paused)', group: VIDEO, when: () => !!getVideo()?.cam, run: () => command('toggleLines')}),
];

const whyUp = () => !state.sp && !!whyNow();
const asking = () => !!state.sp || !!whyNow() || !!suggestionNow();
const NUDGE_KEYS = 'Adjusting a time (⇆)';
const nudging = () => !!state.nudge;

const PASS_KEYS: Partial<Record<View, Binding[]>> = {
  track: [
    // The slider's keys come first: the arrows move it, not the video.
    bind(['back5', 'on5', 'prevItem', 'nextItem'], {show: '← → (⇧)', label: 'Earlier / later by 0.1 s (⇧ 1 s)', group: NUDGE_KEYS, when: nudging, onSlider: true, repeat: true,
      run: e => stepNudge(dirOf(e)*(e.shift ? 1 : 0.1))}),
    bind('accept', {label: 'Save', group: NUDGE_KEYS, when: nudging, onSlider: true, run: () => closeNudge(true)}),
    bind('reject', {label: 'Cancel', group: NUDGE_KEYS, when: nudging, onSlider: true, run: () => closeNudge(false)}),
    // ⇧← ⇧→ jump between Veo's events (D, then ⇧→, and there's the scrum).
    playPause,
    jumpRow('track'),
    skip,
    bind('dead', {label: 'Ball dead (on a dead ball: restart where it was)', group: 'Track', run: track(markDead)}),
    bind('clock', {label: 'Clock stopped / running (whistle)', group: 'Track', run: track(toggleMatchClock)}),
    bind('kick', {label: 'A kick while the ball is dead', group: 'Track', run: track(markDeadKick)}),
    bind('restart', {label: 'Restart kick: ball live, nobody\'s', group: 'Track', run: track(markRestartKick)}),
    bind('advantage', {label: 'Advantage (whoever it\'s to)', group: 'Track', run: markAdvantage}),
    click('Click', 'The ball: position, our ball', 'Track'),
    click('⇧ Click', 'Their ball', 'Track'),
    click('Ctrl Click', 'Nobody\'s ball', 'Track'),
    bind('accept', {label: 'Accept', group: 'Veo\'s marker just reached', when: () => !!veoNow(), run: () => decideVeoNow(true)}),
    bind('reject', {label: 'Reject', group: 'Veo\'s marker just reached', when: () => !!veoNow(), run: () => decideVeoNow(false)}),
  ],
  tag: [
    // The why box's keys come before the tags they share.
    ...WHY.map(([r, name, key]) => bind(key, {label: name, group: 'Ball dead: why?', when: whyUp, run: () => answerWhy(r)})),
    {keys: DIGITS.slice(1, WHY.length + 1), show: '1–'+WHY.length, label: 'The same, in order', group: 'Ball dead: why?', when: whyUp, run: e => answerWhy(WHY[Number(e.key) - 1][0])},
    bind('accept', {label: 'Accept (a dead ball: the guess, lit)', group: 'Questions', when: asking, run: () => answerTag(true)}),
    bind('reject', {label: 'Reject (a set piece: leave it for Review; a dead ball: later)', group: 'Questions', when: asking, run: () => answerTag(false)}),
    ...[...PTAGS, ...PTAGS_MINOR].map(([action, label, , key]) =>
      bind(key, {label: label.replace(/^⚑ /, ''), group: 'Tag', when: possTracked, run: () => ptag(action)})),
    playPause, skip, jumpRow('tag'),
  ],
  // Review's own keys are REVIEW_KEYS, run after these.
  review: [playPause, skip],
  measure: [
    playPause, skip, jumpRow('measure'),
    click('Click', 'On the video: the spot asked for', 'Locate'),
    bind('reject', {label: 'Skip this one', group: 'Locate', run: () => say('meas', skipMeasure())}),
  ],
  rucks: [
    playPause, skip, jumpRow('rucks'),
    bind('ballOut', {show: keyFor('ballOut')+'  ⇧'+keyFor('ballOut'), label: 'Ball out (⇧: the ruck formed, if later than the tackle)', group: 'Rucks', run: e => say('ruck', timeRuck(e.shift))}),
    bind('noRuck', {label: 'No ruck', group: 'Rucks', run: () => say('ruck', noRuck())}),
  ],
  players: [
    playPause, skip, jumpRow('players'),
    {keys: DIGITS, show: '0–9', label: 'Shirt number', group: 'Players', run: e => { state.playerQuery = (state.playerQuery + e.key).slice(-2); changed(); }},
    bind('deleteDigit', {label: 'Delete a digit', group: 'Players', run: () => { state.playerQuery = state.playerQuery.slice(0, -1); changed(); }}),
    bind('accept', {label: 'Add the player (none typed: next event)', group: 'Players', run: () => {
      const q = state.playerQuery;
      state.playerQuery = '';
      say('players', q ? addPlayer(Number(q)) : nextPlayerEvent());
    }}),
    bind('reject', {label: 'Next event', group: 'Players', run: () => { state.playerQuery = ''; say('players', nextPlayerEvent()); }}),
  ],
};

/** Every key on this view, as the pane lists them. */
export const viewKeys = (view: View): Binding[] => [...PASS_KEYS[view] ?? [], ...(view === 'review' ? REVIEW_KEYS : []), ...LAYER_KEYS, PANE_KEY];

/** Returns true when taken. */
export const passKey = (e: KeyIn): boolean => runKey([...PASS_KEYS[state.view] ?? [], ...LAYER_KEYS, PANE_KEY], e);
