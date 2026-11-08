/* ---------------------------------------------------------------
   GUESSERS — pure functions from the evidence to a value and why
   Trace's clicks, Veo's markers and what's tagged, read for what they
   imply: why the ball went dead, who restarts, a set piece's put-in and
   winner, a kick's result, a penalty's option. The engines
   (src/engines) store their guesses as suggestions; the boxes show them
   with their reasons. Nothing here changes the match.
---------------------------------------------------------------- */

import { state } from './state';
import type { EventType, HalfNum, Stoppage, TagEvent, TrackMark } from './types';
import { DEAD_REASONS, STOPPAGE_KEYS, attrOf, def, isSuggested, putInKey, winnerOutcome, type Restart, isRejected } from './catalogue';
import { ZONES, contextAt, eventSeconds, marksIn, offenderAtAdvantage, restartOf, whistleEvent, whistleOf } from './track';
import type { Guess, Made } from './engines/types';

const AFTER = 15;   // seconds: the next click has to come within this
const NEAR = 3;     // seconds: an event this close to a whistle is that whistle

export const isDeadMark = (m: TrackMark) => (m.kind === 'ball' && m.value === 'dead') || m.kind === 'period';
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
    if(isDeadMark(m)) return null;
  }
  return null;
}

/** The dead-ball mark a moment belongs to: the latest whistle at or
    before t, while the ball is still dead. */
function deadMarkAt(half: HalfNum, t: number): TrackMark | null {
  if(contextAt(t, half).ball !== 'dead') return null;
  return marksIn(half).filter(m => m.t <= t && isDeadMark(m)).pop() ?? null;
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
  // An event that stops play (a try), tagged or suggested from Veo: its reason.
  for(const e of state.events){
    const t = eventSeconds(e), k = def(e.type).stops && STOPPAGE_KEYS.find(r => DEAD_REASONS[r].event === e.type);
    if(k && !isRejected(e) && e.half === dead.half && t !== null && t >= dead.t - NEAR && t <= end && !out.some(x => x.value === k))
      out.push({value: k, why: (e.by === 'veo' ? 'Veo\'s ' : 'a ')+def(e.type).name.toLowerCase()+(isSuggested(e) ? ' (suggested)' : '')});
  }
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

/** A guess cut to what isn't answered already; null if that's nothing. */
export function blanks(e: TagEvent, g: Guess | null): Guess | null {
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
  const dead = deadMarkAt(e.half, t) ?? marksIn(e.half).filter(m => m.t <= t + NEAR && isDeadMark(m)).pop() ?? null;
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

/** A set piece's fill: its put-in and winner, as an outcome. */
export function setPieceFill(e: TagEvent): Guess | null {
  const {team, winner} = setPieceGuess(e);
  const key = putInKey(e.type), outcome = winner && winnerOutcome(e.type, winner);
  if(!outcome || !key) return null;
  return {outcome, attrs: team ? {[key]: team} : {}};
}

/** A kick from hand: where the ball was next, and whose. */
export function kickGuess(e: TagEvent): Guess | null {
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
export function penaltyOptionGuess(e: TagEvent): Guess | null {
  // The whistle it was for, though it was tagged when advantage began.
  const dead = whistleOf(e);
  const at = e.attrs?.offenceAt === 'advantage' ? offenderAtAdvantage(e) : undefined;
  if(!dead) return at ? {attrs: {side: at}} : null;
  const restart = restartAfter(dead);
  const end = restart?.t ?? Infinity;
  // A kick at goal before the restart (a conversion, its type's `deadKick`: Veo marks a penalty shot as one).
  const shot = state.events.some(k => def(k.type).deadKick && !isRejected(k) && k.half === e.half && k.videoTime != null && k.videoTime > dead.t && k.videoTime <= end);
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

/* ---- What the engines share ---- */

/** A suggested event at a mark's (or marker's) moment. */
export const made = (id: string, type: EventType, m: {half: HalfNum; time: string; t: number}, auto: Made['auto']): Made =>
  ({id, type, half: m.half, time: m.time, videoTime: m.t, auto});
/** The events that count: not suggestions (nor rejected ones). */
export const real = () => state.events.filter(e => !isSuggested(e));
/** One of these types is tagged (or taken) in this window: no suggestion is wanted for it. */
export const taggedNear = (types: string[], half: HalfNum, from: number, to: number) =>
  real().some(e => e.half === half && types.includes(e.type) && (eventSeconds(e) ?? -1e9) >= from && (eventSeconds(e) ?? 1e9) <= to);
/** Whose ball it was last, by the clicks up to t. */
export const lastPoss = (half: HalfNum, t: number) => marksIn(half).filter(m => m.kind === 'zone' && m.poss && m.t <= t).pop()?.poss;
