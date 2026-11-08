/* ---------------------------------------------------------------
   RUGBY'S SUGGESTION RULES — worked out from Track (Pass 1)
   Who had the ball before and after a moment says a lot: the side that
   threw into a lineout and the side with the ball after it; the feed at a
   scrum; where a kick put the ball; a change of possession in open play.
   These are offered as suggestions (event.auto) to confirm in Review;
   stats ignore them until accepted. Each rule only suggests when the
   evidence is clean: a click soon after, and no new stoppage first.
   The engine that runs them is infer.ts; what they read, evidence.ts.
---------------------------------------------------------------- */

import { state } from '../../state';
import type { EventType, HalfNum, Stoppage, TagEvent, TrackMark } from '../../types';
import { DEAD_REASONS, STOPPAGE_KEYS, attrOf, def, isSetPiece, isSuggested, putInKey, winnerOutcome, type Restart } from '../../catalogue';
import { contextAt, eventSeconds, isExternal, marksIn, offenderAtAdvantage, restartOf, setPieceWinner, trackedEntries, whistleOf } from '../../track';
import {
  NEAR, cameraSide, deadMarkAt, eventAtWhistle, isDead, lastPoss, made, nextPosition, other, real, restartAfter, taggedNear, up,
  type FillRule, type Guess, type Made, type MakeRule, type RealRule, type SportRules, type Why,
} from '../../evidence';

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

const REAL: RealRule[] = [
  {id: 'goalKick', why: 'a conversion after our try, or our penalty kicked at goal', make: goalKickEvents},
];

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
  {id: 'veo', why: 'Veo\'s marker; a score\'s side from the end the camera faced, else who had the ball', make: veoEvents, fromVeo: true,
    // A Veo score says which evidence gave its side.
    reason: e => { const w = scoreWhy(e); return w ? 'Veo\'s marker; '+w : undefined; }},
];

/** Rugby's rules, as the engine (infer.ts) runs them. */
export const rugbyRules: SportRules<Stoppage> = {fill: FILL, make: MAKE, real: REAL, deadReasons};
