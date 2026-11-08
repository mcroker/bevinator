/* ---------------------------------------------------------------
   SUGGESTIONS — worked out from Track (Pass 1)
   Who had the ball before and after a moment says a lot: the side that
   threw into a lineout and the side with the ball after it; the feed at a
   scrum; where a kick put the ball; a change of possession in open play.
   These are offered as suggestions (event.auto) to confirm in Review;
   stats ignore them until accepted. Each rule only suggests when the
   evidence is clean: a click soon after, and no new stoppage first.
---------------------------------------------------------------- */

import { state } from './state';
import type { EventType, HalfNum, Stoppage, TagEvent, TrackMark } from './types';
import { DEAD_REASONS, STOPPAGE_KEYS, attrOf, def, isSetPiece, isSuggested, putInKey, winnerOutcome, type Restart } from './catalogue';
import { ZONES, attacksLeft, contextAt, eventSeconds, isExternal, marksIn, offenderAtAdvantage, restartOf, setPieceWinner, trackedEntries, whistleEvent, whistleOf } from './track';
import { saveEdit, settleSource } from './tagging';
import { deleteEvent, patchEvent, pushDismissed, putEvent } from './sync/sync';
import { validId } from './ids';

const AFTER = 15;   // seconds: the next click has to come within this
const NEAR = 3;     // seconds: an event this close to a whistle is that whistle

const isDead = (m: TrackMark) => (m.kind === 'ball' && m.value === 'dead') || m.kind === 'period';
const isLive = (m: TrackMark) => m.kind === 'zone' || (m.kind === 'ball' && m.value === 'live');
const other = (t: 'us' | 'opp'): 'us' | 'opp' => t === 'us' ? 'opp' : 'us';
const up = (z?: string) => ZONES.findIndex(x => x.key === z);   // 0 = their 22: smaller is further up

/** The first position clicked after t, if it comes soon and before the
    ball goes dead again. */
function nextPosition(half: HalfNum, t: number, within = AFTER): TrackMark | null {
  for(const m of marksIn(half)){
    if(m.t <= t) continue;
    if(m.t - t > within) return null;
    if(m.kind === 'zone') return m;
    if(isDead(m)) return null;
  }
  return null;
}

/** The dead-ball mark a moment belongs to: the latest whistle at or
    before t, while the ball is still dead. */
function deadMarkAt(half: HalfNum, t: number): TrackMark | null {
  if(contextAt(t, half).ball !== 'dead') return null;
  return marksIn(half).filter(m => m.t <= t && isDead(m)).pop() ?? null;
}

/** The offence a whistle was for (a penalty, free kick or handling
    error), found by time however it was tagged (track.ts whistleEvent). */
const eventAtWhistle = (dead: TrackMark): TagEvent | undefined => whistleEvent(dead);

/** How a dead spell ended: the first restart after it. */
function restartAfter(dead: TrackMark): TrackMark | null {
  return marksIn(dead.half).find(m => m.t > dead.t && isLive(m)) ?? null;
}

/* ---- Guessers ----
   Pure functions from the evidence (Track, Veo's markers, what's tagged)
   to a value and the reason for it. The boxes over the video show the
   guess and its reason; the rules below store it as a suggestion. */

/** A guess and why it was made, worded to follow the value ("ours,
    awarded the penalty"). */
export interface Why<T> { value: T; why: string }

/* Why the ball went dead: every reason the evidence allows, most likely
   first. What was tagged at the whistle, else Veo's try, then each reason
   in the catalogue (DEAD_REASONS) whose restarts include how play
   restarted, and by whom: the side that had the ball at the whistle or
   the other. Who took a scrum or lineout is known once its feed or throw
   is given (Confirm). With no restart yet, nothing is guessed. */
const RESTART_WORDS: Record<Restart, string> = {
  scrum: 'a scrum', lineout: 'a lineout', restartKick: 'a restart kick', deadKick: 'a kick with the ball dead', play: 'play went on',
};
export function deadReasons(dead: TrackMark): Why<Stoppage>[] {
  const out: Why<Stoppage>[] = [];
  const ev = eventAtWhistle(dead);
  const tagged = ev && STOPPAGE_KEYS.find(k => DEAD_REASONS[k].event === ev.type);
  if(tagged) out.push({value: tagged, why: 'tagged for the whistle'});
  const r = restartOf(dead);
  const end = r?.t ?? Infinity;
  if(marksIn(dead.half).some(m => isExternal(m) && m.label === 'Try' && m.t >= dead.t - NEAR && m.t <= end)) out.push({value: 'try', why: 'Veo\'s try'});
  if(r){
    const had = contextAt(dead.t - 0.01, dead.half).poss;
    const rel = r.by && had ? (r.by === had ? 'had' : 'other') : undefined;
    const why = RESTART_WORDS[r.kind]+(rel === 'had' ? ', by the side with the ball' : rel === 'other' ? ', by the side without it' : '');
    // Over a goal line: a scrum or drop-out after play stopped in a 22 (or
    // a scrum placed in one) puts the in-goal reasons first. A drop-out
    // tagged From the goal line says so anywhere; one from the 22 rules them out.
    const drop = state.events.find(e => e.type === 'dropOut' && e.half === dead.half && Math.abs((eventSeconds(e) ?? -1e9) - r.t) <= NEAR)?.attrs?.kind;
    const in22 = [contextAt(dead.t - 0.01, dead.half).zone, contextAt(r.t + 0.01, dead.half).zone].some(z => z === 'opp22' || z === 'our22');
    if(drop === 'goalLine' || (in22 && drop !== '22'))
      for(const k of STOPPAGE_KEYS){
        const how = DEAD_REASONS[k].inGoal?.[r.kind];
        if(how) out.push({value: k, why: RESTART_WORDS[r.kind]+(drop === 'goalLine' ? ' from the goal line' : ' in the 22')+': likely '+how});
      }
    for(const k of STOPPAGE_KEYS)
      if(DEAD_REASONS[k].restarts.some(([kind, by]) => kind === r.kind && (by === 'any' || !rel || by === rel))) out.push({value: k, why});
  }
  return out.filter((x, i) => out.findIndex(y => y.value === x.value) === i);
}
/** The likeliest. */
export const stoppageGuess = (dead: TrackMark): Why<Stoppage> | null => deadReasons(dead)[0] ?? null;

/** Who restarts after a dead spell: the side awarded the penalty or free
    kick (once known), else the side that didn't have the ball. */
const ADVANTAGE = 30; // seconds: a knock-on this long before the whistle may be what it came back for

function restartingTeam(dead: TrackMark, setPiece?: 'scrum' | 'lineout'): Why<'us' | 'opp'> | undefined {
  const ev = eventAtWhistle(dead);
  const side = ev?.type === 'handlingError' ? attrOf(ev, 'side') : ev && !ev.needs?.includes('side') ? ev.attrs?.side : undefined;
  if(ev && side) return {value: other(side as 'us' | 'opp'),
    why: ev.type === 'handlingError' ? 'the other side knocked on' : 'awarded the '+(ev.type === 'penalty' ? 'penalty' : 'free kick')};
  // Whose the laws make it, from why it went dead (an injury: the side with the ball).
  if(dead.to && dead.reason) return {value: dead.to, why: 'after '+DEAD_REASONS[dead.reason].name.toLowerCase()};
  // Advantage: play went on after a knock-on, then came back for the
  // scrum. The side with the ball at the whistle may be the other one.
  if(setPiece === 'scrum'){
    const ko = state.events.filter(e => e.type === 'handlingError' && e.half === dead.half
      && (eventSeconds(e) ?? 1e9) <= dead.t + NEAR && dead.t - (eventSeconds(e) ?? -1e9) <= ADVANTAGE).pop();
    if(ko) return {value: other(attrOf(ko, 'side') as 'us' | 'opp'), why: 'the other side knocked on before the whistle'};
  }
  const poss = contextAt(dead.t - 0.01, dead.half).poss;
  return poss ? {value: other(poss), why: 'without the ball at the whistle'} : undefined;
}

type Guess = {outcome?: string; attrs?: Record<string, string>};

/** A guess cut to what isn't answered already; null if that's nothing. */
function blanks(e: TagEvent, g: Guess | null): Guess | null {
  if(!g) return null;
  const out: Guess = {};
  if(g.outcome && !e.outcome && def(e.type).outcomes.some(o => o.key === g.outcome)) out.outcome = g.outcome;
  for(const [k, v] of Object.entries(g.attrs ?? {})) if(!e.attrs?.[k]) (out.attrs ??= {})[k] = v;
  return out.outcome || out.attrs ? out : null;
}

/** Set pieces: who threw or fed, and who had the ball after. Won and lost
    are ours: a lineout won on their throw is a steal. */
/** A set piece's best guess: who threw or fed (the side awarded it,
    else the side that didn't knock on, else the side without the ball at
    the whistle) and who had the ball at the next click. For confirming as
    it's tagged (pass 2) and for Review's suggestions. */
export function setPieceGuess(e: TagEvent): {team?: 'us' | 'opp'; winner?: 'us' | 'opp'; why?: string} {
  const t = eventSeconds(e);
  if(t === null) return {};
  const dead = deadMarkAt(e.half, t) ?? marksIn(e.half).filter(m => m.t <= t + NEAR && isDead(m)).pop() ?? null;
  const team = dead ? restartingTeam(dead, e.type === 'scrum' ? 'scrum' : 'lineout') : undefined;
  const next = nextPosition(e.half, t)?.poss;
  // With nothing to say otherwise, the side putting in wins it: the throw
  // or feed as chosen, else as guessed.
  const chosen = e.attrs?.[putInKey(e.type) ?? ''] as 'us' | 'opp' | undefined;
  const putIn = chosen === 'us' || chosen === 'opp' ? chosen : team?.value;
  const winner = next ?? putIn;
  const side = (s: 'us' | 'opp') => s === 'us' ? 'ours' : 'theirs';
  const by = (s: 'us' | 'opp') => s === 'us' ? 'us' : 'them';
  const why = [team && !chosen && def(e.type).attrs.find(a => a.key === putInKey(e.type))?.name+' '+side(team.value)+', '+team.why,
    winner && 'won by '+by(winner)+(next ? ', with the ball next' : ', who put it in')].filter(Boolean).join(' · ');
  return {team: team?.value, winner, ...(why ? {why} : {})};
}

function setPiece(e: TagEvent): Guess | null {
  const {team, winner} = setPieceGuess(e);
  const key = putInKey(e.type), outcome = winner && winnerOutcome(e.type, winner);
  if(!outcome || !key) return null;
  return {outcome, attrs: team ? {[key]: team} : {}};
}

/** A kick from hand: where the ball was next, and whose. */
function kick(e: TagEvent): Guess | null {
  const t = eventSeconds(e);
  if(t === null) return null;
  const before = contextAt(t, e.half);
  const after = nextPosition(e.half, t, 25);
  if(!after?.poss || !before.zone) return null;
  const gained = up(after.value) < up(before.zone);
  const outcome = after.value === 'opp22' && before.zone !== 'opp22' && after.poss === 'us' ? 'entry22'
    : after.poss === 'us' ? 'ballRetained'
    : gained ? 'territorialGain'
    : 'none';
  return {outcome};
}

/** A penalty's or free kick's option, from how play restarted: a lineout
    means it went to touch, a scrum a scrum, a Veo conversion a shot, a
    quick click a tap. And who conceded it: at the advantage, if that's when
    it was (track.ts offenderAtAdvantage), else the side not taking the
    restart (DEAD_REASONS' `side`). */
function penaltyOption(e: TagEvent): Guess | null {
  // The whistle it was for, though it was tagged when advantage began.
  const dead = whistleOf(e);
  const at = e.attrs?.offenceAt === 'advantage' ? offenderAtAdvantage(e) : undefined;
  if(!dead) return at ? {attrs: {side: at}} : null;
  const restart = restartAfter(dead);
  const end = restart?.t ?? Infinity;
  const shot = marksIn(e.half).some(m => isExternal(m) && m.label === 'Conversion' && m.t > dead.t && m.t <= end);
  const option = shot ? 'shot'
    : restart?.how === 'throw' ? 'kick'
    : restart?.how === 'feed' ? 'scrum'
    : restart?.how === 'playOn' ? 'shotMissed'
    : restart?.how === 'missedTouch' ? 'kickMissed'
    : restart?.kind === 'zone' && restart.t - dead.t <= 20 ? 'tap'
    : '';
  const by = restartOf(dead)?.by;
  const side = at ?? (by && other(by));
  const attrs: Record<string, string> = {};
  if(option && def(e.type).attrs.find(a => a.key === 'option')?.options.some(o => o[0] === option)) attrs.option = option;
  if(side) attrs.side = side;
  return Object.keys(attrs).length ? {attrs} : null;
}

/* ---- Events the app makes ----
   All suggestions are one kind of thing, wherever they come from (Veo's
   markers, Trace's clicks, a guessed answer): an event's `auto`, made and
   kept up to date by the rules below on every change, shown dashed, and
   taken (acceptSuggestion) or rejected (removeEvent / rejectSuggestion)
   the same way on every pass.

   From Track: turnovers and 22m entries (a knock-on before a scrum is the
   dead ball's why, deadReasons, taken in Check).
   From Veo's markers: its lineouts, scrums, tries and conversions. Each is
   made as a suggested event (auto.from set): shown dashed, not counted
   until accepted. Ids are fixed by what made them ('auto-…'), so devices
   on a shared match make the same document and one taken out stays out
   (state.dismissed). A suggestion no longer called for (its mark moved or
   removed) goes; an accepted one stays. */

type Made = TagEvent & {auto: NonNullable<TagEvent['auto']>};

const real = () => state.events.filter(e => !isSuggested(e));
const taggedNear = (types: string[], half: HalfNum, from: number, to: number) =>
  real().some(e => e.half === half && types.includes(e.type) && (eventSeconds(e) ?? -1e9) >= from && (eventSeconds(e) ?? 1e9) <= to);
/** Whose ball it was last, by the clicks up to t. */
const lastPoss = (half: HalfNum, t: number) => marksIn(half).filter(m => m.kind === 'zone' && m.poss && m.t <= t).pop()?.poss;

/* Where the follow-cam looked (the Veo tab sets it once Veo's camera data
   has loaded: 0 at the camera's left dead-ball line, 1 at its right).
   Elsewhere (the web build, a detached window, the harness) it's null. */
let cameraLook: ((t: number) => number | null) | null = null;
export const setCameraLook = (fn: typeof cameraLook) => { cameraLook = fn; };

/* A try is scored at the end the camera has followed play to, and a
   conversion kicked at the posts there, so that end says who scored it:
   ours if it's the end we attack (state.camera.attack, swapped for the
   second half). Averaged over a few seconds round the marker, and only
   when it's clearly one end (outside the middle 40%). */
const LOOK_FROM = -5, LOOK_TO = 2, LOOK_EDGE = 0.3;
function cameraSide(half: HalfNum, t: number): Why<'us' | 'opp'> | undefined {
  if(!cameraLook || !state.camera.attack) return undefined;
  const at: number[] = [];
  for(let s = t + LOOK_FROM; s <= t + LOOK_TO; s += 0.5){ const f = cameraLook(s); if(f != null && isFinite(f)) at.push(f); }
  if(at.length < 4) return undefined;
  const f = at.reduce((a, b) => a + b, 0) / at.length;
  // 0 at the line we attack, 1 at the one we defend (maps' attack-up).
  const left = attacksLeft(state.camera.attack === 'left', half);
  const up = left ? f : 1 - f;
  const value = up < LOOK_EDGE ? 'us' : up > 1 - LOOK_EDGE ? 'opp' : undefined;
  if(!value) return undefined;
  // Said in full, so a wrong side can be traced: the half it was read in is the usual culprit.
  const cam = f < 0.5 ? 'left' : 'right';
  const noH2 = half === 1 && !marksIn(2).some(m => m.kind === 'period' && m.value === 'start');
  return {value, why: 'the camera faced its '+cam+' end, the end we '+(value === 'us' ? 'attack' : 'defend')+' in H'+half
    +' (we attack camera-'+(left ? 'left' : 'right')+')'+(noH2 ? '; no H2 start is marked, so every marker counts as H1' : '')};
}
/** Whose a Veo try or conversion was, and why: the end the camera faced
    at the marker, then at its try, else who had the ball before the try. */
function scoreSide(half: HalfNum, m: TrackMark, ext: TrackMark[]): Why<'us' | 'opp'> | undefined {
  const tr = m.label === 'Try' ? m : ext.filter(x => x.label === 'Try' && x.t < m.t && m.t - x.t < 300).pop();
  const here = cameraSide(half, m.t);
  if(here) return here;
  if(!tr) return undefined;
  const atTry = tr !== m ? cameraSide(half, tr.t) : undefined;
  if(atTry) return {value: atTry.value, why: 'at its try, '+atTry.why};
  const p = lastPoss(half, tr.t);
  return p && {value: p, why: (p === 'us' ? 'we' : 'they')+' had the ball before the try (Trace\'s clicks; the camera didn\'t clearly face one end)'};
}
/** Why a Veo try or conversion has the side it was suggested with (its marker, `from`). */
function scoreWhy(e: TagEvent): string | undefined {
  if(e.type !== 'try' && e.type !== 'conversion') return undefined;
  const ext = marksIn(e.half).filter(isExternal), m = ext.find(x => x.id === e.auto?.from);
  return m && scoreSide(e.half, m, ext)?.why;
}
const made = (id: string, type: EventType, m: {half: HalfNum; time: string; t: number}, auto: Made['auto']): Made =>
  ({id, type, half: m.half, time: m.time, videoTime: m.t, auto});

/** Possession changing hands in open play: no stoppage, scrum, lineout
    or restart in between, and no kick (a kick changing hands isn't a
    turnover). A click for nobody's ball (a contest) is passed over. After
    a lineout or scrum with a confirmed winner, clicks for the other side
    while it's still on (the throw, the feed) are the set piece's, not a
    turnover: the ball is the winner's from their first click. */
const SET_PIECE_FOR = 20; // seconds a set piece can take before its winner's first click
function turnoverEvents(out: Made[]){
  for(const half of [1, 2] as HalfNum[]){
    let poss: 'us' | 'opp' | undefined, since = 0;
    let sp: {winner: 'us' | 'opp'; until: number} | null = null;
    for(const m of marksIn(half)){
      if(isDead(m) || (m.kind === 'ball' && m.value === 'live')){
        poss = undefined;
        const w = setPieceWinner(m);
        sp = w ? {winner: w, until: m.t + SET_PIECE_FOR} : null;
        continue;
      }
      if(m.kind !== 'zone') continue;
      if(sp && m.t <= sp.until){
        if(m.poss !== sp.winner) continue;
        sp = null;
      } else sp = null;
      if(m.how){ poss = m.how === 'kickOff' ? undefined : m.poss; since = m.t; continue; }
      if(!m.poss) continue;
      if(poss && m.poss !== poss && m.tv !== 'no' && !isExternal(m)
        && !taggedNear(['kick', 'kickOff'], half, since - 1, m.t + 1) && !taggedNear(['turnover'], half, m.t - 5, m.t + 5)){
        out.push(made('auto-to-'+m.id, 'turnover', m, {outcome: winnerOutcome('turnover', m.poss), from: m.id}));
      }
      poss = m.poss; since = m.t;
    }
  }
}

/** Into their 22 with our ball, or ours with theirs, carried or kicked
    (`via`). Our kicked entry is our kick's own outcome, so it isn't made
    again here; theirs is, as their kicks have no entry outcome counted. */
function entryEvents(out: Made[]){
  for(const half of [1, 2] as HalfNum[]){
    for(const x of trackedEntries(half)){
      if(x.via === 'kick' && x.side === 'us') continue;
      if(real().some(e => e.type === 'entry22' && e.half === half && attrOf(e, 'side') === x.side
        && Math.abs((eventSeconds(e) ?? -1e9) - x.t) <= 10)) continue;
      out.push(made('auto-e22-'+x.m.id, 'entry22', x.m, {attrs: {side: x.side, via: x.via}, from: x.m.id}));
    }
  }
}

/** A scrum with nothing tagged for it (no penalty, free kick or handling
    error at the whistle, nor a knock-on played for advantage): a knock-on
    by the side that had the ball before the whistle. */

/** Veo's lineouts, scrums, tries and conversions, as events. Set pieces
    carry the best guess at the throw or feed and who won it; a try or
    conversion is whoever's end the camera faced (cameraSide), else whoever
    had the ball before the try.
    Each names its marker (`from`): the marker and its suggestion are one
    decision, taken or rejected wherever either is (tagging.ts settleSource). */
function veoEvents(out: Made[]){
  for(const half of [1, 2] as HalfNum[]){
    const ext = marksIn(half).filter(isExternal);
    for(const m of ext){
      // By Veo's own time, so a marker moved in Confirm keeps its event.
      const at = half+'-'+Math.round(m.veoT ?? m.t);
      if(m.id.startsWith('veo-lo-') || m.id.startsWith('veo-sc-')){
        const lo = m.id.startsWith('veo-lo-'), type: EventType = lo ? 'lineout' : 'scrum';
        if(taggedNear([type], half, m.t - 8, m.t + 8)) continue;
        const e = made('auto-'+(lo ? 'lo' : 'sc')+'-'+at, type, m, {from: m.id});
        // The throw or feed as already chosen on it, for the winner's guess.
        const g = setPieceGuess({...e, attrs: state.events.find(x => x.id === e.id)?.attrs});
        if(g.winner) e.auto.outcome = winnerOutcome(type, g.winner);
        if(g.team) e.auto.attrs = {[putInKey(type)!]: g.team};
        out.push(e);
      } else if(m.label === 'Try' || m.label === 'Conversion'){
        const side = scoreSide(half, m, ext)?.value;
        if(!side) continue;
        if(m.label === 'Try'){
          if(taggedNear(['try'], half, m.t - 90, m.t + 90)) continue;
          out.push(made('auto-try-'+at, 'try', m, {from: m.id, attrs: {side}}));
        } else {
          if(taggedNear(['conversion'], half, m.t - 90, m.t + 90)) continue;
          // Veo marks the kick, not whether it went over: made is the guess.
          out.push(made('auto-conv-'+at, 'conversion', m, {from: m.id, outcome: 'made', attrs: {side}}));
        }
      }
    }
  }
}

/* ---- Events made for real ----
   Not suggestions: events for an answer later, counted once answered.
   Made once, under an id fixed by their source (so devices on a shared
   match make the same one, and one removed is dismissed and stays out),
   and never changed or removed by the rules afterwards. */

/** A conversion attempt for each of our tries, and a penalty attempt for
    each of our penalties taken as a shot, for Locate. Timed at Veo's
    conversion marker when there is one, else a little after. */
function goalKickEvents(out: TagEvent[]){
  const linked = new Set(state.events.filter(e => e.type === 'goalKick' && e.link).map(e => e.link));
  for(const e of state.events){
    const kind = e.type === 'try' && attrOf(e, 'side') === 'us' ? 'conversion'
      : e.type === 'penalty' && attrOf(e, 'side') === 'opp' && ['shot', 'shotMissed'].includes(e.attrs?.option ?? e.auto?.attrs?.option ?? '') ? 'penalty' : '';
    const t = eventSeconds(e);
    if(!kind || linked.has(e.id) || t === null || isSuggested(e)) continue;
    const veo = marksIn(e.half).find(m => isExternal(m) && m.label === 'Conversion' && m.t > t && m.t - t < 240);
    const at = veo?.t ?? t + (kind === 'conversion' ? 60 : 30);
    // A shot known to have missed comes already answered.
    const missed = (e.attrs?.option ?? e.auto?.attrs?.option) === 'shotMissed';
    out.push({id: ('auto-gk-'+e.id).slice(0, 64), type: 'goalKick', half: e.half, time: veo?.time ?? e.time, videoTime: missed ? t + 2 : at,
      attrs: {kind}, link: e.id, ...(missed ? {outcome: 'missed'} : {})});
  }
}

interface RealRule { id: string; why: string; make: (out: TagEvent[]) => void }
const REAL: RealRule[] = [
  {id: 'goalKick', why: 'a conversion after our try, or our penalty kicked at goal', make: goalKickEvents},
];

function realEvents(): number {
  let n = 0;
  for(const r of REAL){
    const out: TagEvent[] = [];
    r.make(out);
    for(const w of out){
      if(state.dismissed.includes(w.id) || state.events.some(e => e.id === w.id)) continue;
      logChange('real', w.id, null, w);
      state.events.push(w);
      putEvent(w);
      n++;
    }
  }
  return n;
}

/* ---- The rules ----
   Every suggestion comes from one rule here, named on it (`auto.rule`) so
   Review can say why. A fill rule guesses answers on an event that was
   tagged (filling only blanks); a make rule makes events. Both are kept in
   line with Track and Veo on every run: a suggestion follows its evidence
   while it's still a suggestion, and goes when the evidence does. One
   that's taken stays; one that's rejected (state.dismissed) isn't made
   again. A type takes the first fill rule that applies. */

interface FillRule { id: string; why: string; applies: (e: TagEvent) => boolean; guess: (e: TagEvent) => Guess | null }
interface MakeRule { id: string; why: string; make: (out: Made[]) => void }

const FILL: FillRule[] = [
  {id: 'setPiece', why: 'the throw or feed from the whistle, won by whoever had the ball next, else whoever put it in',
    applies: e => isSetPiece(e.type) && !e.outcome, guess: setPiece},
  {id: 'kick', why: 'where the ball was next, and whose',
    applies: e => e.type === 'kick' && !e.outcome && e.attrs?.by !== 'opp', guess: kick},
  {id: 'penaltyOption', why: 'how play restarted after the whistle, and by whom',
    applies: e => (e.type === 'penalty' || e.type === 'freeKick') && (!e.attrs?.option || !e.attrs?.side), guess: penaltyOption},
];

const MAKE: MakeRule[] = [
  {id: 'turnover', why: 'possession changed hands in open play', make: turnoverEvents},
  {id: 'entry', why: 'carried into the 22 (Track)', make: entryEvents},
  {id: 'veo', why: 'Veo\'s marker; a score\'s side from the end the camera faced, else who had the ball', make: veoEvents},
];

/** Why it was suggested: its rule's reason. */
export function suggestionReason(e: TagEvent): string {
  const r = e.auto?.rule && [...FILL, ...MAKE].find(x => x.id === e.auto!.rule);
  // A Veo score says which evidence gave its side.
  const own = r && r.id === 'veo' ? scoreWhy(e) : undefined;
  return own ? 'Veo\'s marker; '+own : r ? r.why : 'from Track';
}
export const suggestionWhy = (e: TagEvent) => 'Suggested: '+suggestionReason(e);

/* A fill suggestion rejected on an event, so it isn't made again. Kept in
   state.dismissed with the app-made events taken out. */
const fillKey = (rule: string, id: string) => 'no-'+rule+'-'+id;
export function rejectSuggestion(e: TagEvent){
  if(!e.auto) return;
  if(e.auto.rule && !e.auto.from){
    const k = fillKey(e.auto.rule, e.id);
    if(validId(k) && !state.dismissed.includes(k)){ state.dismissed.push(k); pushDismissed(); }
  }
  delete e.auto;
  patchEvent(e.id, {auto: null});
}

/* Whether two suggestions say the same, whatever order their keys are in:
   one back from Firestore (or a file) has been through the sanitiser, which
   builds its keys in its own order. Comparing the text as it stands made a
   synced suggestion look changed on every snapshot, so it was written again
   without end. */
const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon((v as Record<string, unknown>)[k])])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));

/** What the last run of the rules changed, and from what: logged if they
    keep changing things (ext/content.ts), to find the rule at fault. */
export const suggestLog: string[] = [];
const logChange = (what: string, id: string, from: unknown, to: unknown) =>
  suggestLog.push(what+' '+id+': '+JSON.stringify(canon(from ?? null))+' → '+JSON.stringify(canon(to ?? null)));

/** Bring the fill suggestions into line. A suggestion with no rule (the
    set-piece box's Later, an older build's) is left as it is. */
function fillEvents(): number {
  let n = 0;
  for(const e of state.events){
    if(isSuggested(e) || (e.auto && !e.auto.rule)) continue;
    const r = FILL.find(x => x.applies(e));
    const g = r && !state.dismissed.includes(fillKey(r.id, e.id)) ? blanks(e, r.guess(e)) : null;
    const want = g && r ? {...g, rule: r.id} : null;
    if(same(want, e.auto)) continue;
    logChange('fill', e.id, e.auto, want);
    if(want) e.auto = want; else delete e.auto;
    patchEvent(e.id, {auto: want});
    n++;
  }
  return n;
}

/** Bring the app-made events into line with Track and Veo. Returns how
    many were made or changed. */
function makeEvents(): number {
  const want: Made[] = [];
  for(const r of MAKE){
    const out: Made[] = [];
    r.make(out);
    for(const w of out) w.auto.rule = r.id;
    want.push(...out);
  }
  const ids = new Set(want.map(w => w.id));
  /* With none of Veo's markers read (not drawn yet, or the tab hidden), a
     suggestion made from them is unknown, not gone: removing it would take
     it from everyone on the club's match. */
  const veoKnown = state.external.some(isExternal);
  const VEO_RULES = ['veo'];
  let n = 0;
  for(const e of state.events.filter(e => e.id.startsWith('auto-') && isSuggested(e) && !ids.has(e.id)
    && (veoKnown || !VEO_RULES.includes(e.auto?.rule ?? '')))){
    state.events = state.events.filter(x => x !== e);
    logChange('remove', e.id, e.auto, null);
    deleteEvent(e.id);
    n++;
  }
  for(const w of want){
    if(state.dismissed.includes(w.id)) continue;
    const have = state.events.find(e => e.id === w.id);
    if(have){
      // Still a suggestion: it follows Track as it's corrected, but a time
      // moved by hand stays where it was put.
      if(have.auto?.moved) Object.assign(w, {auto: {...w.auto, moved: true}, videoTime: have.videoTime, time: have.time, half: have.half});
      if(isSuggested(have) && (!same(have.auto, w.auto) || have.videoTime !== w.videoTime || have.time !== w.time)){
        logChange('follow', have.id, {auto: have.auto, videoTime: have.videoTime, time: have.time}, {auto: w.auto, videoTime: w.videoTime, time: w.time});
        Object.assign(have, {auto: w.auto, videoTime: w.videoTime, time: w.time, half: w.half});
        patchEvent(have.id, {auto: w.auto, videoTime: w.videoTime, time: w.time, half: w.half});
        n++;
      }
      continue;
    }
    // A turnover suggested by an earlier build, under a random id.
    if(w.auto.rule !== 'veo' && state.events.some(e => e.type === w.type && e.auto?.from === w.auto.from)) continue;
    logChange('make', w.id, null, w.auto);
    state.events.push(w);
    putEvent(w);
    n++;
  }
  return n;
}

/** Run every rule over the match. Returns how many suggestions were made
    or changed. */
export function suggestFromTrack(): number {
  suggestLog.length = 0;
  // Fill rules read possession: none until Track has some.
  return (state.marks.some(m => m.kind === 'zone') ? fillEvents() : 0) + makeEvents() + realEvents();
}

export const hasSuggestion = (e: TagEvent) => !!e.auto;

/** Take a suggestion: it becomes the answer (and a Veo marker it was
    made from is taken with it). */
export function acceptSuggestion(e: TagEvent){
  if(!e.auto) return;
  settleSource(e, true);
  if(e.auto.outcome && !e.outcome) e.outcome = e.auto.outcome;
  if(e.auto.attrs) e.attrs = {...e.auto.attrs, ...e.attrs};
  delete e.auto;
  saveEdit(e);
  patchEvent(e.id, {auto: null});
}

export function acceptAll(): number {
  const list = state.events.filter(hasSuggestion);
  list.forEach(acceptSuggestion);
  return list.length;
}

