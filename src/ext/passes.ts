/* The extension's passes: what each button and key does, the questions
   asked over the video, and what the video's overlay shows. Everything
   here works on `state` (the session tier: the pass on show, the question
   open…), so it runs the same in the Veo tab and in a window detached
   from it; anything that needs the video itself goes through the clock's
   time source or a command to the Veo tab (session/link.ts). */

import { periodCount, periodNums, periodWords } from '../periods';
import { state, type ListId, type MsgKey, type PlayFilter, type View } from '../state';
import { changed } from '../store';
import { say } from '../flash';
import type { EventType, PeriodNum, Stoppage, TagEvent, TrackMark, ZoneKey } from '../types';
import { fmtClock, pauseVideo, playVideo, seekVideo, timeLabelAt, videoHalf, videoPlaying, videoSeconds } from '../clock';
import { EVENT_TYPES, STOPPAGE_KEYS, asks, def, locateOf, locateSteps, isTimed, playOnFor, eventLabel, isEventType, eventSide, isSuggested, openQuestions, shortName, type PTagDef, isRejected, isOpenPlay, isScore, suggestedLabel } from '../catalogue';
import { sport, sportLogic } from '../sports';
import { cameraCentredAfter, rejectSuggestion, suggestionReason } from '../engines';
import { removeEvent, setHalf, tagPlay } from '../tagging';
import { capture, namesPlayersOn, playerTypes, setWorkflow } from '../workflow';
import { REVIEW_KEYS, chooseOn, detailsSpec, reviewAccept, reviewClipOf, reviewItems, reviewOpenEvent, reviewStep } from '../review';
import { acceptSuggestion } from '../engines';
import { word } from '../words';
import { DIGITS, KEY, bind, dirOf, findBinding, keyFor, pressOf, runKey, type Binding, type KeyAction, type KeyIn } from '../keys';
import { pushDismissed, pushVeoTimes } from '../sync/sync';
import { undoGroup } from '../undo';
import {
  STOPPAGES, advantageInPlay, kickAfter, contextAt, halfOver, isOwnMark, markDead, markDeadKick, markLabel, markPeriod, markRestartKick,
  awaitingPlace, isExternal, liveSpans, markStoppage, markZone, markZoneKey, marksIn, moveEvent, moveMark, offenceTime, restartOf, setMarkPoss, setStoppageReason, stoppageOf, toggleMatchClock, whistleEvent, whistleOf, ZONES, attacksLeft, zoneAt, zoneDef, zoneName,
} from '../track';
import { currentStep, isClickStep, measureClick, noneAfter, pendingStep, replace, timedClip, timedList, selectTimed, timeAfter } from '../measure';
import { addPlayer, nextPlayerEvent, playerClip, playerName, playerTag, selectPlayerEvent } from '../players';
import { command, isHost, onCommand } from '../session/link';
import { getVideo, periodsKnown, videoNow } from '../session/video';
import type { Workflow } from '../types';
import { setPlayDefaults } from '../play-filter';
import type { Segment } from './playlist';
import { moveClip, playClip, shifted } from '../clip';
import { detailFields, fieldRows, stageFields, stageNeeds, stageTodo, type FieldOption, type FieldSpec, type Stage } from '../fields';
import { listItems, listOf, plainClip, reveal, rowKey, setListDefaults, shown, SPORT_ENGINES, sourceById, type ListSpec } from '../listFilter';
import type { ClickFn, ControlsFn } from './video-place';
import { use } from '../usage';

/** The period the video is in, else the one being tagged. */
export const halfNow = (): PeriodNum => videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
const now = () => videoSeconds();

/* Passes marked `wholeMatch` (Details, Stats) open on the whole match;
   Stats' H1 / H2 / Match only filter what is shown. Coming back to a
   tagging pass returns to the half you left, unless the video says which
   half. Setup (`keepHalf`) leaves it alone. */
let lastHalf: PeriodNum = 1;
/** How many times this window has set the pass: the host's opening pass
    stands aside once one is picked, even the one already on show. */
let viewsSet = 0;
export const viewSets = () => viewsSet;
export function setView(next: View){
  viewsSet++;
  if(state.view === 'tag' && state.currentHalf !== 'all') lastHalf = state.currentHalf;
  // A discrete pass plays an item at a time, each opened: playback
  // carried in from another pass stops on arriving.
  if(PASS_DEFS[next].kind === 'discrete' && next !== state.view && videoPlaying()) pauseVideo();
  state.view = next;
  state.addOpen = false;
  if(PASS_DEFS[next].wholeMatch) setHalf('all', true);
  else if(!PASS_DEFS[next].keepHalf) setHalf(videoHalf() ?? lastHalf, true);
  changed();
}

/** Where a recording opens, once what it reads has loaded: Setup while
    Setup isn't done; else Confirm, on its first marker still to confirm
    (the halves first, as Next to do), while anything is left to confirm;
    else Tag. The first marker's clip is cued, not played. */
export function openingPass(setupDone: boolean){
  if(!setupDone) return setView('setup');
  const d = discreteOf('confirm');
  if(d && passesShown().includes('confirm')){
    const first = firstOnes(d, d.items().filter(d.todo))[0];
    if(first || halvesMissing()){
      setView('confirm');
      if(first){
        openItem('confirm', first, false);
        const c = itemClip('confirm', first);
        if(c) seekVideo(shifted(first.id, c).start);
      }
      return;
    }
  }
  setView('tag');
}

/** The passes on show in the match's workflow, in order: Setup and
    Report (no video work) always. */
export const passesShown = (): View[] => PASS_ORDER.filter(v => PASS_DEFS[v].kind === 'special' || capture().passes.includes(v));

/** Leave a pass the workflow no longer shows (for Tag, which every one has). */
export function keepShownPass(){
  if(!passesShown().includes(state.view)) setView(passesShown().includes('tag') ? 'tag' : 'setup');
}
/** Choose the match's workflow: its passes come and go. Custom opens its settings. */
export function chooseWorkflow(w: Workflow){
  setWorkflow(w);
  if(w === 'custom') state.workflowOpen = true;
  keepShownPass();
  changed();
}

/** No Veo half markers: the H1 / H2 buttons beside the time. */
export function pickHalf(h: PeriodNum){ setHalf(h); }

/* ---- Track's messages ---- */

const trackSay = (m: TrackMark | null) => say('track', m ? markLabel(m) : 'The ball is already dead. Click the ball on the video to restart.');
export const track = (fn: () => TrackMark | null) => () => trackSay(fn());

/* ---- Veo's half markers in Confirm (pass 1): accepted or dismissed ----
   Veo's half starts and ends are marks, not events: in force at once,
   accepted or dismissed in Confirm. Its other markers aren't asked about:
   each is the evidence for an event (infer.ts veoEvents), and Confirm asks
   about the event, as of one tagged by hand. */
export const veoChoice = (m: TrackMark) => /^veo-half-/.test(m.id);
/* Rejected is decided too: until Veo's markers are next read (every 2 s)
   a half marker just rejected is still in state.external. */
export const veoPending = (m: TrackMark) => veoChoice(m) && !state.accepted.includes(m.id) && !state.dismissed.includes(m.id);
export function veoConfirm(ms: TrackMark[], ok: boolean){
  for(const id of ms.filter(veoChoice).map(m => m.id)){
    state.accepted = state.accepted.filter(x => x !== id);
    state.dismissed = state.dismissed.filter(x => x !== id);
    (ok ? state.accepted : state.dismissed).push(id);
  }
  pushDismissed();
  changed();
}
export const veoName = (m: TrackMark) => m.kind === 'period' ? 'Half '+m.value : markLabel(m);

/** Confirm's items still to do (its list through its filter). */
const confirmTodo = (): Item[] => { const d = discreteOf('confirm'); return d ? d.items().filter(d.todo) : []; };
/* ---- the periods (Confirm's head) ----
   Which period a moment is in decides which way we attack, so whose every
   try, conversion and set piece is. Veo doesn't always mark them:
   Confirm asks for any whistle missing, before the rest, and marks it
   where the video is (Trace's period marks, as its half button). */
export type HalfWhistle = {half: PeriodNum; value: 'start' | 'end'; name: string};
/** Every period's start and end, named for how many there are (H1 start, Half-time, …). */
const whistles = (): HalfWhistle[] => periodNums().flatMap(n => {
  const w = periodWords(n);
  return [{half: n, value: 'start' as const, name: w.start}, {half: n, value: 'end' as const, name: w.end}];
});
/** Each whistle, with its mark (Veo's, to confirm, or Trace's) if there is one, and roughly where to look if not. */
export function halfWhistles(){
  const breaks = breaksNear(), count = periodCount();
  const ws = whistles().map(w => ({...w, mark: marksIn(w.half).find(m => m.kind === 'period' && m.value === w.value), near: whistleNear(w, breaks, count)}));
  // Not before the whistle before it: the video must be past it to mark this one.
  return ws.map((w, i) => ({...w, after: ws.slice(0, i).map(x => x.mark?.t).filter((t): t is number => t != null).pop()}));
}
export const halvesMissing = () => halfWhistles().some(w => !w.mark);
export function markWhistle(w: HalfWhistle){
  const m = markPeriod(w.value, w.half);
  if(m) say('confirm', markLabel(m));
}
/* Where to look: round Veo's other markers. The breaks between periods
   are the longest gaps between them (over 5 min each), one fewer than the
   periods, in time order; the match round them. A kick-off comes a while
   before the first set piece, so 2 min before. */
const BREAK = 300;
type Breaks = {ts: number[]; gaps: number[]};
function breaksNear(): Breaks {
  const ts = state.external.filter(m => m.kind !== 'period').map(m => m.t).sort((a, b) => a - b);
  // Each gap by the index of the marker after it, the longest first.
  const gaps = ts.slice(1).map((t, i) => ({at: i + 1, len: t - ts[i]})).filter(g => g.len > BREAK)
    .sort((a, b) => b.len - a.len).slice(0, Math.max(0, periodCount() - 1)).map(g => g.at).sort((a, b) => a - b);
  return {ts, gaps};
}
function whistleNear(w: HalfWhistle, {ts, gaps}: Breaks, count: number): number | undefined {
  if(ts.length < 2) return undefined;
  if(w.half === 1 && w.value === 'start') return Math.max(0, ts[0] - 120);
  if(w.half === count && w.value === 'end') return ts[ts.length - 1] + 30;
  // Every break found, so the n-th is the one after period n.
  if(gaps.length !== count - 1) return undefined;
  return w.value === 'end' ? ts[gaps[w.half - 1] - 1] + 30 : Math.max(0, ts[gaps[w.half - 2]] - 120);
}

export { suggestedLabel };

/* ---- Confirm (pass 1): one at a time ----
   Every set piece and score (the types the catalogue asks `ask.confirm`
   of), however it was made: suggested from Veo's marker or tagged by
   hand, one event either way. The open one (`state.confirmId`) is the box
   above Confirm's list, on the shared event box: its put-in and winner
   (and where it was, a click on the video), a try's scorer, a
   conversion's kicker and whether it went over. Accept takes it as
   chosen; Reject drops a suggestion (it isn't made again). Veo's half
   starts and ends are its own kind of row: Accept, Reject, Set to video
   time. Nothing is asked over the video: only the click for where. */

/** Confirm's own kind of row: Veo's half start or end. */
const confirmOwn = (x: Item) => isMark(x) && veoChoice(x);
/** Still to confirm: a Veo half marker not yet accepted (an event goes by its stage). */
const confirmMarkTodo = (m: TrackMark) => veoPending(m);
/** The row open in Confirm's box (any the tab's filter shows). */
const confirmOpenId = () => state.confirmId && sourceById(state.confirmId) ? state.confirmId : null;
/** The open half marker, for its keys (none when an event is open). */
export const confirmOpen = (): TrackMark | null => { const id = confirmOpenId(), x = id ? sourceById(id) : undefined; return x && confirmOwn(x) ? x as TrackMark : null; };

/* A clip: from 3 s before to 5 s after (plus its type's playOn), as its
   Queue window, for a half marker or an event Confirm asks about. Any
   other row the filter shows: its plain clip. */
function confirmClip(x: Item): Segment | null {
  const asked = isMark(x) ? confirmOwn(x) : asks(x.type, 'confirm').length > 0;
  const t = itemAt(x);
  if(!asked || t == null) return plainClip(x);
  return {start: Math.max(0, t - 3), end: t + 5 + (isMark(x) ? 0 : playOnFor(x.type))};
}

/** Open a row in the box; from a step or ▶, its clip plays (and, as
    Confirm's definition says, stops at its end for the answer). */
export function openMarker(m: Item | null | undefined, play = true){
  if(!m) return;
  state.confirmId = m.id;
  state.placeId = null;
  const c = play && confirmClip(m);
  if(c) playClip(m.id, c);
  changed();
}

/* Veo's half markers can sit a little off the moment (a half start found
   after the kick-off): Set to video time moves one to where the paused
   video is, for everyone on the match (state.veoTimes, by the marker's
   id). The halves, time labels, Game playback and Trace all follow, as the
   Veo tab reads its markers through it. (An event moves itself: ⟲ Set to
   video time on its clip row.) */
export function setVeoTime(m: TrackMark, t: number | null){
  const own = m.veoT ?? m.t;
  const to = t === null ? own : Math.max(0, Math.round(t * 10) / 10);
  const next = {...state.veoTimes};
  if(Math.abs(to - own) < 0.05) delete next[m.id]; else next[m.id] = to;
  state.veoTimes = next;
  pushVeoTimes();
  say('confirm', t === null ? 'Back to Veo\'s time: '+veoName(m).toLowerCase() : 'Moved: '+veoName(m).toLowerCase()+' '+veoShift(own, to));
  changed();
}
/** How far a marker was moved, as "−0:42" / "+0:05". */
export const veoShift = (from: number, to: number) => (to < from ? '−' : '+')+fmtClock(Math.abs(Math.round(to - from)));

/** Accept or reject a half marker (the box, Enter / Esc), then the next still to confirm. */
export function confirmDecide(m: TrackMark | null, ok: boolean){
  if(!m) return;
  const next = nextTodo('confirm', m);
  veoConfirm([m], ok);
  say('confirm', (ok ? 'Accepted: ' : 'Rejected: ')+'Veo '+veoName(m).toLowerCase());
  if(next) openMarker(next); else passFinished('confirm');
}
/** Accept all: Veo's half markers and every suggestion Confirm asks about, as suggested. */
export function confirmAcceptAll(): number {
  const todo = confirmTodo();
  veoConfirm(todo.filter(x => isMark(x)) as TrackMark[], true);
  const sug = todo.filter((x): x is TagEvent => !isMark(x) && !!x.auto);
  sug.forEach(acceptSuggestion);
  changed();
  return todo.filter(x => isMark(x)).length + sug.length;
}
export const confirmPending = () => confirmTodo().filter(x => isMark(x) || !!(x as TagEvent).auto).length;

/* Where it was: a click on the video, paused for it, once Veo's camera
   data is there to place with. Later (or Esc) leaves it for Details. */
function startPlacing(e: TagEvent): boolean {
  if(!getVideo()?.cam || pendingStep(e) !== 'pos') return false;
  state.placeId = e.id;
  pauseVideo();
  return true;
}
/** Placing can be done here: Veo's camera data has loaded. */
export const canPlace = () => !!getVideo()?.cam;
/** A discrete pass's Locate waiting for its click (Details takes its own,
    for the open event). */
export const placing = () => PASS_DEFS[state.view].kind === 'discrete' && state.view !== 'review' && !!state.placeId && !!currentStep();
/** Locate in a box: where the event was (any event's Where row). */
export function placeEvent(e: TagEvent){ if(startPlacing(e)) changed(); }

/** A click on the video while placing; returns what to say. */
export function placeClick(p: {x: number; y: number}): string | null {
  if(!placing()) return null;
  const e = currentStep()!.e;
  use('mouse', 'videoPlace');
  measureClick(p);
  if(currentStep()) return null;
  donePlacing();
  return 'Placed: '+def(e.type).name.toLowerCase();
}

export function skipPlace(){ donePlacing(); }

/* Accepted while its place was still wanted, the box waits for that click
   (decideEvent), then moves on to the next still to do; placed before
   Accept (Locate), it stays open, paused, for the rest. */
let afterPlace: Item | null = null, placeAccepted = false;
function donePlacing(){
  state.placeId = null;
  const next = afterPlace, accepted = placeAccepted;
  afterPlace = null;
  placeAccepted = false;
  if(next) return openItem(state.view, next);
  // Accepted, and that was the last: the pass is finished (passFinished).
  if(accepted) return passFinished(state.view);
  changed();
}

/* ---- the open item's fields: one description, read by its box (the
   shared card, ui/EventFields.tsx) and by the pad (padKeys) ---- */

/** Waiting for this event's click (Locate). */
const placingOn = (e?: TagEvent) => !!e && state.placeId === e.id;

/** What Check asks of a dead ball's offence (a PK's or FK's side, offence, place: `ask.check`). */
export function offenceSpec(ev: TagEvent): FieldSpec {
  return {type: ev.type, e: ev, fields: stageFields(ev, 'check'), choose: k => chooseOn(ev, k), need: r => stageNeeds(ev, 'check').includes(r.field),
    where: placedOn(ev, 'check') ? {locate: () => placeEvent(ev), placing: placingOn(ev), later: skipPlace, noCamera: !canPlace()} : undefined};
}

/** Any event that isn't a discrete pass's own kind: what the pass's stage
    asks of it (else everything about it), the needed ones marked. */
export function eventSpec(view: View, e: TagEvent): FieldSpec {
  const stage = PASS_DEFS[view].discrete!.stage;
  const asked = stageFields(e, stage), needs = stageNeeds(e, stage);
  return {type: e.type, e, fields: asked.length ? asked : detailFields(e), choose: k => chooseOn(e, k),
    sugTitle: e.auto ? suggestionReason(e) : undefined, need: r => needs.includes(r.field),
    where: {locate: () => placeEvent(e), placing: placingOn(e), later: skipPlace, noCamera: !canPlace(), need: needs.includes('pos') || placingOn(e)}};
}

/* ---- Check (pass 3): what Trace gave, one at a time ----
   After Trace: each dead ball (why it went dead: Tag's question, here
   first) and each event of the types it checks (a turnover, a 22m entry,
   a handling error), the rugby engine's suggestions among them (its
   filter's engines: src/engines/rugby.ts), in time order. The box asks
   what the catalogue's `ask.check` says of an event; nothing is asked
   over the video. */
export const isMark = (x: TagEvent | TrackMark): x is TrackMark => 'kind' in x;
const checkAt = (x: TagEvent | TrackMark) => isMark(x) ? x.t : x.videoTime ?? 0;
/** One of Check's own items: a dead ball of Trace's, or an event against the video (which ones: its filter). */
export const isCheckItem = (x: TagEvent | TrackMark) => isMark(x)
  ? isOwnMark(x) && x.kind === 'ball' && x.value === 'dead' && !state.dismissed.includes(x.id)
  : x.videoTime != null;
/** A dead ball's offence (a penalty, free kick, handling error): tagged
    for it, on any pass, or by its why. */
export const checkEvent = (m: TrackMark) => whistleEvent(m);
/** Something Check asks of it isn't answered (fields.ts: a place only once it can be). */
const checkMissing = (e: TagEvent | undefined) => !!e && stageNeeds(e, 'check').length > 0;
/** A dead ball still to do: asking why, or what Check asks of its offence
    (a PK's or FK's side, offence, place: `ask.check`). */
const checkMarkTodo = (m: TrackMark) => isCheckItem(m) && (needsWhy(m) || checkMissing(checkEvent(m)));
/** Asked where it was on this stage (`pos` in its fields), so its Where row has Locate. */
export const placedOn = (e: TagEvent, stage: Stage) => asks(e.type, stage === 'check' ? 'check' : 'confirm').includes('pos') && !!locateOf(e.type)?.steps.includes('pos');
/** The dead ball open in Check's box (its other rows are events, on the shared box). */
export const checkOpen = () => { const x = state.checkId ? sourceById(state.checkId) : undefined; return x && isMark(x) && isCheckItem(x) ? x : null; };
/* Its clip: a dead ball from 6 s before (what led to the whistle), an
   event from 3 s; on 3 s after, or for a PK or FK on to 3 s after its
   restart (how it was taken, which Check asks), if that's within a minute.
   Any other row the filter shows: its plain clip. */
const RESTART_WITHIN = 60;
function checkEnd(x: TagEvent | TrackMark){
  const t = checkAt(x), e = isMark(x) ? checkEvent(x) : undefined;
  const r = e && stageFields(e, 'check').includes('option') ? restartOf(x as TrackMark) : null;
  return r && r.t > t && r.t - t <= RESTART_WITHIN ? r.t + 3 : t + 3;
}
const checkClip = (x: TagEvent | TrackMark): Segment | null => { if(!isCheckItem(x)) return plainClip(x); const t = checkAt(x); return {start: Math.max(0, t - (isMark(x) ? 6 : 3)), end: checkEnd(x)}; };

export function openCheck(x: TagEvent | TrackMark, play = true){
  state.checkId = x.id;
  const c = play && checkClip(x);
  if(c) playClip(x.id, c);
  changed();
}
const checkNext = (x: TagEvent | TrackMark) => { const next = nextTodo('check', x); if(next) openCheck(next); else passFinished('check'); };


/* A dead ball: why, as Tag's box (Track's stoppage button after the fact:
   a penalty, free kick or handling error is tagged at the whistle, unless
   one was tagged for it already; Other stops it asking). */
export const checkGuess = (m: TrackMark) => whyGuess(m);
export const checkGuessWhy = (m: TrackMark) => whyReason(m);
export function checkWhy(m: TrackMark, r: Stoppage | 'other'){
  if(r === 'other'){ if(!state.dismissed.includes(m.id)){ state.dismissed.push(m.id); pushDismissed(); } }
  else setStoppageReason(m.id, r);
  // A PK or FK stays open for what's asked of it (who, offence, how
  // taken, where). Its clip now runs on to the restart, so play on to it.
  if(!checkMissing(checkEvent(m))){ checkNext(m); return; }
  const c = checkClip(m), v = videoSeconds();
  if(c && v != null && v < shifted(m.id, c).end - 1){ state.clip = m.id; playVideo(); }
  changed();
}

/** Accept on a dead ball (Enter, or its box's Accept): the guess, lit,
    while why is still asked; once answered, its offence's suggestion. Then
    on to the next still to do, as Accept does everywhere; anything its
    offence still wants keeps it to do, for the queue to come back to. */
export function checkAccept(m: TrackMark){
  const g = needsWhy(m) ? checkGuess(m) : undefined;
  if(g) setStoppageReason(m.id, g);
  const e = checkEvent(m);
  if(e?.auto) acceptSuggestion(e);
  checkNext(m);
}

/** Accept and move to next, or Reject, on any discrete pass's event box:
    a suggestion taken (as chosen in the box), or rejected (made by the
    app, so it goes, and isn't made again; on an event you tagged, just the
    suggestion goes). Rejecting what isn't a suggestion deletes it. Then on
    to the next still to do. */
export function decideEvent(view: View, e: TagEvent, ok: boolean){
  const next = nextTodo(view, e);
  if(ok) reviewAccept(e.id);
  else if(!e.auto || isSuggested(e)) removeEvent(e.id);
  else { rejectSuggestion(e); changed(); }
  // Accepted with where it was still asked here: the click first, then on.
  const stage = discreteOf(view)?.stage;
  if(ok && stage && stageNeeds(e, stage).includes('pos') && startPlacing(e)){ afterPlace = next ?? null; placeAccepted = true; changed(); return; }
  if(next) openItem(view, next); else passFinished(view);
}

/** Why a Veo marker is asked about, in the words of a suggestion's reason. */
export const VEO_WHY = 'Veo\'s marker';

/* Ball dead with no reason from Track (D, or an older build) and no
   offence tagged for it (whistleEvent): Check asks why. The answer is
   Track's stoppage after the fact (setStoppageReason: a penalty, free kick
   or handling error is tagged at the whistle, as Tag would); Other stops
   it asking. The choices are the catalogue's DEAD_REASONS: those how play
   restarted allows first (deadReasons, the likeliest lit, Enter takes
   it), then the rest. 1–9 pick in that order; a reason with a key (Tag's
   letter for the same thing) takes it too. */
export type WhyChoice = {r: Stoppage; name: string; key?: KeyAction; likely: boolean};
export function whyChoices(m: TrackMark): WhyChoice[] {
  const likely = sportLogic().deadReasons(m).map(x => x.value);
  const all = STOPPAGE_KEYS.map(r => ({r, name: STOPPAGES[r].chip ?? STOPPAGES[r].name, key: STOPPAGES[r].key, likely: likely.includes(r)}));
  return [...likely.map(r => all.find(c => c.r === r)!), ...all.filter(c => !c.likely)];
}
const KEYED = STOPPAGE_KEYS.filter(r => STOPPAGES[r].key);
/** The why choices as buttons (the pad's): the answer lit, else the guess dashed. */
function whyButtons(m: TrackMark): AddBtn[] {
  const given = needsWhy(m) ? undefined : stoppageOf(m), g = given ? undefined : whyGuess(m);
  // The likely ones first, the rest dimmed after a gap (the box shows it; the pad keeps the order).
  return whyChoices(m).map((c, i, all) => ({id: 'why-'+c.r, label: c.name, hint: c.key ? keyFor(c.key) : undefined, on: given === c.r, sug: c.r === g,
    dim: !c.likely && all[0].likely, gap: i > 0 && !c.likely && all[i - 1].likely,
    title: [i < 9 ? String(i + 1) : '', STOPPAGES[c.r].name].filter(Boolean).join(' · '), run: () => checkWhy(m, c.r)}));
}
export function needsWhy(m: TrackMark){
  return isOwnMark(m) && m.kind === 'ball' && m.value === 'dead' && (!m.reason || m.reason === 'other')
    && !state.dismissed.includes(m.id) && !whistleEvent(m);
}
/** The likeliest reason. */
const stoppageGuess = (m: TrackMark) => sportLogic().deadReasons(m)[0];
const whyGuess = (m: TrackMark) => stoppageGuess(m)?.value;
const whyReason = (m: TrackMark) => stoppageGuess(m)?.why;

/* On each time update, in the Veo tab: Trace's scan for the restart. */
export function watchScan(){
  // A scan ends, back to the speed from before, as soon as the score is no
  // longer the last thing: it ran past an event or mark (anything but the
  // conversion, the dead ball or clock round it), play is on again (the
  // restart marked, a click on the ball), the final whistle; or off its pass.
  if(state.scan && (!scanDef() || afterScore() === null)){
    const rate = state.scan.rate;
    endScan(false);
    say('track', 'Scan stopped: something happened after the score. Back at '+rate+'×.');
  }
}

/** Every discrete pass alike (the play follower, ext/play.ts): while you
    play the video yourself (no clip running, nothing being placed), with
    Follow video on, the item it has just run past opens in the box,
    without its clip. Only what's played past since the last seek. */
let followPrev = -1;
export function followItem(view: View, t: number, playing: boolean){
  const prev = followPrev;
  followPrev = t;
  const d = discreteOf(view);
  if(!d || !playing || prev < 0 || t <= prev || t - prev > 2 || state.clip || state.placeId || !state.listFollow) return;
  const x = d.items().filter(it => { const a = itemAt(it); return a != null && a > prev && a <= t + 0.05; }).pop();
  if(x && x.id !== d.openId()){ d.open(x, false); changed(); }
}

/* ---- Scan for the restart (Trace) ----
   After a score the restart kick is a minute or two off, so with the ball
   dead ⏩ Restart (the video control, the pad) plays on fast to find it:
   from the score, or Veo's conversion when there's one (still to come
   after a try), on to where the follow-cam is back looking at halfway
   (with no camera data, a few seconds after), fast. Restart then means "seen
   it": back a few seconds at the speed from before, to press Restart on
   the kick itself and click who has the ball, and where. ⏩ again stops
   the scan where it is. The numbers are the pass's `scanRestart`. */
/** How a pass scans for the restart, from its `scanRestart` (PASS_DEFS). */
const scanDef = () => PASS_DEFS[state.view].scanRestart;

/* Only after a score and before whatever comes next: a score (`isScore`:
   a try, a goal kick or drop goal made; tagged or taken from Veo) is the
   last thing at the video's time. What goes on round a score without
   restarting play (the ball dead, the clock, Trace's dead-ball Kick, a
   kick at goal that hasn't scored) doesn't count as next. Returns that
   score's time. */
function afterScore(): number | null {
  const half = halfNow(), t = now() + 0.05;
  if(contextAt(now(), half).ball !== 'dead') return null;
  const items = [
    // Trace's marks (and a set piece's restart); a score's own dead ball is the event's.
    ...marksIn(half).filter(m => m.t <= t && !(m.kind === 'kick' || m.kind === 'clock' || (m.kind === 'ball' && m.value === 'dead')))
      .map(m => ({t: m.t, score: false})),
    ...state.events.filter(e => e.half === half && e.videoTime != null && e.videoTime <= t && !isRejected(e))
      // A kick with the ball dead that hasn't scored (a conversion missed or
      // still to answer, a penalty shot missed) is round the score, as Trace's Kick is.
      .filter(e => !def(e.type).deadKick || isScore(e))
      .map(e => ({t: e.videoTime!, score: isScore(e)})),
  ].sort((a, b) => a.t - b.t);
  const last = items[items.length - 1];
  return last?.score ? last.t : null;
}
export const canScan = () => !!state.scan || afterScore() !== null;

export function scanRestart(){
  // Only the Veo tab has the camera data that says where to start, so a
  // detached window hands the scan to it (state.scan comes back with the session).
  if(!isHost()){ command('scanRestart'); return; }
  if(state.scan){ endScan(false); say('track', 'Scan stopped'); return; }
  const sc = scanDef();
  if(!sc) return;
  const half = halfNow(), t = now();
  const score = afterScore();
  if(score === null){ say('track', 'Scan for the restart is for after a score, before anything else happens.'); return; }
  // The conversion of this score, if it's there (this score itself, or still to come: Veo's suggested one too).
  const conv = state.events.find(e => def(e.type).deadKick && !isRejected(e) && e.half === half && e.videoTime != null && e.videoTime >= score && e.videoTime - score < 240)?.videoTime;
  // From where the camera, having followed the kick at goal, is back looking
  // at halfway for the restart; without camera data, a fixed time after.
  const centred = cameraCentredAfter(conv ?? score);
  const from = centred ?? (conv ?? score) + sc.from;
  state.scan = {rate: getVideo()?.rate ?? 1};
  if(from > t) seekVideo(from);
  command('rate', sc.rate);
  playVideo();
  say('track', 'Scanning for the restart at '+sc.rate+'×'
    +(centred != null ? word('scan.fromCentre') : conv ? word('scan.fromConversion') : '')+': press Restart when you see it.');
  changed();
}
onCommand('scanRestart', () => scanRestart());

/** Back to the speed from before the scan; `back`: Restart seen, so a few
    seconds back to see the kick. */
export function endScan(back: boolean){
  const s = state.scan;
  if(!s) return;
  state.scan = null;
  command('rate', s.rate);
  const sc = scanDef();
  if(back && sc){ seekVideo(Math.max(0, now() - sc.back)); say('track', 'Back '+sc.back+' s at '+s.rate+'×: press Restart on the kick, then click who has the ball.'); }
  changed();
}

/* What's being asked holds playback: only when the play filter would skip
   on past it (the playlist's hold) is playback stopped, with "Pause for
   questions" ticked; once it's answered and no other is waiting, the jump
   is made and play goes on. Only Confirm asks (in its box). */

/** Confirm's: one being placed, else what's to confirm that was just reached. */

/* ---- Tag (pass 3): one tap per event, the side from possession ---- */

/* The buttons are the catalogue's `ptag` (catalogue.ts): each type says
   its label, key, row, and how possession gives its side. */
export interface PTag extends PTagDef { id: string; type: EventType; row: 'main' | 'minor' }
const ALL_PTAGS: PTag[] = EVENT_TYPES
  // Its id: the type, then what it gives (two buttons of one type: a goal kick's Conversion and Penalty goal).
  .flatMap(t => (def(t).ptag ?? []).map(b => ({...b, type: t, id: [t, b.outcome, ...Object.values(b.attrs ?? {})].filter(Boolean).join(':'), row: isOpenPlay(t) ? 'main' as const : 'minor' as const})))
  .sort((a, b) => a.at - b.at);
// A misspelt `theirs` would quietly tag ours: say so while developing.
if(import.meta.env?.DEV) for(const b of ALL_PTAGS) if(b.theirs && !isEventType(b.theirs)) console.error('Live Tag: '+b.id+' theirs '+b.theirs+' is no type');
/* Tag is for open play: what makes the ball dead, restarts it or turns it
   over mostly comes from Veo's markers, Trace and Check, so those buttons
   are the small row at the bottom (`isOpenPlay` in the catalogue). */

type Team = 'us' | 'opp';
/** Who has the ball now, from Track. */
export const possNow = (): Team | undefined => contextAt(now(), halfNow()).poss;

/** A tag button or key, on any pass: the event at the video's time
    (tagging.ts tagPlay, the one way every tag is made), then what the pass
    on show does with it (`tagged`: Tag confirms a set piece there and then).
    A kick while the ball is dead is Trace's Kick (a kick at goal or to
    touch, which Tag plays), not a kick from hand (`deadBall`). */
export function ptag(b: PTag){
  const ball = contextAt(now(), halfNow()).ball;
  if(b.deadBall === 'mark' && ball === 'dead') return track(markDeadKick)();
  // On Trace a penalty, free kick, handling error or touch is the whistle:
  // the ball dead with that reason, its event tagged at it. No D needed.
  if(b.whistle && ball === 'live' && PASS_DEFS[state.view].whistles) return track(() => markStoppage(b.whistle!))();
  const e = tagPlay(b.type, b);
  if(!e) return;
  // One tag is what Add event was opened for.
  if(state.addOpen) closeAdd();
  // It shows in the tab's list, and its name over the video, whatever the
  // filters said; on a discrete pass it opens in the box for what this
  // pass asks of it.
  if(state.hideTypes.includes(e.type)) toggleHideType(e.type);
  const list = listOf(state.view);
  if(list){ reveal(list, rowKey(e)); openItem(state.view, e, false); }
}
/** The catalogue's button for a key (Trace's K and A are Tag's). */
/* Trace's own Kick and Advantage are Tag's buttons for them: the sport's
   kick that's a mark with the ball dead (`deadBall: 'mark'`), and its type
   that's the referee's advantage (`advantage`). Their ids stay Trace's
   ('kick', 'advantage': the pad's places); `usage` is the button's key,
   so the tag pad doesn't show it twice. */
const kickTag = () => ALL_PTAGS.find(b => b.deadBall === 'mark');
const advantageTag = () => ALL_PTAGS.find(b => def(b.type).advantage);

/** ✓ on a suggestion in Tag's list. */
export const tagAccept = (id: string) => reviewAccept(id);

/* Tag's list. An event Live Tag made itself is unconfirmed while it
   still wants something: a suggestion not yet taken, a stoppage's side,
   an auto goal kick's result. What the user tagged is confirmed as it is. */
// The same for every event, whoever made it: a suggestion, or a question
// still open (whose penalty).
export const unconfirmed = (e: TagEvent) => !isRejected(e) && (!!e.auto || openQuestions(e).length > 0);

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
  const half = (state.marks.find(x => x.id === n.id) ?? state.events.find(x => x.id === n.id))?.half;
  return (half ? periodWords(half).short+' ' : '')+timeLabelAt(n.t0 + n.off)+' · '+(n.off === 0 ? 'original' : (n.off > 0 ? '+' : '−')+Math.abs(n.off).toFixed(1)+' s');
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
      say(def(ev.type).advantage ? 'track' : 'nudge', 'Moved '+Math.abs(off).toFixed(1)+' s '+(off > 0 ? 'later' : 'earlier')+': '+eventLabel(ev));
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

/* ---- Locate: Details' open event, or Confirm's set piece ---- */

export type Control = {key: string; label: string; on: boolean; title?: string; row?: number; tone?: Team; info?: boolean};

/** A click on the video in Details: the open event's place. */
export const detailsClick = (p: {x: number; y: number}): string | null => {
  use('mouse', 'videoPlace');
  const said = measureClick(p) || null;
  // The click that placed the last thing Details had to do finishes it, as Accept would.
  if(!itemNav('review').todo && !itemNav('review').left) passFinished('review');
  return said;
};

/* ---- Track on the video ---- */

/* Track's band on the video: the ball's zone (try line to 22, 22 to
   halfway, …), coloured by what holds: blue for our ball, red for theirs,
   yellow live with nobody's; with the ball dead or the clock stopped,
   white under BALL DEAD / CLOCK OFF, so where it stopped still shows. */
export type Overlay = {y0?: number; y1?: number; colour?: string; words?: {text: string; tone?: Team}[]} | null;

export function trackBand(): Overlay {
  const c = contextAt(now(), halfNow());
  const z = c.zone ? zoneDef(c.zone) : undefined;
  const at = z ? {y0: z.from, y1: z.to} : {};
  // Stopped: say so over the picture, over a white band where it stopped.
  if(c.clock === 'off') return {...at, colour: '#FFFFFF', words: [{text: 'CLOCK OFF'}]};
  if(c.ball === 'dead') return {...at, colour: '#FFFFFF', words: [{text: state.scan ? 'RESTART? · '+(getVideo()?.rate ?? 1)+'×' : 'BALL DEAD'}]};
  if(!z) return null;
  // Live with nobody's ball (a Ctrl-click, or a set piece before the
  // click says whose): yellow.
  const colour = c.poss === 'opp' ? '#E8452C' : c.poss === 'us' ? '#2F80ED' : '#F5D000';
  return {...at, colour};
}

/* The video's overlay on every pass: Track's band (Show overlay, Z) and,
   with Show event names, the name of each event the video has just reached
   in place of the word. Track's dead-ball kicks (K) show as Kick too, and
   Advantage, an event, by its name. */
const NAME_FOR = 1.8; // seconds an event's name stays up
export function videoOverlay(): Overlay {
  // Half a position held on the pad: ask for the other half over the
  // picture, whatever else is on (the video is paused for it).
  const pick = heldPick();
  const pz = pick?.zone ? zoneDef(pick.zone) : undefined;
  if(pick) return {...(pz ? {y0: pz.from, y1: pz.to} : {}), colour: '#FFFFFF',
    words: [{text: pick.zone ? 'POSSESSION?' : 'LOCATION?'}]};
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

/* ---- where located events were: pins on the video ----
   On a discrete pass, the open item's event (a Veo marker's, a dead
   ball's offence, or the event itself), draggable to move it; with
   Position & possession on, every located event for a few seconds from
   its moment, as the names show. */
export type Pin = {id: string; half: PeriodNum; pos?: {x: number; y: number}; end?: {x: number; y: number}; label: string; tone?: Team; open?: boolean};
const PIN_FOR = 4; // seconds a located event's pin stays up while playing through

function openPlaced(): TagEvent | null {
  const d = discreteOf(state.view);
  if(!d) return null;
  const placing = state.placeId ? state.events.find(e => e.id === state.placeId) : undefined;
  if(placing) return placing;
  const id = d.openId(), x = id ? d.get(id) : undefined;
  if(!x) return null;
  return isMark(x) ? whistleEvent(x) ?? null : x;
}

export function videoPins(): Pin[] {
  const pin = (e: TagEvent, open: boolean): Pin => ({id: e.id, half: e.half, pos: e.pos, end: e.end, label: shortName(e), tone: eventSide(e), open});
  const open = openPlaced();
  const out = open && (open.pos || open.end) ? [pin(open, true)] : [];
  if(state.overlay){
    const t = now();
    for(const e of state.events)
      if(e !== open && !isRejected(e) && (e.pos || e.end) && e.videoTime != null && e.videoTime <= t + 0.3 && t - e.videoTime <= PIN_FOR) out.push(pin(e, false));
  }
  return out;
}

/* ---- adding events and marks: the panel's buttons, every pass ----
   One list per pass of what can be added at the video's time, drawn by
   one component (ext/ui/AddPad.tsx). The key hint comes from KEY, and the
   keys themselves are the pass's table below, doing the same. */

export type AddBtn = {
  id: string; label: string; run?: () => void;
  /** The key, shown in the button's corner. */
  hint?: string; title?: string;
  /** Lit: what holds now (the ball dead, the clock stopped). */
  on?: boolean; off?: boolean; tone?: Team | 'none';
  /** Greyed out: it means nothing just now (a restart with the ball live). */
  disabled?: boolean;
  /** Suggested, not chosen: dashed, as the box's chip. */
  sug?: boolean;
  /** In a box's row: unlikely (dimmed), and a gap before it. */
  dim?: boolean; gap?: boolean;
  /** Its name in the usage counts (usage.ts), when not its id: a tag's
      KEY action, as its key is counted. */
  usage?: string;
  /** main: the big grid; minor: the small row under it. */
  row?: 'main' | 'minor';
};

function halfEnd(msg: MsgKey){
  if(halfOver()) return;
  const half = halfNow();
  const m = markPeriod('end');
  if(m) say(msg, markLabel(m));
  // No period markers from Veo: tagging moves on to the next period.
  if(half < periodCount() && !periodsKnown(getVideo()?.periodStarts ?? [])) setHalf(half + 1);
}

/* Trace is kept to the minimum at speed: the ball dead (why is worked
   out afterwards, from Veo's lineouts and scrums and from Tag's
   events), the clock, and the half's whistles. Clicking the ball on the
   video is play on; Veo's lineouts and scrums restart it by themselves.
   The buttons stay put, greyed out when they mean nothing just now, so a
   tap at speed lands where it did last time. */
/** Restart (R, the button, the pad): while scanning, "seen it" (endScan);
    else the restart kick. */
const restartKey = () => state.scan ? endScan(true) : track(markRestartKick)();

function trackAdds(): AddBtn[] {
  const half = halfNow();
  const c = contextAt(now(), half);
  const dead = c.ball === 'dead', k = kickTag(), a = advantageTag();
  return [
    {id: 'dead', label: dead ? 'Ball dead' : 'Ball live', on: dead, hint: keyFor('dead'), run: track(markDead),
      title: word('track.deadTitle')},
    {id: 'clock', label: c.clock === 'off' ? 'Clock stopped' : 'Clock running', on: c.clock === 'off', hint: keyFor('clock'), run: track(toggleMatchClock),
      title: 'Stops and starts the clock (the whistle)'},
    ...(k ? [{id: 'kick', usage: k.key, label: k.label, hint: keyFor(k.key), run: () => ptag(k), title: word('track.kickTitle')}] : []),
    {id: 'restart', label: state.scan ? 'Restart seen' : 'Restart', on: !!state.scan, hint: keyFor('restart'), disabled: !dead, run: restartKey,
      title: state.scan ? 'Seen the restart: back a few seconds at the speed from before, to press Restart on the kick'
        : word('track.restartTitle')},
    ...(a ? [{id: 'advantage', usage: a.key, label: a.label, hint: keyFor(a.key), disabled: dead, run: () => ptag(a), title: word('track.advantageTitle')}] : []),
    halfButton(half, 'track'),
  ];
}

/* The half's whistles, one button: Half start until the half has started
   (Veo's marker, this button, or the first click on the ball), then
   Half-time / Full-time, then lit once it's over. As halfOver, it goes by
   the video's time, so back before kick-off it's Half start again: greyed
   out if the half already has a start later on (⇆ in the list moves it). */
function halfButton(half: PeriodNum, msg: MsgKey): AddBtn {
  const t = now(), marks = marksIn(half);
  const last = marks.filter(m => m.kind === 'period' && m.t <= t).pop();
  const w = periodWords(half), end = w.end, start = w.noun[0].toUpperCase()+w.noun.slice(1)+' start';
  if(last?.value === 'end') return {id: 'half', label: end, on: true, disabled: true, title: 'This '+w.noun+' is over'};
  if(last || marks.some(m => m.kind === 'zone' && m.t <= t))
    return {id: 'half', label: end, run: () => halfEnd(msg), title: 'The final whistle of this '+w.noun+': ball dead, clock stopped'};
  const later = marks.find(m => m.kind === 'period' && m.value === 'start');
  return later ? {id: 'half', label: start, disabled: true, title: 'This '+w.noun+' starts at '+w.short+' '+later.time+': ⇆ in the list below moves it'}
    : {id: 'half', label: start, run: () => { const m = markPeriod('start'); if(m) say(msg, markLabel(m)); }, title: 'The start of this '+w.noun+': ball live, clock running (the first click on the ball does this too)'};
}

/** What can be added on each pass, at the video's time. */
export const addButtons = (view: View): AddBtn[] => PASS_DEFS[view].add?.() ?? [];

/** The tag pad on a pass: everything that can be added there, in one
    box. The pass's own add buttons first (big), then every one of Tag's
    buttons (but one the pass already has, such as Trace's Kick): its
    `bigTags` big and the rest in the small row; with no `bigTags`, all
    small beside its own buttons, else the catalogue's rows (Tag's).
    Without whose ball it is, they still tag: whose is a question. */
export function tagButtons(view: View): AddBtn[] {
  const own = addButtons(view), big = PASS_DEFS[view].bigTags?.();
  const has = new Set(own.map(b => b.usage ?? b.id));
  const tags = ALL_PTAGS.filter(b => !has.has(b.key))
    .map(b => ({...ptagBtn(b), row: big ? (big.includes(b.type) ? 'main' : 'minor') : own.length ? 'minor' : b.row}));
  return [...own, ...tags];
}
/* What's in sight of the tag pad, and what's in the pop-up (the one
   controller for the panel, the StreamDock pad and the keys pane): on a
   continuous pass (Trace, Tag) the big buttons are on the card; the rest
   are on the card too, small and grey, while the list is beside the panel
   (the room it left), else behind More…, full size there. On a discrete
   pass, and Setup, the whole pad is the pop-up (Add event). */
const continuous = (view: View) => PASS_DEFS[view].kind === 'continuous';
const roomForMinor = (view: View) => listPlace(view) === 'side';
/** The tag pad's buttons on the card (a continuous pass's): the big ones,
    and the small ones too with the list beside the panel. None elsewhere. */
export const inlineTags = (view: View): AddBtn[] => !continuous(view) ? []
  : roomForMinor(view) ? tagButtons(view) : tagButtons(view).filter(b => b.row !== 'minor');
/** The pop-up's: a continuous pass's small ones (no longer small there),
    none while they're on the card; else the whole pad. */
export const popupTags = (view: View): AddBtn[] => !continuous(view) ? tagButtons(view)
  : roomForMinor(view) ? [] : tagButtons(view).filter(b => b.row === 'minor').map(b => ({...b, row: 'main' as const}));
/** A tag key listed in the keys pane: only while its button is in sight. */
const tagKeyListed = (key: KeyAction) => {
  const v = state.view, on = (b: AddBtn) => (b.usage ?? b.id) === key;
  return state.addOpen ? popupTags(v).some(on) || inlineTags(v).some(on) : inlineTags(v).some(on);
};

const ptagBtn = (b: PTag): AddBtn => ({id: b.id, usage: b.key, label: b.label, hint: keyFor(b.key), title: b.title, run: () => ptag(b)});
/* Setup and Confirm: the half's whistles, as on Trace, for a recording
   whose half starts or ends Veo hasn't marked. */
const halfAdds = (msg: MsgKey) => () => [halfButton(halfNow(), msg)];

export function rucksChoices(): AddBtn[] {
  const open = !!state.measureId && timedList().some(e => e.id === state.measureId);
  return [
    {id: 'ballOut', label: word('timing.ballOut'), hint: keyFor('ballOut'), disabled: !open, run: () => say('timing', timeAfter(false)), title: word('timing.ballOutTitle')},
    {id: 'formed', label: word('timing.formed'), hint: '⇧'+keyFor('ballOut'), disabled: !open, run: () => say('timing', timeAfter(true)), title: word('timing.formedTitle')},
    {id: 'noneAfter', label: word('timing.none'), hint: keyFor('noneAfter'), disabled: !open, run: () => say('timing', noneAfter()), title: word('timing.noneTitle')},
  ];
}

/* ---- the StreamDock pad (ext/pad.ts) ----
   Fifteen keys, three rows of five, each drawn as a button: the pass's own
   (its `pad`, our first two rows) and the video's after them. The pad
   shows our rows bottom to top: our first five keys are its bottom row,
   the video's its top. Each is
   one of the panel's buttons or presses one of the pass's keys, never an
   action of its own, so it does just what the panel or the keyboard does. */

/** A key on the pad; null is blank. */
export type PadKey = AddBtn | null;
const PAD_OWN = 10;

/** A pad key that presses an action's key on this view: what the keyboard
    does there just now (its `when`), named as the keys pane names it (up
    to a colon, semicolon, comma or bracket), or `label`. With nothing to
    do just now it's greyed out, named `idle`; with no idle name, blank. */
function keyBtn(view: View, action: KeyAction, o: {label?: string; idle?: string} = {}): PadKey {
  const press = pressOf(KEY[action]), list = viewKeys(view), b = findBinding(list, press);
  const label = o.label ?? (b ? b.label.split(/[:;,] | \(/)[0] : o.idle);
  if(!label || (!b && !o.idle)) return null;
  return {id: action, label, hint: keyFor(action), disabled: !b, run: () => { runKey(list, press, null); }};
}

/** The video's row, on every pass that plays it: ‹ › the pass's previous /
    next thing, 5 s back and on, play / pause, lit while playing. */
function padVideo(view: View): PadKey[] {
  const playing = getVideo()?.paused === false;
  const play = keyBtn(view, 'playPause', {label: playing ? 'Pause' : 'Play'});
  return [keyBtn(view, 'prevItem', {label: '‹ Prev'}), keyBtn(view, 'back5', {label: '−5 s'}),
    play && {...play, on: playing}, keyBtn(view, 'on5', {label: '+5 s'}), keyBtn(view, 'nextItem', {label: 'Next ›'})];
}

/** Tag's: its big buttons (open play), those with a `pad` place there,
    the rest in the free keys in their order. */
function tagPad(): PadKey[] {
  const out: PadKey[] = Array(PAD_OWN).fill(null), main = ALL_PTAGS.filter(b => b.row === 'main');
  for(const b of main) if(b.pad != null) out[b.pad] = ptagBtn(b);
  for(const b of main.filter(b => b.pad == null)){ const i = out.indexOf(null); if(i < 0) break; out[i] = ptagBtn(b); }
  return out;
}

/* ---- a discrete pass's pad: the open item's choices ----
   What its box asks, one key per choice, so the common work needs no
   mouse: the pass's own choices first (a dead ball's why), then each
   field's (fields.ts fieldRows, from the same FieldSpec as the box), then
   Locate. A row's Us and Them (or a row of just two, Made / Missed) are
   one toggle key. Places on the video are still a click: Locate pauses
   for it, and Later leaves it. */

const US_THEM_WORD = {us: 'Us', opp: 'Them'} as const;
/** A choice's colour as the box's chip has it (good for us blue, bad red). */
const teamTone = (t: FieldOption['tone']): Team | undefined => t === 'us' || t === 'positive' ? 'us' : t === 'opp' || t === 'negative' ? 'opp' : undefined;

/** A field's choices as keys: a row's Us / Them, or a row of just two
    (Made / Missed), as one toggle (it shows what's chosen, else what's
    suggested; a press sets the other, or Us / the first with nothing
    shown), the rest one key each. In the box's order, so
    a key stays put as it's answered. */
function fieldKeys(f: FieldSpec): AddBtn[] {
  const out: AddBtn[] = [];
  for(const r of fieldRows(f.type, f.e, f.fields, f.guess)){
    // Us / Them, else a row of just two (Made / Missed): one key.
    const sides = r.options.filter(o => o.side);
    const pair = sides.length === 2 ? sides : r.options.length === 2 ? r.options : null;
    if(pair){
      const chosen = pair.find(o => o.on), shown = chosen ?? pair.find(o => o.sug);
      const to = shown ? pair.find(o => o !== shown)! : pair.find(o => o.side === 'us') ?? pair[0];
      const word = (o: FieldOption) => o.side ? US_THEM_WORD[o.side] : o.label;
      out.push({id: 'toggle-'+r.field, label: pair[0].side ? r.label+' '+(shown ? word(shown) : '?') : shown ? word(shown) : pair.map(word).join(' / '),
        on: !!chosen, sug: !chosen && !!shown, tone: shown && teamTone(shown.tone),
        title: r.label+': '+(shown ? 'press for '+word(to) : pair.map(word).join(' or ')), run: () => f.choose(to.key)});
    }
    for(const o of r.options) if(!pair?.includes(o))
      out.push({id: o.key, label: o.label, on: o.on, sug: !o.on && !!o.sug, tone: teamTone(o.tone), title: r.label, run: () => f.choose(o.key)});
  }
  const w = whereKey(f);
  return w ? [...out, w] : out;
}

/** Where it was, as a key: Locate (pause for the click), Later while
    waiting, Place again once placed; in Details, where the click is taken
    while the event is open, a lit reminder of the click it wants. */
function whereKey(f: FieldSpec): AddBtn | null {
  const w = f.where, e = f.e;
  if(!w || !f.fields.includes('pos') || (e && e.videoTime == null)) return null;
  if(!(e ? locateSteps(e) : locateOf(f.type)?.steps ?? []).some(isClickStep)) return null;
  if(w.placing) return w.later ? {id: 'later', label: 'Later', on: true, hint: keyFor('reject'), title: 'Click on the video where it was, or leave it for later', run: w.later} : null;
  const placed = !!(e?.pos || e?.end), step = e ? pendingStep(e) : 'pos';
  if(!w.locate){
    if(isClickStep(step)) return {id: 'clickWhere', label: step === 'end' ? 'Click: landed' : 'Click: where', on: true, title: 'Click on the video'};
    return placed ? {id: 'placeAgain', label: 'Place again', title: 'Clear where it was, to click it again', run: () => replace(e!.id)} : null;
  }
  if(w.noCamera) return null;
  const locate = w.locate;
  return placed ? {id: 'placeAgain', label: 'Place again', title: 'Clear where it was and click it again', run: () => { replace(e!.id); locate(); }}
    : {id: 'locate', label: 'Locate', title: 'Pause and click on the video where it was', run: locate};
}

/** The open item's choices on a discrete pass: the pass's own (its own
    rows) and its fields (its own, else the shared box's), nothing else,
    so the pad is all about the item being looked at. With nothing open:
    its add buttons that mean something just now, then its `bigTags`. */
function openChoices(view: View): AddBtn[] {
  const d = discreteOf(view)!, id = d.openId(), x = id ? d.get(id) : undefined;
  // The tag pad's big buttons: its own adds first, then its bigTags.
  if(!x) return (PASS_DEFS[view].bigTags ? tagButtons(view).filter(b => b.row !== 'minor') : addButtons(view)).filter(b => !b.disabled);
  const own = d.own(x);
  const spec = own ? d.fields?.(x) : isMark(x) ? null : eventSpec(view, x);
  return [...(own ? d.choices?.(x, true) ?? [] : []), ...(spec ? fieldKeys(spec) : [])];
}

/** The foot of a discrete pass's box: what Esc and Enter do there just
    now, as the pad's top-right keys are, so the box, the keyboard and the
    pad always offer the same. Accept greyed with nothing to accept. */
export const decideKeys = (view: View) => [keyBtn(view, 'reject'), keyBtn(view, 'accept', {idle: 'Accept'})] as const;

/* More than fit: the last key pages through them. The page is the pad's
   own (the host's), and starts again when another item opens. */
let padPage = 0, padPageOf: string | null = null;

const PAD_CHOICES = PAD_OWN;
/** A discrete pass's: the open item's choices (More › pages) on our first
    two rows, then its own last row (the pad's top): ‹ Prev, Play, Next ›,
    then Esc and Enter (what they do on this view just now, blank when
    nothing), so Accept is always the pad's top-right key with Reject
    beside it, wherever
    the choices end. −5 / +5 give way: a discrete pass plays clips. */
/** Our first two rows of `all`, paged with More › past ten; the page
    starts again when `of` (what's shown) changes. */
function padPaged(all: PadKey[], of: string | null): PadKey[] {
  if(of !== padPageOf){ padPageOf = of; padPage = 0; }
  if(all.length <= PAD_CHOICES) return all;
  const per = PAD_CHOICES - 1, pages = Math.ceil(all.length / per), p = padPage % pages;
  const page = all.slice(p * per, p * per + per);
  return [...page, ...Array(per - page.length).fill(null),
    {id: 'more', label: 'More ›', hint: (p + 1)+'/'+pages, title: 'The rest of the choices', run: () => { padPage = p + 1; changed(); }}];
}

function discretePad(view: View): PadKey[] {
  const keys = padPaged(openChoices(view), discreteOf(view)!.openId());
  const playing = getVideo()?.paused === false, play = keyBtn(view, 'playPause', {label: playing ? 'Pause' : 'Play'});
  return [...keys, ...Array(PAD_CHOICES - keys.length).fill(null),
    keyBtn(view, 'prevItem', {label: '‹ Prev'}), play && {...play, on: playing}, keyBtn(view, 'nextItem', {label: 'Next ›'}),
    keyBtn(view, 'reject'), keyBtn(view, 'accept')];
}

/* Trace's pad: where the ball is, and whose, as two groups of keys; the
   rest of Trace's buttons, and the video's row under them.
   - Four location keys, laid out as the pitch is on the video (our end
     red, theirs blue, left to right the way we attack on screen just now:
     it swaps at half-time). In play one moves the ball there, still
     whoever's it was.
   - Three possession keys: Blue (us), Red (them), None (yellow, nobody's),
     each giving the ball to that side where it is.
   - After a dead ball or a restart (a restart kick, a set piece, a half's
     kick-off) nothing is lit, not even None, until a position is given
     (`awaitingPlace`): both are to say. The first key pressed, of either
     group, is held (`state.tracePick`, lit) and the video pauses for the
     other, with POSSESSION? or LOCATION? over the picture (`heldPick`,
     videoOverlay); that one records the position and plays on if it was
     playing. In play both are always known (a location keeps whose ball,
     a side keeps where), so this is the only time one waits for the other.
     Except a side pressed first with the ball dead: that's the restart,
     live at once where the ball stopped, without pausing. A seek drops
     what's held. With the ball dead and nothing held, None is Restart (R:
     the restart kick, nobody's).
   - At the end of the locations' row, the pad's bottom-right key (our
     first row is its bottom one): Ball dead while live; while dead, the
     clock in its place (Blue, Red or None make the ball live).
   - At the end of the possession row: Advantage while live; while dead,
     Kick (Scan for the restart in its place after a score). The key
     before it is blank.
   A key that means nothing just now is blank, in its place. */
/* A zone on the pad: its side's colour (our end red, theirs blue, by its
   `tone`) and its own word ("Red 22"). */
const zoneOurs = (z: ZoneKey) => zoneDef(z)?.tone.startsWith('opp') ?? false;
const zoneWord = (z: ZoneKey) => (zoneOurs(z) ? 'Red ' : 'Blue ')+(zoneDef(z)?.pad ?? z);
const POSS_WORD = {us: 'Blue', opp: 'Red'};
type Pick = NonNullable<typeof state.tracePick>;
/** Half of a position held on the pad, waiting for the other half: only
    while one is still to give, and dropped by a seek. */
function heldPick(): Pick | null {
  const p = state.tracePick, t = now();
  return p && Math.abs(p.t - t) < 1 && awaitingPlace(t, halfNow()) ? p : null;
}
function tracePad(): PadKey[] {
  const half = halfNow(), t = now(), c = contextAt(t, half), dead = c.ball === 'dead';
  const h1 = state.camera.attack;
  // Left to right on screen: our end first when we attack right.
  const ends = ZONES.map(z => z.key).reverse();
  const order = h1 && attacksLeft(h1 === 'left', half) ? [...ends].reverse() : ends;
  const mark = (z: ZoneKey, poss?: 'us' | 'opp') => { const said = markZoneKey(z, poss); if(said) say('track', said); };
  const fresh = awaitingPlace(t, half);
  const pick = heldPick();
  // Half of a fresh position: held until the other half comes.
  const choose = (p: Partial<Pick>) => {
    const v = getVideo();
    const next: Pick = {...(pick ?? {t, resume: !!v && !v.paused}), ...p};
    if(next.zone && next.poss){
      state.tracePick = null;
      mark(next.zone, next.poss === 'none' ? undefined : next.poss);
      if(next.resume) playVideo();
    } else {
      state.tracePick = next;
      pauseVideo();
    }
    changed();
  };
  const word = (p: 'us' | 'opp') => p === 'us' ? 'our' : 'their';
  if(fresh){
    const then = (what: string) => pick ? '' : ' (then '+what+')';
    const zones: AddBtn[] = order.map(z => ({id: 'zone-'+z, label: zoneWord(z), tone: zoneOurs(z) ? 'opp' : 'us',
      on: pick?.zone === z, title: zoneName(z)+then('whose ball'), run: () => choose({zone: z})}));
    // With the ball dead, a side pressed first is the restart: live at once,
    // their ball where it stopped, playing on (a location after moves it).
    const restartAt = dead && !pick && c.zone;
    const side = (p: 'us' | 'opp'): AddBtn => ({id: 'poss-'+p, label: POSS_WORD[p], tone: p, usage: 'poss-'+p,
      on: pick?.poss === p, title: restartAt ? 'Ball live, '+word(p)+' ball' : word(p)+' ball'+then('where'),
      run: () => restartAt ? mark(restartAt, p) : choose({poss: p})});
    const restart = add('restart');
    const none: PadKey = dead && !pick ? restart && {...restart, tone: 'none'}
      : {id: 'poss-none', label: 'None', tone: 'none', on: pick?.poss === 'none', title: 'Nobody\'s ball (a loose ball)'+then('where'), run: () => choose({poss: 'none'})};
    return traceKeys(zones, [side('us'), side('opp'), none], dead);
  }
  // In play: the ball's zone now, and whose it is.
  const at = c.zone;
  const poss = c.poss;
  const zones: AddBtn[] = order.map(z => ({id: 'zone-'+z, label: zoneWord(z), tone: zoneOurs(z) ? 'opp' : 'us',
    on: at === z, title: zoneName(z)+(poss ? ', still '+word(poss)+' ball' : ''), run: () => mark(z, poss)}));
  const side = (p: 'us' | 'opp'): AddBtn => ({id: 'poss-'+p, label: POSS_WORD[p], tone: p, usage: 'poss-'+p,
    on: poss === p, disabled: !at, title: !at ? 'Press a location first' : word(p)+' ball here',
    run: () => { if(at) mark(at, p); }});
  const none: PadKey = {id: 'poss-none', label: 'None', tone: 'none', on: !!at && !poss, disabled: !at,
    title: !at ? 'Press a location first' : 'Nobody\'s ball here (a loose ball)', run: () => { if(at) mark(at); }};
  return traceKeys(zones, [side('us'), side('opp'), none], dead);
}
/** The locations, then Ball dead / Clock (the pad's bottom row: StreamDock
    shows our first row at the bottom, see CLAUDE.md); whose ball, a blank,
    then Advantage / Kick; the video's row goes on the top. */
/* The locations fill the row's first four keys, a sport with fewer zones
   leaving the rest blank (football's thirds), so Ball dead stays put. */
const LOCATION_KEYS = 4;
function traceKeys(zones: AddBtn[], poss: PadKey[], dead: boolean): PadKey[] {
  const row: PadKey[] = [...zones.slice(0, LOCATION_KEYS), ...Array(Math.max(0, LOCATION_KEYS - zones.length)).fill(null)];
  return [...row, dead ? add('clock') : add('dead'), ...poss, null, dead ? kickKey() : add('advantage')];
}
/** One of Trace's own buttons, always pressable on the pad. */
function add(id: string): AddBtn | null {
  const b = trackAdds().find(x => x.id === id);
  return b ? {...b, disabled: false} : null;
}
/** While dead: Kick (a dead-ball kick), or Scan for the restart in its
    place after a score. */
function kickKey(): PadKey {
  if(!canScan()) return add('kick');
  return {id: 'scan', label: state.scan ? 'Scanning '+(scanDef()?.rate ?? '')+'×' : 'Scan for restart', on: !!state.scan, run: scanRestart,
    title: state.scan ? 'Stop scanning, back to the speed from before' : word('scan.padTitle')};
}

/** While the pop-up is open (Add event, or a continuous pass's More…; the
    video paused for it): the pop-up's buttons (`popupTags`), the big ones
    first (More › pages past ten), and Cancel where Esc always is, the top
    row's fourth. A tag, or Cancel, closes it and the pad goes back to the
    pass's own. */
function addPad(view: View): PadKey[] {
  const all = popupTags(view), main = all.filter(b => b.row !== 'minor'), minor = all.filter(b => b.row === 'minor');
  // A tag closes it through ptag; the pass's own buttons (a half's whistle) close it here.
  const keys = padPaged([...main, ...minor].map(b => ({...b, run: () => { b.run?.(); closeAdd(); }})), 'add:'+view);
  return [...keys, ...Array(PAD_CHOICES - keys.length).fill(null), null, null, null, keyBtn(view, 'reject', {label: 'Cancel'}), null];
}

/** All fifteen, row by row: the pass's own, and the video's under them
    unless the pass gives all fifteen; the Add event pop-up's while it's open. */
export function padKeys(view: View): PadKey[] {
  const d = PASS_DEFS[view];
  if(state.addOpen) return addPad(view);
  if(d.kind === 'special') return [];
  const own = d.pad?.() ?? [];
  if(own.length > PAD_OWN) return own.slice(0, PAD_OWN + 5);
  return [...own, ...Array(PAD_OWN - own.length).fill(null), ...padVideo(view)];
}

/* ---- keys ----
   Pass keys, wherever the focus is: in the Veo tab they're caught before
   Veo's own shortcuts, and a detached window takes the same. Each pass's
   keys are one table (keys.ts): passKey runs it and the keys pane lists
   it, so a key is written once. Tag's letters come from ALL_PTAGS and the
   why box's from WHY. Review's are REVIEW_KEYS (review.ts), run by the
   panel. ? shows the pane on every view. */

const VIDEO = 'Video';
const playPause = bind('playPause', {label: 'Play / pause', group: VIDEO, run: () => command('togglePlay')});
const skip = bind(['back5', 'on5'], {label: 'Back / on 5 s', group: VIDEO, run: e => command('skip', dirOf(e)*5)});
const click = (show: string, label: string, group: string): Binding => ({keys: [], show, label, group});

/* ⇧← ⇧→ on every pass: back / on to the pass's own next thing (its `jump`). */
const jumpKeys = (label: string, run: (dir: 1 | -1) => void, group = VIDEO): Binding =>
  bind(['prevItem', 'nextItem'], {label, group, run: e => run(dirOf(e))});

/** Tag: the spells of live play (Live's spans), from where each starts,
    playing. Tag is for open play, so ‹ › (the pad's too) step through
    play, not the events tagged in it. Back from inside a spell goes to
    its start, then the one before, as presses repeat. */
function liveJump(dir: 1 | -1){
  const v = getVideo();
  if(!v) return;
  const t = now(), starts: number[] = [];
  let end = -Infinity;
  for(const x of liveSpans(v.duration).sort((a, b) => a.start - b.start)){
    if(x.start > end) starts.push(x.start); // overlapping windows are one spell
    end = Math.max(end, x.end);
  }
  const to = dir < 0 ? starts.filter(x => x < t - 1).pop() : starts.find(x => x > t + 0.5);
  if(to === undefined) return;
  seekVideo(to);
  playVideo();
}

/** Each pass's previous / next thing: ⇧← ⇧→, and the video control's ‹ ›. */
export const jumpOf = (view: View) => PASS_DEFS[view].jump;
export function jumpItem(view: View, dir: 1 | -1){ jumpOf(view)?.[1](dir); }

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
  bind('zoneLines', {label: 'Zone lines: where each of Trace\'s zones ends', group: VIDEO, when: () => !!getVideo()?.cam, run: () => command('toggleZoneLines')}),
  bind('lines', {label: 'Show lines: the pitch lines (paused)', group: VIDEO, when: () => !!getVideo()?.cam, run: () => command('toggleLines')}),
];

const checkDeadOpen = () => !!checkOpen();
const NUDGE_KEYS = 'Adjusting a time (⇆)';
const nudging = () => !!state.nudge;

// The slider's keys come first: the arrows move it, not the video.
const NUDGE_BINDINGS: Binding[] = [
  bind(['back5', 'on5', 'prevItem', 'nextItem'], {show: '← → (⇧)', label: 'Earlier / later by 0.1 s (⇧ 1 s)', group: NUDGE_KEYS, when: nudging, onSlider: true, repeat: true,
    run: e => stepNudge(dirOf(e)*(e.shift ? 1 : 0.1))}),
  bind('accept', {label: 'Save', group: NUDGE_KEYS, when: nudging, onSlider: true, run: () => closeNudge(true)}),
  bind('reject', {label: 'Cancel', group: NUDGE_KEYS, when: nudging, onSlider: true, run: () => closeNudge(false)}),
];


/* ---- the passes ----
   Each pass defined once, in order: its number and name, which workflow
   has it, what its video control plays (and its queue), its keys and its
   previous / next thing, its add buttons, and what it does on the video:
   the question box over the picture, Locate's prompt, what a click does.
   Anything a pass does differently goes here, not in a branch on the
   view elsewhere. Its cards are in the panel (ext/ui/Panel.tsx PASS_CARDS).

   Passes are of three kinds, which give them their defaults:
   - discrete (Confirm, Check, Details, Timing, Players): one item at a time. It
     says what its items are (`discrete`); its Queue, its clip (opening an
     item plays it, then stops for the answer), ‹ › stepping and the
     video's keys follow from that. Its card is the template
     (ui/PassCard.tsx): the open item in a box above the list.
   - continuous (Trace, Tag): the video plays on and things are added at
     its time; the video's keys are added, nothing stops after a clip.
   - special (Setup, Stats): no video work. */

type Jump = [string, (dir: 1 | -1) => void];
type Item = TagEvent | TrackMark;

/** A discrete pass's items: every row of its list (listFilter.ts) that
    its filter lets through. What an event still needs is its stage's
    (fields.ts); a mark's is the pass's own (`markTodo`). */
export interface Discrete {
  /** What one is called, for the box ('marker', 'event', 'tackle'). */
  noun: string;
  /** What it asks of events (fields.ts STAGES): what its box shows and what's still to do. */
  stage: Stage;
  /** Its list and filter. */
  list: ListId;
  /** A mark still to do here (Confirm's Veo markers, Check's dead balls). */
  markTodo?: (m: TrackMark) => boolean;
  /** The pass's own kind of row, which its card shows its own way; any
      other row gets the shared box (an event's fields for this stage). */
  own: (x: Item) => boolean;
  /** In order, as the list shows them (else the list through its filter). */
  items?: () => Item[];
  /** The open one. */
  openId: () => string | null;
  /** Open it; `play`: its clip plays (state.clip). */
  open: (x: Item, play: boolean) => void;
  /** None open: the box empties (once the pass has nothing left to do: acceptNext). */
  close: () => void;
  /** Its own rows' clip, also their Queue window (any other row: its plain clip). */
  clip: (x: Item) => Segment | null;
  /** Its clip takes any row, choosing for itself (Confirm's events it asks
      about, Check's turnovers and entries, which aren't its own kind of row),
      so the clip played on opening is the one that ends it (itemClip). */
  clipAll?: boolean;
  /** Done before the rest: Next to do and Accept's move to next take these first (Confirm's half markers). */
  first?: (x: Item) => boolean;
  /** Its own rows offer ▶ Play advantage when one may still have been in play (itemAdvantage). */
  advantage?: boolean;
  /** Events its own rows bring up that its list doesn't show (a Veo marker's, a whistle's offence). */
  reaches?: (e: TagEvent) => boolean;
  /** Its own row's fields, as its box shows them and the pad offers them
      (any other event: the shared box's, `eventSpec`). */
  fields?: (x: Item) => FieldSpec | null;
  /** Its own row's choices, before its fields, in its box (a row named
      `row.label`) and on the pad (`pad`: what the pad has room for): a
      dead ball's why, a half marker's Set to video time, a tackle's ruck. */
  choices?: (x: Item, pad?: boolean) => AddBtn[];
  /** That row in the box: its name, and what it holds now (`note`). */
  row?: {label: string; note?: (x: Item) => string | undefined};
  /** 1–9 on the outcomes in its box (Details' keys). */
  numbered?: boolean;
}
/** With what follows from it (pass()). */
export interface DiscreteFull extends Discrete {
  items: () => Item[];
  /** Any one by id, listed or not (the clip's, once a filter drops it). */
  get: (id: string) => Item | undefined;
  /** Still wanting something. */
  todo: (x: Item) => boolean;
  /** Where it is on the video. */
  at: (x: Item) => number | undefined;
}

const latest = (ts: number[]) => ts.length ? Math.max(...ts) : null;

export interface PassDef {
  kind: 'discrete' | 'continuous' | 'special';
  n: string;
  name: string;
  /** The stepper button's tip. */
  title: string;
  /** Its list's keys to start with (listFilter.ts): which kinds of mark,
      which event types (from the catalogue), and which of those greyed
      out as context. Changed per window in View ▾. */
  listKeys?: ListSpec;
  /** Opens on the whole match (H1 and H2). */
  wholeMatch?: boolean;
  /** Leaves the half as it was. */
  keepHalf?: boolean;
  discrete?: DiscreteFull;
  /** The tag pad's big buttons: these types (the rest are the small row
      under them). Without it, the catalogue's own rows (Tag's). */
  bigTags?: () => EventType[];
  /** The video control: the filter it starts on, and the queue's windows
      (a span round each thing still to do). How playback behaves is the
      pass's kind, never a field here (ext/play.ts): a discrete pass is item
      by item (each opened plays its clip and pauses; Play between items
      plays on; All by default), a continuous one plays on through its
      filter. */
  play?: {filter: PlayFilter; queue?: () => Segment[]};
  /** The open item's clip, while it plays (`now`), and ending it: the
      play follower stands aside meanwhile, whatever the filter. From
      `discrete`. */
  clip?: {now: () => Segment | null; end: () => void};
  /** ‹ › and ⇧← ⇧→; a discrete pass steps through its items. */
  jump?: Jump;
  /** Its keys, run wherever the focus is (passKey). Tag's letters are
      added after them on every pass, and the video's (Space, ← →, ⇧← ⇧→)
      on a discrete or continuous one. */
  keys?: Binding[];
  /** Its own add buttons: the first, big, in its tag pad (tagButtons),
      the one box every event and mark is added from. */
  add?: () => AddBtn[];
  /** The StreamDock pad's first ten keys, its bottom two rows (padKeys;
      the video's row is after them, the pad's top), or all fifteen. A discrete pass has the open item's
      choices (discretePad), Esc and Enter; a continuous one its add buttons. */
  pad?: () => PadKey[];
  /** It marks the ball dead and live (Trace): a tag with a `whistle`
      (P, F, E, l) stops play there while the ball is live. */
  whistles?: boolean;
  /** ⏩ Restart in its video control and pad: scan a dead spell fast for
      the restart (scanRestart): from where the camera is first back at
      halfway after the score (or its conversion; `cameraCentredAfter`),
      else `from` seconds after it, at `rate`×; Restart while scanning goes `back`
      seconds at the speed from before. */
  scanRestart?: {rate: number; from: number; back: number};
  /** ⏭'s stop on a continuous pass: the latest video second of what this
      pass adds, by kind (nothing records which tab added a thing), in place
      of how far it's been played. Read live, so others' tags count and a
      delete or undo moves it back. */
  lastAdded?: () => number | null;
  /** On the video: Locate's prompt, and clicks (taken
      only while `clicksWhen`, else the click is Veo's own). A discrete
      pass shows nothing over the video: everything is in its box. */
  video?: {
    prompt?: ControlsFn;
    clicks?: ClickFn;
    clicksWhen?: () => boolean;
  };
}

/* ---- discrete passes: what follows from their items ---- */

const discreteOf = (view: View) => PASS_DEFS[view].discrete;

/** Open an item on a discrete pass. */
export function openItem(view: View, x: Item | null | undefined, play = true){
  const d = discreteOf(view);
  if(!d || !x) return;
  d.open(x, play);
  changed();
}

/** Play a row's clip on a discrete pass (its own, else its plain one),
    stopping at its end for the answer. */
function playItem(view: View, x: Item){
  const c = itemClip(view, x);
  if(c) playClip(x.id, c);
}
/** A row's clip on a discrete pass: its own kind's, else its plain one. */
export const itemClip = (view: View, x: Item): Segment | null => { const d = discreteOf(view); return d && (d.clipAll || d.own(x)) ? d.clip(x) : plainClip(x); };

/** On a pass that offers it (Check's dead balls), an advantage that may still have
    been in play at its own row's moment (track.ts advantageInPlay). */
export function itemAdvantage(view: View, x: Item): TagEvent | undefined {
  const d = discreteOf(view), at = d?.advantage && d.own(x) ? itemAt(x) : undefined;
  return at == null ? undefined : advantageInPlay(at, x.half);
}
/** ▶ Play advantage: the row's clip from 3 s before the advantage, its
    start moved there as the clip row's Start would (clip.ts). */
export function playAdvantage(view: View, x: Item){
  const a = itemAdvantage(view, x)?.videoTime, base = itemClip(view, x);
  if(a == null || !base) return;
  moveClip(x.id, base, 'start', Math.max(0, a - 3) - shifted(x.id, base).start);
}

/** The dead-ball kick after a row's moment (a penalty to touch or at goal,
    a conversion: track.ts kickAfter), on any discrete pass, for ▶ Kick. */
export function itemKick(x: Item): number | undefined {
  const at = itemAt(x);
  return at == null ? undefined : kickAfter(at, x.half);
}


/** The open event on a discrete pass, when it isn't the pass's own kind
    (the shared box: its fields for the stage, Accept / Reject). */
function sharedOpen(): TagEvent | null {
  const d = discreteOf(state.view);
  const id = d?.openId(), x = id ? d!.get(id) : undefined;
  return x && !isMark(x) && !d!.own(x) ? x : null;
}

/** ‹ › / ⇧← ⇧→: the item before or after the open one (every item in the
    filter: ›› is the one for the next still to do), or from the video's time when none is open. */
export function stepItem(view: View, dir: 1 | -1){
  const d = discreteOf(view);
  if(!d) return;
  const list = d.items();
  let at = list.findIndex(x => x.id === d.openId());
  if(at < 0){ const t = now(); at = list.findIndex(x => (d.at(x) ?? -1) > t); if(at < 0) at = list.length; if(dir > 0) at--; }
  const rest = dir > 0 ? list.slice(at + 1) : list.slice(0, Math.max(0, at)).reverse();
  openItem(view, rest[0]);
}

/** The next still to do after `from` (by time; it may be gone from the
    list, rejected), coming round from the start. */
export function nextTodo(view: View, from: Item): Item | undefined {
  const d = discreteOf(view);
  if(!d) return undefined;
  const rest = firstOnes(d, d.items().filter(x => d.todo(x) && x.id !== from.id)), t = d.at(from) ?? -1;
  return rest.find(x => (d.at(x) ?? -1) > t) ?? rest[0];
}

/** Next to do ››: the next item still to do after the open one (or after
    the video's time when none is open), round from the start. */
export function nextToDo(view: View){
  const d = discreteOf(view);
  if(!d) return;
  const id = d.openId(), open = id ? d.get(id) : undefined;
  if(open) return openItem(view, nextTodo(view, open));
  const t = now(), todo = firstOnes(d, d.items().filter(d.todo));
  openItem(view, todo.find(x => (d.at(x) ?? -1) > t) ?? todo[0]);
}
/** Nothing more to do on a pass, for the stepper's progress line: a
    discrete pass with nothing left to do in its list (the same list ›› and
    the Queue go by); a continuous one played through its game time
    (`share`, from `passProgress`: stored every 5 s, so nearly all of it). */
/** Accept with nothing left to move on to: once nothing in the list is
    still to do, the pass is finished, so the box empties and the video
    goes back to its start, paused. Something still to do (the open item's
    own question) keeps it open where it is. */
export function passFinished(view: View){
  const d = discreteOf(view);
  if(d && !d.items().some(d.todo)){
    d.close();
    state.clip = null;
    pauseVideo();
    seekVideo(0);
  }
  changed();
}
export function passDone(view: View, share: number): boolean {
  const d = discreteOf(view);
  if(d) return !d.items().some(d.todo);
  return PASS_DEFS[view].kind === 'continuous' && share >= 0.98;
}

/** Those to do first (`first`), while there are any; else all. */
function firstOnes(d: DiscreteFull, todo: Item[]){
  const f = d.first ? todo.filter(d.first) : [];
  return f.length ? f : todo;
}

/** The box's position: the open item, its place in the list, the list. */
export function itemNav(view: View){
  const d = discreteOf(view)!;
  const list = d.items(), id = d.openId();
  const open = id ? d.get(id) ?? null : null;
  return {list, open, at: open ? list.findIndex(x => x.id === open.id) : -1, noun: d.noun, todo: !!open && d.todo(open),
    left: list.filter(x => d.todo(x) && x.id !== open?.id).length};
}

/* The video's keys, on every pass that plays it. */
const videoKeys = (d: PassDef): Binding[] => [playPause, skip, ...(d.jump ? [jumpKeys(d.jump[0], d.jump[1])] : [])];
/* Tag's letters, on every pass that plays the video, after the pass's own
   (the why box's, which share them): an event can be tagged anywhere, and
   it's the same event wherever it was. */
/* Tag's keys work on every pass, but the keys pane lists each only while
   its button is in sight (tagKeyListed): on a continuous pass's card, or
   in the pop-up while it's open. */
const TAG_KEYS: Binding[] = ALL_PTAGS.map(b => bind(b.key, {label: b.label.replace(/^⚑ /, ''), group: 'Tag (any pass)', listed: () => tagKeyListed(b.key), run: () => ptag(b)}));

/* The shared box's keys, on every discrete pass, after its own: Enter
   takes the open event (its suggestion, if any) and moves on; Esc rejects
   a suggestion (never deletes a tag), or leaves Locate's click for later. */
const SHARED_KEYS: Binding[] = [
  bind('reject', {label: 'Later: leave where it was', group: 'Where', when: placing, run: skipPlace}),
  bind('accept', {label: 'Accept, then on to the next still to do', group: 'The open event', when: () => !!sharedOpen(), run: () => decideEvent(state.view, sharedOpen()!, true)}),
  bind('reject', {label: 'Reject: the suggestion goes, for good', group: 'The open event', when: () => !!sharedOpen()?.auto, run: () => decideEvent(state.view, sharedOpen()!, false)}),
  // While there's work left, getting to it is always one key: ⇧Enter is
  // ›› itself, and Enter is ›› whenever the open item has nothing for it
  // to settle (it's done, it's a plain row, nothing is open). So the box's
  // Accept and the pad's top-right key never sit greyed with work to do.
  bind('nextTodo', {label: 'Next to do: the next item still needing action', group: 'The list', when: () => itemNav(state.view).left > 0, run: () => nextToDo(state.view)}),
  bind('accept', {label: 'Next to do: nothing to accept here, so on to the next still needing action', group: 'The list', when: () => itemNav(state.view).left > 0, run: () => nextToDo(state.view)}),
  // The last one done: Accept finishes the pass (passFinished).
  bind('accept', {label: 'Finished: the box empties, the video back to the start', group: 'The list', when: () => { const n = itemNav(state.view); return !!n.open && !n.todo && n.left === 0; }, run: () => passFinished(state.view)}),
];

/** A discrete pass's items in full: its list through its filter, and
    what's still to do there (an event: its stage's needs; a mark: the
    pass's own rule). */
function discreteFull(x: Discrete): DiscreteFull {
  const todo = (it: Item) => isMark(it) ? !!x.markTodo?.(it) : stageTodo(it, x.stage);
  return {...x, todo, items: x.items ?? (() => listItems(x.list, 'all', todo)), get: sourceById, at: itemAt};
}

/* ---- the Add event pop-up and the event list's place ---- */

/** Open the Add event pop-up (on a discrete pass, and Setup), pausing
    the video for it. */
export function openAdd(){
  state.addResume = videoPlaying();
  if(state.addResume) pauseVideo();
  state.addOpen = true;
  changed();
}

/** Close it (Cancel, Esc, or a tag made), playing on if it was playing. */
export function closeAdd(){
  if(!state.addOpen) return;
  state.addOpen = false;
  if(state.addResume) playVideo();
  state.addResume = false;
  changed();
}

/* Esc closes the pop-up, ahead of anything Esc would do to the open item. */
const ADD_KEYS: Binding[] = [
  bind('reject', {label: 'Cancel: close Add event', group: 'Add event', when: () => state.addOpen, run: closeAdd}),
];

/** Where the pass's event list is: below the pass, beside the panel, in
    its own window, or nowhere (a special pass; a discrete one's until
    opened). By the pass's kind, never its name. */
export type ListPlace = 'none' | 'below' | 'side' | 'out';
export function listPlace(view: View = state.view): ListPlace {
  const kind = PASS_DEFS[view].kind;
  if(kind === 'special') return 'none';
  if((state.windowsOpen.list ?? 0) > 0) return 'out';
  return kind === 'discrete' ? (state.listAt.discrete === 'side' ? 'side' : 'none') : state.listAt.continuous;
}

/** List ◧: show or hide it beside the panel (a discrete pass), or move
    it between below and beside (a continuous one). */
export function toggleListSide(view: View = state.view){
  const kind = PASS_DEFS[view].kind;
  if(kind === 'discrete') state.listAt = {...state.listAt, discrete: state.listAt.discrete === 'side' ? 'off' : 'side'};
  else if(kind === 'continuous') state.listAt = {...state.listAt, continuous: state.listAt.continuous === 'side' ? 'below' : 'side'};
  changed();
}

/** A pass's definition with its kind's defaults. Tag's keys are on every
    pass, so an event can be tagged from anywhere. */
type PassSpec = Omit<PassDef, 'discrete'> & {discrete?: Discrete};
function pass(d: PassSpec, view: View): PassDef {
  if(d.kind === 'special') return {...d, discrete: undefined, keys: [...ADD_KEYS, ...d.keys ?? [], ...TAG_KEYS]};
  const x = d.discrete && discreteFull(d.discrete);
  const out: PassDef = x ? {
    ...d,
    discrete: x,
    play: {filter: 'all', queue: () => x.items().filter(x.todo).map(it => itemClip(view, it)).filter((c): c is Segment => !!c), ...d.play},
    clip: d.clip ?? {now: () => { const it = state.clip ? x.get(state.clip) : undefined; const c = it && itemClip(view, it); return c ? shifted(it!.id, c) : null; }, end: () => { state.clip = null; }},
    jump: d.jump ?? ['Previous / next '+x.noun, dir => stepItem(view, dir)],
    // Nothing over the video but Locate's click: the box asks everything.
    video: {clicks: d.video?.clicks ?? placeClick, clicksWhen: d.video?.clicksWhen ?? placing},
  } : {...d, discrete: undefined};
  out.pad ??= x ? () => discretePad(view) : () => addButtons(view).filter(b => b.row !== 'minor');
  return {...out, keys: [...ADD_KEYS, ...out.keys ?? [], ...(x ? SHARED_KEYS : []), ...TAG_KEYS, ...videoKeys(out)]};
}

const asEvent = (x: Item) => x as TagEvent;
/** Where a row is on the video: a mark's time, an event's video time. */
const itemAt = (x: Item) => isMark(x) ? x.t : x.videoTime;
/** Open a row on Timing or Players: their own select it (and play its
    clip); any other just opens, playing its plain clip. */
const openMeasured = (view: View, select: (id: string, play: boolean) => void, own: (x: Item) => boolean) => (x: Item, play: boolean) => {
  if(own(x)) return select(x.id, play);
  select(x.id, false);
  if(play) playItem(view, x);
};
const timedOwn = (x: Item) => !isMark(x) && isTimed(x) && !isSuggested(x);
const playersOwn = (x: Item) => !isMark(x) && namesPlayersOn(x);
/** Who's named on it, and the number being typed. */
function playersNote(x: Item){
  const e = x as TagEvent, q = state.playerQuery;
  const named = (e.players ?? []).map(p => playerTag(p.num)).join(', ');
  const typing = q ? '#'+q+(playerName(Number(q)) ? ' '+playerName(Number(q)) : '') : 'type the shirt number, then '+keyFor('accept');
  return (named ? named+' · ' : '')+typing;
}

/** Where a Veo marker counts from: Veo's time, or where it was moved to;
    and a half start Trace's own (a click up to 30 s before) stands in for
    (track.ts twinStarts). */
function veoTimeNote(m: TrackMark){
  const own = m.kind === 'period' && !marksIn('all').some(x => x.id === m.id)
    ? marksIn(m.half).find(x => x.kind === 'period' && x.value === m.value && !isExternal(x)) : undefined;
  return (m.veoT != null ? 'Moved '+veoShift(m.veoT, m.t)+' from Veo\'s' : 'Veo\'s time')+(own ? ' · Trace\'s own at H'+own.half+' '+own.time+' is in use' : '');
}

const DEFS: Record<View, PassSpec> = {
  setup: {kind: 'special', n: '0', name: 'Setup', title: 'Pass 0 · teams, calibration, attack direction, squad, timing', keepHalf: true,
    add: halfAdds('setup')},

  /* Veo's markers, one at a time, in the panel: nothing over the video
     but the click for where a set piece was. */
  confirm: {kind: 'discrete', n: '1', name: 'Confirm',
    title: word('confirm.title'),
    // The set pieces and scores it asks about, and the half starts and ends.
    listKeys: {marks: ['veo:half', 'period'], types: {asks: 'confirm'}, engines: ['veo']},
    discrete: {noun: 'item', stage: 'confirm', list: 'confirm', markTodo: confirmMarkTodo, own: confirmOwn,
      openId: confirmOpenId, open: (x, play) => openMarker(x, play), close: () => { state.confirmId = null; }, clip: confirmClip, clipAll: true,
      // The halves first: every try's and set piece's side reads its half's attack.
      first: x => isMark(x) && x.kind === 'period',
      // A half's start or end: only its time to put right.
      fields: () => null,
      choices: x => { const m = x as TrackMark; return [{id: 'setVideoTime', label: 'Set to video time', run: () => setVeoTime(m, videoNow()),
        title: 'Move it to where the video is now'+(m.kind === 'period' ? ': the real kick-off or final whistle. The halves and every time in them follow.' : '')},
        ...m.veoT != null ? [{id: 'veoTime', label: 'Back to Veo\'s time', run: () => setVeoTime(m, null), title: 'Put it back where Veo had it'}] : []]; },
      row: {label: 'Time', note: x => veoTimeNote(x as TrackMark)}},
    // What it confirms: the types the catalogue asks Confirm of (`ask.confirm`).
    bigTags: () => EVENT_TYPES.filter(t => asks(t, 'confirm').length),
    keys: [
      // Accepted already: Accept just moves on, as everywhere.
      bind('accept', {label: 'Accept: Veo\'s half marker, then on to the next still to do', group: 'The open half marker', when: () => !placing() && !!confirmOpen(),
        run: () => { const m = confirmOpen()!; if(veoPending(m)) confirmDecide(m, true); else if(itemNav('confirm').left) nextToDo('confirm'); else passFinished('confirm'); }}),
      bind('reject', {label: 'Reject: Veo\'s half marker, gone for good', group: 'The open half marker', when: () => !placing() && !!confirmOpen(), run: () => confirmDecide(confirmOpen(), false)}),
      click('Click', word('confirm.click'), 'Where'),
      bind('reject', {label: 'Later: leave where it was for Details', group: 'Where', when: placing, run: skipPlace}),
    ],
    add: halfAdds('confirm')},

  // `track` in code. ⇧← ⇧→ jump between Veo's events (D, then ⇧→, and there's the scrum).
  track: {kind: 'continuous', n: '2', name: 'Trace', title: 'Pass 2 · at speed: where the ball is, whose, dead or live, the clock',
    // Its own marks, Advantage (which it marks too), the events that stop
    // or restart play (tries, set pieces), and greyed out the kicks taken
    // with the ball dead (conversions), which change nothing in play.
    listKeys: {marks: {except: []}, types: {flags: ['stops', 'restarts', 'deadKick', 'advantage']}, faint: {flags: ['deadKick']}},
    play: {filter: 'game'},
    jump: ['Veo\'s previous / next event', dir => command('nextVeoEvent', dir)],
    keys: [
      ...NUDGE_BINDINGS,
      bind('dead', {label: 'Ball dead (on a dead ball: restart where it was)', group: 'Trace', run: track(markDead)}),
      bind('clock', {label: 'Clock stopped / running (whistle)', group: 'Trace', run: track(toggleMatchClock)}),
      bind('restart', {label: 'Restart kick: ball live, nobody\'s (scanning: seen it, back at the speed from before)', group: 'Trace', run: restartKey}),
      click('Click', 'The ball: position, our ball', 'Trace'),
      click('⇧ Click', 'Their ball', 'Trace'),
      click('Ctrl Click', 'Nobody\'s ball', 'Trace'),
    ],
    add: trackAdds,
    pad: tracePad,
    whistles: true,
    scanRestart: {rate: 5, from: 10, back: 6},
    // Trace's own marks (Veo's are in state.external; event points aren't stored).
    lastAdded: () => latest(state.marks.map(m => m.t)),
    // A click on the ball is counted as the pad's zone key for the same thing.
    video: {clicks: (p, side) => { use('mouse', 'zone-'+zoneAt(p.y)); return markZone(p, side ?? undefined); }}},

  /* What Trace gave, one at a time: dead balls' why, and the turnovers,
     22m entries and knock-ons made from its clicks. Nothing over the video. */
  check: {kind: 'discrete', n: '3', name: 'Check', title: word('check.title'),
    // What Trace gave: its dead balls and the events the rules make from its clicks.
    listKeys: {marks: ['dead'], types: {types: sport().passes?.check?.list ?? []}, engines: [SPORT_ENGINES]},
    discrete: {noun: 'item', stage: 'check', list: 'check', markTodo: checkMarkTodo, own: x => isMark(x) && isCheckItem(x),
      openId: () => state.checkId, open: (x, play) => openCheck(x, play), close: () => { state.checkId = null; }, clip: checkClip, clipAll: true, advantage: true,
      reaches: e => !!whistleOf(e),
      fields: x => { const ev = checkEvent(x as TrackMark); return ev ? offenceSpec(ev) : null; },
      // On the pad, once answered with an offence, its fields take the keys.
      choices: (x, pad) => { const m = x as TrackMark; return !pad || needsWhy(m) || !checkEvent(m) ? whyButtons(m) : []; },
      row: {label: 'Why', note: x => { const m = x as TrackMark, w = needsWhy(m) && checkGuessWhy(m); return w ? 'lit: '+w : undefined; }}},
    bigTags: () => sport().passes?.check?.big ?? [],
    keys: [
      // A dead ball: why (Tag's letters), or the guess.
      ...KEYED.map(r => bind(STOPPAGES[r].key!, {label: STOPPAGES[r].name, group: 'Ball dead: why?', when: checkDeadOpen, run: () => checkWhy(checkOpen() as TrackMark, r)})),
      {keys: DIGITS.slice(1), show: '1–9', label: 'The choices, in order (the likely ones first)', group: 'Ball dead: why?', when: checkDeadOpen,
        run: e => { const m = checkOpen() as TrackMark, c = whyChoices(m)[Number(e.key) - 1]; if(c) checkWhy(m, c.r); }},
      bind('accept', {label: 'Accept: the guess, lit; once answered, what\'s suggested for its offence', group: 'Ball dead: why?', when: checkDeadOpen, run: () => checkAccept(checkOpen() as TrackMark)}),
      bind('reject', {label: 'Later: on to the next still to do', group: 'Ball dead: why?', when: () => checkDeadOpen() && !placing(), run: () => nextToDo('check')}),
      click('Click', word('check.click'), 'Where'),
    ]},

  tag: {kind: 'continuous', n: '4', name: 'Tag', title: 'Pass 4 · live time only: tap what happens',
    // Every event, with Trace's frame (halves, dead balls, restarts) between;
    // a conversion (`deadKick`) and a dead-ball kick greyed out, as Live doesn't play them.
    listKeys: {marks: ['period', 'dead', 'restart', 'kick:dead', 'veo:half'], types: 'all', faint: {flags: ['deadKick'], marks: ['kick:dead']}},
    play: {filter: 'live', queue: () => state.events.filter(e => e.videoTime != null && !isRejected(e)).map(e => ({start: Math.max(0, offenceTime(e)! - 3), end: e.videoTime! + 3 + playOnFor(e.type)}))},
    jump: ['Previous / next spell of live play', liveJump],
    // A suggestion's ⇆ (Tagged so far). Nothing is asked over the video:
    // every letter is a tag.
    keys: NUDGE_BINDINGS,
    pad: tagPad,
    // Events tagged by hand against the video, not an engine's.
    lastAdded: () => latest(state.events.filter(e => !e.by && !isSuggested(e) && e.videoTime != null).map(e => e.videoTime!))},

  // `review` in code: Review and Locate, on review.ts's own stepping and
  // clip and keys (shared with the web's Review). Where it was is clicked
  // on the video while the event is open, as its Where row says.
  review: {kind: 'discrete', n: '5', name: 'Details', title: 'Pass 5 · what still needs an outcome, a detail or a place on the pitch', wholeMatch: true,
    // Every event and Trace's frame round them, not each position (nor
    // Veo's own markers, which its events stand for).
    listKeys: {marks: {except: ['veo:half', 'position', 'clock']}, types: 'all', webEngines: ['veo', SPORT_ENGINES]},
    discrete: {noun: 'event', stage: 'details', list: 'review', own: x => !isMark(x), items: reviewItems,
      openId: () => state.reviewId, open: (x, play) => { if(play) reviewOpenEvent(x.id); else state.reviewId = x.id; }, close: () => { state.reviewId = null; },
      clip: x => reviewClipOf(asEvent(x)), fields: x => detailsSpec(asEvent(x)), numbered: true},
    jump: ['Previous / next event', reviewStep],
    keys: [...REVIEW_KEYS, click('Click', 'On the video: where it was, as its Where row says', 'Details')],
    video: {clicks: detailsClick, clicksWhen: () => !!currentStep()}},

  // `rucks` in code.
  rucks: {kind: 'discrete', n: '6', name: 'Timing', title: word('timing.title'),
    listKeys: {marks: [], types: {flags: ['timed']}},
    discrete: {noun: word('timing.noun'), stage: 'timing', list: 'rucks', own: timedOwn,
      openId: () => state.measureId, open: openMeasured('rucks', selectTimed, timedOwn), close: () => { state.measureId = null; }, clip: x => timedClip(asEvent(x)),
      // The open tackle's ruck: in its box, not the tag pad (they add nothing).
      choices: rucksChoices,
      row: {label: word('timing.row'), note: x => { const e = x as TagEvent; return e.dur != null ? e.dur.toFixed(1)+' s' : e.attrs?.ruck === 'none' ? word('timing.none') : undefined; }}},
    bigTags: () => sport().passes?.rucks?.big ?? [],
    keys: [
      bind('ballOut', {show: keyFor('ballOut')+'  ⇧'+keyFor('ballOut'), label: word('timing.ballOutKeys'), group: 'Timing', run: e => say('timing', timeAfter(e.shift))}),
      bind('noneAfter', {label: word('timing.none'), group: 'Timing', run: () => say('timing', noneAfter())}),
      // Its answers move on by themselves; Accept moves on as everywhere, leaving it to time later.
      bind('accept', {label: word('timing.accept'), group: 'Timing', when: () => { const e = state.events.find(x => x.id === state.measureId); return !!e && timedOwn(e); }, run: () => { const e = state.events.find(x => x.id === state.measureId); const next = e && nextTodo('rucks', e); if(next) openItem('rucks', next); else passFinished('rucks'); }}),
    ]},

  players: {kind: 'discrete', n: '7', name: 'Players', title: 'Pass 7 · who was involved',
    // The types the match's workflow names (workflow.ts).
    listKeys: {marks: [], types: {players: true}},
    discrete: {noun: 'event', stage: 'players', list: 'players', own: playersOwn,
      openId: () => state.measureId, open: openMeasured('players', selectPlayerEvent, playersOwn), close: () => { state.measureId = null; }, clip: x => playerClip(asEvent(x)),
      row: {label: 'Who', note: playersNote}},
    bigTags: () => playerTypes().filter(isEventType),
    keys: [
      {keys: DIGITS, show: '0–9', label: 'Shirt number', group: 'Players', run: e => { state.playerQuery = (state.playerQuery + e.key).slice(-2); changed(); }},
      bind('deleteDigit', {label: 'Delete a digit', group: 'Players', run: () => { state.playerQuery = state.playerQuery.slice(0, -1); changed(); }}),
      bind('accept', {label: 'Add the player (none typed: next event)', group: 'Players', run: () => {
        const q = state.playerQuery;
        state.playerQuery = '';
        say('players', q ? addPlayer(Number(q)) : nextPlayerEvent());
      }}),
      bind('reject', {label: 'Next event', group: 'Players', run: () => { state.playerQuery = ''; say('players', nextPlayerEvent()); }}),
    ]},

  stats: {kind: 'special', n: '8', name: 'Report', title: 'Analysis, stats and reports', wholeMatch: true},
};
export const PASS_DEFS = Object.fromEntries(Object.entries(DEFS).map(([v, d]) => [v, pass(d, v as View)])) as Record<View, PassDef>;
/** The stepper's order. */
export const PASS_ORDER = Object.keys(PASS_DEFS) as View[];
export const passName = (view: View) => PASS_DEFS[view].name;
/** The first pass in this workflow that will ask what an event still
    wants (its stage still to do, and its list or its own rows reach it):
    Tag's list says so on a suggestion. */
export const askedOn = (e: TagEvent): View | undefined => passesShown().find(v => {
  const d = PASS_DEFS[v].discrete;
  return !!d && stageTodo(e, d.stage) && (shown(d.list, rowKey(e)) || !!d.reaches?.(e));
});
setPlayDefaults(Object.fromEntries(PASS_ORDER.flatMap(v => PASS_DEFS[v].play ? [[v, PASS_DEFS[v].play!.filter]] : [])));
setListDefaults(Object.fromEntries(PASS_ORDER.flatMap(v => listOf(v) && PASS_DEFS[v].listKeys ? [[v as ListId, PASS_DEFS[v].listKeys!]] : [])));

/** Every key on this view, as the pane lists them. */
export const viewKeys = (view: View): Binding[] => [...PASS_DEFS[view].keys ?? [], ...LAYER_KEYS, PANE_KEY];

/** Returns true when taken. */
export const passKey = (e: KeyIn): boolean => runKey([...PASS_DEFS[state.view].keys ?? [], ...LAYER_KEYS, PANE_KEY], e);
