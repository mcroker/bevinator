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
import type { EventType, HalfNum, TagEvent, TrackMark } from './types';
import { attrOf, def, isSetPiece, isSuggested, putInKey, winnerOutcome } from './catalogue';
import { ZONES, contextAt, eventSeconds, isExternal, marksIn, trackedEntries } from './track';
import { saveEdit } from './tagging';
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

/** A Pass 2 event at a whistle: a penalty, free kick or handling error. */
function eventAtWhistle(dead: TrackMark): TagEvent | undefined {
  return state.events.find(e => e.half === dead.half && ['penalty', 'freeKick', 'handlingError'].includes(e.type)
    && Math.abs((eventSeconds(e) ?? -1e9) - dead.t) <= NEAR);
}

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

/** Why the ball went dead: what was tagged at the whistle, else a Veo try
    in the spell, else how play restarted. */
export function stoppageGuess(dead: TrackMark): Why<string> | null {
  const ev = eventAtWhistle(dead);
  if(ev) return {value: ev.type === 'penalty' ? 'penalty' : ev.type === 'freeKick' ? 'free kick' : 'knock-on', why: 'tagged at the whistle'};
  const restart = restartAfter(dead);
  const end = restart?.t ?? Infinity;
  if(marksIn(dead.half).some(m => isExternal(m) && m.label === 'Try' && m.t >= dead.t - NEAR && m.t <= end)) return {value: 'try', why: 'Veo\'s try'};
  if(restart?.how === 'throw' || restart?.how === 'quickThrow') return {value: 'touch', why: 'play restarted with a lineout'};
  if(restart?.how === 'feed') return {value: 'scrum', why: 'play restarted with a scrum'};
  return null;
}
/** The same, for a dead ball's label. */
export const inferStoppage = (dead: TrackMark): string => stoppageGuess(dead)?.value ?? '';

/** Who restarts after a dead spell: the side awarded the penalty or free
    kick (once known), else the side that didn't have the ball. */
const ADVANTAGE = 30; // seconds: a knock-on this long before the whistle may be what it came back for

function restartingTeam(dead: TrackMark, setPiece?: 'scrum' | 'lineout'): Why<'us' | 'opp'> | undefined {
  const ev = eventAtWhistle(dead);
  const side = ev?.type === 'handlingError' ? attrOf(ev, 'side') : ev && !ev.needs?.includes('side') ? ev.attrs?.side : undefined;
  if(ev && side) return {value: other(side as 'us' | 'opp'),
    why: ev.type === 'handlingError' ? 'the other side knocked on' : 'awarded the '+(ev.type === 'penalty' ? 'penalty' : 'free kick')};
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
  const winner = nextPosition(e.half, t)?.poss;
  const side = (s: 'us' | 'opp') => s === 'us' ? 'ours' : 'theirs';
  const why = [team && def(e.type).attrs.find(a => a.key === putInKey(e.type))?.name+' '+side(team.value)+', '+team.why,
    winner && 'won by '+(winner === 'us' ? 'us' : 'them')+', with the ball next'].filter(Boolean).join(' · ');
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

/** A penalty's option, from how play restarted: a lineout means it went
    to touch, a scrum a scrum, a Veo conversion a shot, a quick click a tap. */
function penaltyOption(e: TagEvent): Guess | null {
  const t = eventSeconds(e);
  if(t === null) return null;
  const dead = marksIn(e.half).find(m => isDead(m) && Math.abs(m.t - t) <= NEAR);
  if(!dead) return null;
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
  return option ? {attrs: {option}} : null;
}

/* ---- Events the app makes ----
   From Track: turnovers, 22m entries, and the knock-on a scrum was for.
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
const made = (id: string, type: EventType, m: {half: HalfNum; time: string; t: number}, auto: Made['auto']): Made =>
  ({id, type, half: m.half, time: m.time, videoTime: m.t, auto});

/** Possession changing hands in open play: no stoppage, scrum, lineout
    or restart in between, and no kick (a kick changing hands isn't a
    turnover). A click for nobody's ball (a contest) is passed over. */
function turnoverEvents(out: Made[]){
  for(const half of [1, 2] as HalfNum[]){
    let poss: 'us' | 'opp' | undefined, since = 0;
    for(const m of marksIn(half)){
      if(isDead(m) || (m.kind === 'ball' && m.value === 'live')){ poss = undefined; continue; }
      if(m.kind !== 'zone') continue;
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

/** Into their 22 with our ball, or ours with theirs, carried in (a kicked
    entry is the kick's own outcome). */
function entryEvents(out: Made[]){
  for(const half of [1, 2] as HalfNum[]){
    for(const x of trackedEntries(half)){
      if(x.via === 'kick') continue;
      const type = x.side === 'us' ? 'entry22Carry' : 'oppEntry22';
      if(taggedNear([type], half, x.t - 10, x.t + 10)) continue;
      out.push(made('auto-e22-'+x.m.id, type, x.m, {from: x.m.id}));
    }
  }
}

/** A scrum with nothing tagged for it (no penalty, free kick or handling
    error at the whistle, nor a knock-on played for advantage): a knock-on
    by the side that had the ball before the whistle. */
function knockOnEvents(out: Made[]){
  for(const half of [1, 2] as HalfNum[]){
    const ms = marksIn(half);
    const scrums = [...ms.filter(m => m.how === 'feed').map(m => m.t),
      ...real().filter(e => e.type === 'scrum' && e.half === half).map(eventSeconds).filter((t): t is number => t !== null)].sort((a, b) => a - b);
    const done = new Set<string>();
    for(const s of scrums){
      const dead = ms.filter(m => m.kind === 'ball' && m.value === 'dead' && m.t <= s + NEAR).pop();
      if(!dead || done.has(dead.id) || s - dead.t > 120) continue;
      done.add(dead.id);
      if(ms.some(m => m.kind === 'zone' && m.t > dead.t && m.t < s - NEAR)) continue; // play went on: not this whistle's scrum
      // Its own reason (a scrum option after touch, a penalty…), or tagged already.
      if(dead.reason && dead.reason !== 'other') continue;
      if(taggedNear(['penalty', 'freeKick'], half, dead.t - NEAR, dead.t + NEAR) || taggedNear(['handlingError'], half, dead.t - ADVANTAGE, dead.t + NEAR)) continue;
      const side = lastPoss(half, dead.t);
      if(!side) continue;
      out.push(made('auto-ko-'+dead.id, 'handlingError', dead, {attrs: {side, kind: 'knockOn'}, from: dead.id}));
    }
  }
}

/** Veo's lineouts, scrums, tries and conversions, as events. Set pieces
    carry the best guess at the throw or feed and who won it; a try is
    whoever had the ball, a conversion whoever scored the try before it. */
function veoEvents(out: Made[]){
  for(const half of [1, 2] as HalfNum[]){
    const ext = marksIn(half).filter(isExternal);
    for(const m of ext){
      const at = half+'-'+Math.round(m.t);
      if(m.id.startsWith('veo-lo-') || m.id.startsWith('veo-sc-')){
        const lo = m.id.startsWith('veo-lo-'), type: EventType = lo ? 'lineout' : 'scrum';
        if(taggedNear([type], half, m.t - 8, m.t + 8)) continue;
        const e = made('auto-'+(lo ? 'lo' : 'sc')+'-'+at, type, m, {from: 'veo'});
        const g = setPieceGuess(e);
        if(g.winner) e.auto.outcome = winnerOutcome(type, g.winner);
        if(g.team) e.auto.attrs = {[putInKey(type)!]: g.team};
        out.push(e);
      } else if(m.label === 'Try' || m.label === 'Conversion'){
        const tr = m.label === 'Try' ? m : ext.filter(x => x.label === 'Try' && x.t < m.t && m.t - x.t < 300).pop();
        const side = tr && lastPoss(half, tr.t);
        if(!side) continue;
        const types: EventType[] = m.label === 'Try' ? ['ourTry', 'oppTry'] : ['ourConv', 'oppConv'];
        if(taggedNear(types, half, m.t - 90, m.t + 90)) continue;
        out.push(made('auto-'+(m.label === 'Try' ? 'try' : 'conv')+'-'+at, types[side === 'us' ? 0 : 1], m, {from: 'veo'}));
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
    const kind = e.type === 'ourTry' ? 'conversion'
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
  {id: 'setPiece', why: 'the throw or feed from the whistle, won by whoever had the ball next',
    applies: e => isSetPiece(e.type) && !e.outcome, guess: setPiece},
  {id: 'kick', why: 'where the ball was next, and whose',
    applies: e => e.type === 'kick' && !e.outcome && e.attrs?.by !== 'opp', guess: kick},
  {id: 'penaltyOption', why: 'how play restarted after the whistle',
    applies: e => e.type === 'penalty' && !e.attrs?.option, guess: penaltyOption},
];

const MAKE: MakeRule[] = [
  {id: 'turnover', why: 'possession changed hands in open play', make: turnoverEvents},
  {id: 'entry', why: 'carried into the 22 (Track)', make: entryEvents},
  {id: 'knockOn', why: 'a scrum with nothing tagged for it: a knock-on by the side with the ball', make: knockOnEvents},
  {id: 'veo', why: 'Veo\'s marker', make: veoEvents},
];

/** Why it was suggested: its rule's reason. */
export function suggestionReason(e: TagEvent): string {
  const r = e.auto?.rule && [...FILL, ...MAKE].find(x => x.id === e.auto!.rule);
  return r ? r.why : 'from Track';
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
  const VEO_RULES = ['veo', 'knockOn'];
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
      // Still a suggestion: it follows Track as it's corrected.
      if(isSuggested(have) && (!same(have.auto, w.auto) || have.videoTime !== w.videoTime || have.time !== w.time)){
        logChange('follow', have.id, {auto: have.auto, videoTime: have.videoTime, time: have.time}, {auto: w.auto, videoTime: w.videoTime, time: w.time});
        Object.assign(have, {auto: w.auto, videoTime: w.videoTime, time: w.time, half: w.half});
        patchEvent(have.id, {auto: w.auto, videoTime: w.videoTime, time: w.time, half: w.half});
        n++;
      }
      continue;
    }
    // A turnover suggested by an earlier build, under a random id.
    if(w.auto.from !== 'veo' && state.events.some(e => e.type === w.type && e.auto?.from === w.auto.from)) continue;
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

/** Take a suggestion: it becomes the answer. */
export function acceptSuggestion(e: TagEvent){
  if(!e.auto) return;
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

