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
import { attrOf, def, isSuggested } from './catalogue';
import { ZONES, contextAt, eventSeconds, isExternal, marksIn, trackedEntries } from './track';
import { saveEdit } from './tagging';
import { deleteEvent, patchEvent, putEvent } from './sync/sync';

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

/** Why the ball went dead, for its label: what was tagged at the whistle,
    else a Veo try in the spell, else how play restarted. */
export function inferStoppage(dead: TrackMark): string {
  const ev = eventAtWhistle(dead);
  if(ev) return ev.type === 'penalty' ? 'penalty' : ev.type === 'freeKick' ? 'free kick' : 'knock-on';
  const restart = restartAfter(dead);
  const end = restart?.t ?? Infinity;
  if(marksIn(dead.half).some(m => isExternal(m) && m.label === 'Try' && m.t >= dead.t - NEAR && m.t <= end)) return 'try';
  if(restart?.how === 'throw' || restart?.how === 'quickThrow') return 'touch';
  if(restart?.how === 'feed') return 'scrum';
  return '';
}

/** Who restarts after a dead spell: the side awarded the penalty or free
    kick (once known), else the side that didn't have the ball. */
const ADVANTAGE = 30; // seconds: a knock-on this long before the whistle may be what it came back for

function restartingTeam(dead: TrackMark, setPiece?: 'scrum' | 'lineout'): 'us' | 'opp' | undefined {
  const ev = eventAtWhistle(dead);
  const side = ev?.type === 'handlingError' ? attrOf(ev, 'side') : ev && !ev.needs?.includes('side') ? ev.attrs?.side : undefined;
  if(ev && side) return other(side as 'us' | 'opp');
  // Advantage: play went on after a knock-on, then came back for the
  // scrum. The side with the ball at the whistle may be the other one.
  if(setPiece === 'scrum'){
    const ko = state.events.filter(e => e.type === 'handlingError' && e.half === dead.half
      && (eventSeconds(e) ?? 1e9) <= dead.t + NEAR && dead.t - (eventSeconds(e) ?? -1e9) <= ADVANTAGE).pop();
    if(ko) return other(attrOf(ko, 'side') as 'us' | 'opp');
  }
  const poss = contextAt(dead.t - 0.01, dead.half).poss;
  return poss ? other(poss) : undefined;
}

function suggest(e: TagEvent, auto: {outcome?: string; attrs?: Record<string, string>}){
  // Only what isn't answered already.
  const d = def(e.type);
  const out: NonNullable<TagEvent['auto']> = {};
  if(auto.outcome && !e.outcome && d.outcomes.some(o => o.key === auto.outcome)) out.outcome = auto.outcome;
  for(const [k, v] of Object.entries(auto.attrs ?? {})) if(!e.attrs?.[k]) (out.attrs ??= {})[k] = v;
  if(!out.outcome && !out.attrs) return false;
  e.auto = out;
  patchEvent(e.id, {auto: out});
  return true;
}

/** Set pieces: who threw or fed, and who had the ball after. Won and lost
    are ours: a lineout won on their throw is a steal. */
/** A set piece's best guess: who threw or fed (the side awarded it,
    else the side that didn't knock on, else the side without the ball at
    the whistle) and who had the ball at the next click. For confirming as
    it's tagged (pass 2) and for Review's suggestions. */
export function setPieceGuess(e: TagEvent): {team?: 'us' | 'opp'; winner?: 'us' | 'opp'} {
  const t = eventSeconds(e);
  if(t === null) return {};
  const dead = deadMarkAt(e.half, t) ?? marksIn(e.half).filter(m => m.t <= t + NEAR && isDead(m)).pop() ?? null;
  const team = dead ? restartingTeam(dead, e.type === 'scrum' ? 'scrum' : 'lineout') : undefined;
  const winner = nextPosition(e.half, t)?.poss;
  return {team, winner};
}

function setPiece(e: TagEvent, key: 'throw' | 'feed'): boolean {
  const {team, winner} = setPieceGuess(e);
  if(!winner) return false;
  return suggest(e, {outcome: winner === 'us' ? 'won' : 'lost', attrs: team ? {[key]: team} : {}});
}

/** A kick from hand: where the ball was next, and whose. */
function kick(e: TagEvent): boolean {
  const t = eventSeconds(e);
  if(t === null) return false;
  const before = contextAt(t, e.half);
  const after = nextPosition(e.half, t, 25);
  if(!after?.poss || !before.zone) return false;
  const gained = up(after.value) < up(before.zone);
  const outcome = after.value === 'opp22' && before.zone !== 'opp22' && after.poss === 'us' ? 'entry22'
    : after.poss === 'us' ? 'ballRetained'
    : gained ? 'territorialGain'
    : 'none';
  return suggest(e, {outcome});
}

/** A penalty's option, from how play restarted: a lineout means it went
    to touch, a scrum a scrum, a Veo conversion a shot, a quick click a tap. */
function penaltyOption(e: TagEvent): boolean {
  if(e.attrs?.option) return false;
  const t = eventSeconds(e);
  if(t === null) return false;
  const dead = marksIn(e.half).find(m => isDead(m) && Math.abs(m.t - t) <= NEAR);
  if(!dead) return false;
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
  return option ? suggest(e, {attrs: {option}}) : false;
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
        out.push(made('auto-to-'+m.id, 'turnover', m, {outcome: m.poss === 'us' ? 'won' : 'lost', from: m.id}));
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
        const lo = m.id.startsWith('veo-lo-'), type = lo ? 'lineout' : 'scrum';
        if(taggedNear([type], half, m.t - 8, m.t + 8)) continue;
        const e = made('auto-'+(lo ? 'lo' : 'sc')+'-'+at, type, m, {from: 'veo'});
        const g = setPieceGuess(e);
        if(g.winner) e.auto.outcome = g.winner === 'us' ? 'won' : 'lost';
        if(g.team) e.auto.attrs = {[lo ? 'throw' : 'feed']: g.team};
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

/** Bring the app-made events into line with Track and Veo. Returns how
    many were made or changed. */
function makeEvents(): number {
  const want: Made[] = [];
  turnoverEvents(want);
  entryEvents(want);
  knockOnEvents(want);
  veoEvents(want);
  const ids = new Set(want.map(w => w.id));
  let n = 0;
  for(const e of state.events.filter(e => e.id.startsWith('auto-') && isSuggested(e) && !ids.has(e.id))){
    state.events = state.events.filter(x => x !== e);
    deleteEvent(e.id);
    n++;
  }
  for(const w of want){
    if(state.dismissed.includes(w.id)) continue;
    const have = state.events.find(e => e.id === w.id);
    if(have){
      // Still a suggestion: it follows Track as it's corrected.
      if(isSuggested(have) && (JSON.stringify(have.auto) !== JSON.stringify(w.auto) || have.videoTime !== w.videoTime || have.time !== w.time)){
        Object.assign(have, {auto: w.auto, videoTime: w.videoTime, time: w.time, half: w.half});
        patchEvent(have.id, {auto: w.auto, videoTime: w.videoTime, time: w.time, half: w.half});
        n++;
      }
      continue;
    }
    // A turnover suggested by an earlier build, under a random id.
    if(w.auto.from !== 'veo' && state.events.some(e => e.type === w.type && e.auto?.from === w.auto.from)) continue;
    state.events.push(w);
    putEvent(w);
    n++;
  }
  return n;
}

/** Run every rule over the match. Returns how many suggestions were made
    or changed. */
export function suggestFromTrack(): number {
  let n = 0;
  if(state.marks.some(m => m.kind === 'zone')) for(const e of state.events){
    if(e.auto) continue;
    if(e.type === 'lineout' && !e.outcome) n += +setPiece(e, 'throw');
    else if(e.type === 'scrum' && !e.outcome) n += +setPiece(e, 'feed');
    else if(e.type === 'kick' && !e.outcome && e.attrs?.by !== 'opp') n += +kick(e);
    else if(e.type === 'penalty') n += +penaltyOption(e);
  }
  return n + makeEvents();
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

