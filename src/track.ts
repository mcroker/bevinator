/* ---------------------------------------------------------------
   TRACK — Pass 1
   The state of play over the match: where the ball is (four zones along
   the pitch, our attack up) and who has it, whether it is live or dead,
   and whether the clock is running. Each is kept as the points where it
   changes; everything between holds the last value. Events take their
   context from it, Review skips dead ball with it, and it gives
   ball-in-play, possession and territory.
---------------------------------------------------------------- */

import { changed, perVersion } from './store';
import { state } from './state';
import type { EventType, Half, PeriodNum, Stoppage, TagEvent, TrackMark, ZoneKey } from './types';
import { canSeek, currentSeconds, currentTime, currentVideoSeconds, timeLabelAt, videoHalf } from './clock';
import { newId } from './ids';
import { deleteMark, patchEvent, putMark } from './sync/sync';
import { removeEvent, saveEdit, tagPlay } from './tagging';
import { CENTRE_RESTART, DEAD_REASONS, RESTART_HOWS, STOPPAGE_KEYS, awardTypes, restartName, def, isSuggested, optionName, roleKey, winnerOf, type Restart, isRejected } from './catalogue';
import { copyMark, noteUndo, undoGroup } from './undo';
import { sport, type ZoneDef } from './sports';
import { endsSwapped, periodCount, periodNums, periodWords } from './periods';

/* Why the ball went dead, and what restarts it: the catalogue's
   DEAD_REASONS. A penalty, free kick or handling error is also an event:
   the whistle can come well after the offence when advantage is played. */
export const STOPPAGES = DEAD_REASONS;

/** The sport's zones along the pitch (its `zones`), from the end we attack. */
export const ZONES: ZoneDef[] = sport().zones;
export const zoneName = (k?: string) => ZONES.find(z => z.key === k)?.name ?? '';
export const zoneDef = (k?: string) => ZONES.find(z => z.key === k);

/** The zone a point on the map is in (portrait, our attack up). */
export function zoneAt(y: number): ZoneKey {
  return (ZONES.find(z => y < z.to) ?? ZONES[ZONES.length - 1]).key;
}

export interface Context {
  zone?: ZoneKey; poss?: 'us' | 'opp';
  loose?: boolean;         // a Ctrl-click said nobody has it (not merely unknown)
  ball: 'live' | 'dead';   // dead until kick-off is marked live
  clock: 'on' | 'off';     // running until marked stopped
}

/* Veo's markers, not stored with the match. They're evidence: the rules
   (infer.ts veoEvents) make the event each one stands for, a suggestion
   until Confirm takes it, and from then on everything reads the event.
   Only its "Half start" and "Half end" count in Trace's play themselves,
   being marks (period), not events (ids start "veo-"). */
export function setExternalMarks(ms: TrackMark[]){
  state.external = ms;
  changed();
}
export const isExternal = (m: TrackMark) => !!m.cue || m.id.startsWith('veo-');
/** A point of play made from an event (a try's dead ball, a set piece's restart): not a mark of Trace's. */
export const fromEvent = (m: TrackMark) => !!m.event;
/** A mark of Trace's own: stored, moved and removed as one. */
export const isOwnMark = (m: TrackMark) => !isExternal(m) && !fromEvent(m);

/* An event is one record, however it was made (tagged, or suggested from
   Veo or a rule): what it does to play is its type's in the catalogue
   (`stops`, `restarts`), as a point of Trace's play at its time. So a try
   tagged by hand is dead ball until the restart just as one from Veo's
   marker is, and a lineout restarts play, the ball its winner's once
   confirmed. Not marks of Trace's: lists leave them out (the event has its
   own row), and they can't be moved or removed as marks. */
function eventPoints(half: Half): TrackMark[] {
  const out: TrackMark[] = [];
  for(const e of state.events){
    if((half !== 'all' && e.half !== half) || isRejected(e)) continue;
    const d = def(e.type);
    if(!d?.stops && !d?.restarts) continue;
    const t = eventSeconds(e);
    if(t === null) continue;
    const at = {id: e.id, event: e.id, t, half: e.half, time: e.time};
    out.push(d.stops ? {...at, kind: 'ball', value: 'dead', label: d.name} : {...at, kind: 'ball', value: 'live', how: d.restarts});
  }
  return out;
}

/** The marks of play in a half (or both), in time order: Trace's, Veo's
    half starts and ends, and the points its events make (eventPoints). */
/* Trace's play, worked out once for a stretch of code that only reads it
   (the rules' guesses, a list's rows): every event's context read it
   afresh, sorted. Outside such a stretch it's worked out on each call, as
   code that changes the marks reads them straight after. Frozen while
   kept, so a caller changing it fails rather than corrupting the rest. */
let kept: Map<Half, readonly TrackMark[]> | null = null;
export function withTrackCache<T>(fn: () => T): T {
  if(kept) return fn();
  kept = new Map();
  try { return fn(); } finally { kept = null; }
}

export function marksIn(half: Half): TrackMark[] {
  const k = kept?.get(half);
  if(k) return k as TrackMark[];
  const out = marksInNow(half);
  kept?.set(half, Object.freeze(out));
  return out;
}

function marksInNow(half: Half): TrackMark[] {
  const all = [...state.marks, ...state.external.filter(m => m.kind === 'period'), ...eventPoints(half)]
    .filter(m => half === 'all' || m.half === half)
    .sort((a, b) => a.half - b.half || a.t - b.t);
  // Against a video, where positions are tracked the restart is always a
  // click on the ball; any bare "ball live" there is from an earlier build.
  const clicked = canSeek() ? new Set(all.filter(m => m.kind === 'zone').map(m => m.half)) : new Set<number>();
  const twin = twinStarts(all);
  return all.filter((m, i) => !(m.kind === 'ball' && m.value === 'live' && !m.how && clicked.has(m.half)) && !twin.has(m.id) && !redundant(all, i));
}
/** Trace's own marks and Veo's half markers, for a list: the points made
    from events are left out, as each event is its own row. */
export const listMarks = (half: Half) => marksIn(half).filter(m => !fromEvent(m));

/* A half started twice: Track's own (a click that came before Veo's marker
   had loaded, or before the marker's time) and Veo's. One start is kept.
   Track's stands when it's a little ahead of Veo's, since the click was
   already play and Veo's later start would wipe its possession. Otherwise
   Veo's stands. Rejecting Veo's brings Track's back. */
const TWIN = 30; // seconds
function twinStarts(all: TrackMark[]): Set<string> {
  const out = new Set<string>();
  for(const v of all){
    if(v.kind !== 'period' || v.value !== 'start' || !isExternal(v)) continue;
    for(const m of all){
      if(m.kind !== 'period' || m.value !== 'start' || isExternal(m) || m.half !== v.half) continue;
      out.add(m.t < v.t && v.t - m.t <= TWIN ? v.id : m.id);
    }
  }
  return out;
}

/* A position is the ball live and the clock running, so a separate "ball
   live" or "clock running" just before one says nothing more. An earlier
   build wrote them alongside each click; they're left out. The list is in
   time order, so only the next second's worth is looked at. */
function redundant(all: TrackMark[], i: number): boolean {
  const m = all[i];
  if(!((m.kind === 'ball' && m.value === 'live' && !m.how) || (m.kind === 'clock' && m.value === 'on'))) return false;
  for(let j = i + 1; j < all.length && all[j].half === m.half && all[j].t - m.t <= 1; j++){
    if(all[j].kind === 'zone') return true;
  }
  return false;
}

/** The mark behind what the Track band shows at t: whatever stopped the
    clock (yellow), else made the ball dead (grey), else the latest
    position (blue / red). */
export function colourCause(t: number, half: PeriodNum): string | null {
  let clockOff: TrackMark | null = null, dead: TrackMark | null = null, zone: TrackMark | null = null, start: TrackMark | null = null;
  for(const m of marksIn(half)){
    if(m.t > t) break;
    // A position is play on: it ends any dead ball or stopped clock.
    if(m.kind === 'zone'){ zone = m; dead = null; clockOff = null; }
    else if(m.kind === 'ball') dead = m.value === 'dead' ? m : null;
    else if(m.kind === 'clock') clockOff = m.value === 'off' ? m : null;
    else if(m.value === 'end'){ dead = m; clockOff = m; }
    else if(m.kind === 'period' && m.value === 'start'){ start = m; dead = null; clockOff = null; }
  }
  const c = contextAt(t, half);
  if(c.clock === 'off') return clockOff?.id ?? null;
  // Dead with nothing marking it: the half hasn't gone live since its start.
  if(c.ball === 'dead') return (dead ?? start)?.id ?? null;
  return zone?.id ?? null;
}

/** A set piece's restart (its event's point of play): whose ball not yet known. */
export const isSetPieceRestart = (m: TrackMark) => m.kind === 'ball' && m.value === 'live' && fromEvent(m) && putsIn(m.how);
/** A dead ball made from an event that stops play (a try's: eventPoints). */
const stopsPlay = (m: TrackMark) => { const e = fromEvent(m) && eventById(m.event); return !!e && !!def(e.type).stops; };
/** A restart that is a set piece's put-in (a throw, a feed). */
const putsIn = (how: string | undefined) => !!how && !!RESTART_HOWS[how]?.putIn;

/* An event by id, without a scan of every event: stepping through Trace's
   play looked up each mark's event, every mark, for every event's context
   (half a second on a long match). Each hit is checked against the list
   as it is now, so an event added, removed or replaced is never missed. */
let byId: {list: TagEvent[]; at: Map<string, number>} | null = null;
export function eventById(id: string | undefined): TagEvent | undefined {
  if(!id) return undefined;
  const list = state.events;
  for(let pass = 0; pass < 2; pass++){
    if(byId?.list !== list || pass){
      byId = {list, at: new Map(list.map((e, i) => [e.id, i]))};
    }
    const i = byId.at.get(id);
    if(i !== undefined && list[i]?.id === id) return list[i];
  }
  return undefined;
}

/** The set piece a restart is: the event it was made from. */
export const setPieceEventFor = (m: TrackMark): TagEvent | undefined =>
  isSetPieceRestart(m) ? eventById(m.event) : undefined;

/** A set piece given a penalty or free kick (its Awarded, PK / FK): the
    whistle has gone, so from its restart the ball is dead until the next
    click (the tap, or Trace's Kick and Restart for a kick at goal or to
    touch). As chosen, confirmed or not. */
export const awardedAt = (m: TrackMark) => isSetPieceRestart(m) && !!setPieceEventFor(m)?.attrs?.award;

/** Where the ball is after a set piece's restart: the zone where it was
    placed (Confirm's or Details' click), until the next click. */
export function setPieceZone(m: TrackMark): ZoneKey | undefined {
  if(!isSetPieceRestart(m)) return undefined;
  const p = setPieceEventFor(m)?.pos;
  return p ? zoneAt(p.y) : undefined;
}

/** Who came away with the ball from a set piece's restart, once someone
    has said so (confirmed, not a suggestion): Track's possession from then
    until the next click. A guess doesn't count, or a wrong one would
    colour everything after it. */
export function setPieceWinner(m: TrackMark): 'us' | 'opp' | undefined {
  if(!isSetPieceRestart(m)) return undefined;
  const e = setPieceEventFor(m);
  const w = e && !isSuggested(e) ? winnerOf(e.type, e.outcome) : undefined;
  return w === 'us' || w === 'opp' ? w : undefined;
}

export const ballTracked = (half: PeriodNum) => state.marks.some(m => m.half === half && (m.kind === 'ball' || m.kind === 'period'));

/** What holds at second t of a half. Each half is dead ball until its start
    (Half start, Kick-off, or the first click), which is the kick-off. */
export function contextAt(t: number, half: PeriodNum): Context {
  const c: Context = {ball: 'dead', clock: 'on'};
  for(const m of marksIn(half)){
    if(m.t > t) break;
    stepContext(c, m);
  }
  return c;
}

/** What a mark changes in the state of play (contextAt, and stats.ts
    flowStats, which must agree with it). The set-piece rules read the
    catalogue's `restarts`, `putIn`, `winner` and awards. */
export function stepContext(c: Context, m: TrackMark){
    // Someone has the ball somewhere: play is on, so it's live and the
    // clock runs. There's no separate "ball live" to mark.
    if(m.kind === 'zone'){ c.zone = m.value as ZoneKey; c.poss = m.poss; c.loose = !m.poss; c.ball = 'live'; c.clock = 'on'; }
    else if(m.kind === 'ball'){
      c.ball = m.value === 'dead' ? 'dead' : 'live';
      // Whose ball it is after a stoppage (a penalty, say) is left to the
      // next click: until then it isn't known. After a lineout or scrum,
      // it's whoever was confirmed as winning it, where it was placed.
      if(m.value === 'dead' || isSetPieceRestart(m)) { c.poss = setPieceWinner(m); c.loose = false; }
      const z = setPieceZone(m);
      if(z) c.zone = z;
      if(awardedAt(m)) c.ball = 'dead';
    }
    else if(m.kind === 'clock') c.clock = m.value === 'off' ? 'off' : 'on';
    // The final whistle of a half: dead ball, clock stopped.
    else if(m.value === 'end'){ c.ball = 'dead'; c.clock = 'off'; }
    // The half under way: it's the kick-off, so the ball is live, whose
    // not yet known.
    else if(m.kind === 'period'){ c.ball = 'live'; c.clock = 'on'; c.poss = undefined; c.loose = false; }
}

/** No position clicked since play last stopped or restarted (a dead ball,
    a restart kick, a set piece, a half's kick-off): where the ball is and
    whose are still to say. A set piece whose winner and place are known
    has said both. */
export function awaitingPlace(t: number, half: PeriodNum): boolean {
  const c = contextAt(t, half);
  if(c.ball === 'dead') return true;
  const last = marksIn(half).filter(m => m.t <= t && (m.kind === 'zone' || m.kind === 'ball' || m.kind === 'period')).pop();
  return last?.kind !== 'zone' && !(c.zone && c.poss);
}

const clockSecs = (time: string) => {
  const m = /^(\d{1,3}):(\d{2})$/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/* What to add to a time label to put it on the marks' scale in a half:
   0 where the marks are on the match clock (the web), the period's start
   in the video where they're on a recording. Read from the half's first
   mark (Trace's, else the source's) that has both. */
const clockOffset = perVersion((half: PeriodNum): number => {
  for(const m of [...state.marks, ...state.external]){
    if(m.half !== half) continue;
    const c = clockSecs(m.time);
    if(c !== null) return m.t - c;
  }
  return 0;
});

/** An event's moment on the same scale as the marks. One tagged with no
    video (the web build's, opened against a recording) is placed by its
    time label, on the half's scale: without that, its match-clock time
    was read as video seconds. */
export function eventSeconds(e: TagEvent): number | null {
  if(e.videoTime != null) return e.videoTime;
  const c = clockSecs(e.time);
  return c === null ? null : c + clockOffset(e.half);
}

export function eventContext(e: TagEvent): Context | null {
  if(!state.marks.some(m => m.half === e.half)) return null;
  const t = eventSeconds(e);
  if(t == null) return null;
  const c = contextAt(t, e.half);
  // A half nobody marked live / dead isn't all dead ball.
  if(!ballTracked(e.half)) c.ball = 'live';
  return c;
}

export function contextLabel(c: Context | null): string {
  if(!c) return '';
  const bits: string[] = [];
  if(c.zone) bits.push(zoneName(c.zone)+(c.poss ? (c.poss === 'us' ? ' · our ball' : ' · their ball') : ''));
  if(c.ball === 'dead') bits.push('dead ball');
  return bits.join(' · ');
}

/** Dead-ball spans, as [start, end) in seconds; end is null when the ball
    was never marked live again. A half's end starts one too. Against a
    video, time runs on through half-time, so the span from the whistle
    to the second-half kick-off is one span and Review skips it whole;
    live, the clock restarts each half, so spans stop at the half. */
export function deadSpans(half: Half): {half: PeriodNum; start: number; end: number | null; id: string}[] {
  const out: {half: PeriodNum; start: number; end: number | null; id: string}[] = [];
  let open: {half: PeriodNum; start: number; end: number | null; id: string} | null = null;
  // A set piece given a penalty or free kick is a whistle (awardedAt).
  const goesDead = (m: TrackMark) => (m.kind === 'ball' && m.value === 'dead') || (m.kind === 'period' && m.value === 'end') || awardedAt(m);
  // Live again: a position (play is on), a half's start (its kick-off),
  // or an older file's "ball live".
  const goesLive = (m: TrackMark) => m.kind === 'zone' || (m.kind === 'ball' && m.value === 'live' && !awardedAt(m)) || (m.kind === 'period' && m.value === 'start');
  for(const m of marksIn(half).filter(x => x.kind !== 'clock')){
    if(open && open.half !== m.half && !canSeek()){ out.push(open); open = null; }
    if(goesDead(m) && !open) open = {half: m.half, start: m.t, end: null, id: m.id};
    else if(goesLive(m) && open){ open.end = m.t; out.push(open); open = null; }
  }
  if(open) out.push(open);
  return out;
}

/** Ball-in-play time as [start, end) spans of video time, for playing
    live time only (Pass 2). The ball is dead before each half's first
    restart, from every dead-ball mark, whistle and half end, and live from
    every position or ball-live. Padded a little (2 s before the restart,
    1 s after the whistle) so nothing is clipped. Untracked, it's all live. */
export function liveSpans(duration: number): {start: number; end: number}[] {
  const marks = marksIn('all');
  if(!marks.length) return [{start: 0, end: duration}];
  // A penalty or free kick (its type's `deadBall`) is a whistle here even
  // when Trace has none for it (tagged in Tag alone): Live goes from it
  // straight on to the tap or the restart, Trace's next click. Here only,
  // not in Trace's play, as Trace may yet mark the whistle itself.
  const whistles: TrackMark[] = state.events.flatMap(e => {
    const t = def(e.type)?.deadBall && !isSuggested(e) ? eventSeconds(e) : null;
    return t === null ? [] : [{id: e.id, event: e.id, t, half: e.half, time: e.time, kind: 'ball' as const, value: 'dead'}];
  });
  // A whistle before a click at the same moment, so the click restarts play.
  const ms = [...marks, ...whistles].sort((a, b) => a.t - b.t || (b.kind === 'ball' && b.value === 'dead' ? 1 : 0) - (a.kind === 'ball' && a.value === 'dead' ? 1 : 0));
  const out: {start: number; end: number}[] = [];
  let from: number | null = null;
  for(const m of ms){
    const live = m.kind === 'zone' || (m.kind === 'ball' && m.value === 'live' && !awardedAt(m)) || (m.kind === 'period' && m.value === 'start');
    const dead = (m.kind === 'ball' && m.value === 'dead') || (m.kind === 'period' && m.value === 'end') || awardedAt(m);
    if(live && from === null) from = m.t;
    else if(dead && from !== null){ out.push({start: from, end: m.t}); from = null; }
  }
  if(from !== null) out.push({start: from, end: duration});
  const padded = out.map(s => ({start: Math.max(0, s.start - 2), end: Math.min(duration, s.end + 1)}));
  // Kicks while the ball is dead (Trace's Kick: a penalty to touch, a shot
  // at goal; a conversion, its type's `deadKick`) aren't played: Tag is for
  // open play, so Live goes from the whistle or the try on to the restart.
  padded.sort((a, b) => a.start - b.start);
  const merged: {start: number; end: number}[] = [];
  for(const s of padded){
    const last = merged[merged.length - 1];
    if(last && s.start <= last.end) last.end = Math.max(last.end, s.end); else merged.push({...s});
  }
  return merged;
}

/** Game time as video spans: each period from its start to its end (Veo's
    periods or Half start / Half end markers, or Track's), padded 2 s either
    side. Without an end a period runs to the next one's start; one before
    the last runs on to the end of the video until the next one's start is
    known, so Track can still play on to mark it. null when none is marked. */
export function gameSpans(duration: number): {start: number; end: number}[] | null {
  const ps = marksIn('all').filter(m => m.kind === 'period');
  if(!ps.length) return null;
  const out: {start: number; end: number}[] = [];
  const count = periodCount();
  for(const half of periodNums(count)){
    const s = ps.find(m => m.half === half && m.value === 'start');
    const e = ps.find(m => m.half === half && m.value === 'end' && (!s || m.t > s.t));
    const next = ps.find(m => m.half > half && m.value === 'start');
    if(!s && !e) continue;
    const start = s?.t ?? (out[out.length - 1]?.end ?? 0);
    const end = !next && half < count ? duration : e?.t ?? next?.t ?? duration;
    if(end > start) out.push({start: Math.max(0, start - 2), end: Math.min(duration, end + 2)});
  }
  return out.length ? out : null;
}

/** A kick while the ball is dead: a penalty to touch, a shot at goal. Only
    marks where to look in Pass 2; the ball stays dead. */
export function markDeadKick(): TrackMark | null {
  return nowContext().ball === 'dead' ? addMark({kind: 'kick', value: 'dead'}) : null;
}

/** A restart kick (after a conversion or penalty goal, a drop-out): the
    ball goes live; whose it is waits for the next click. Only while the
    ball is dead. */
export function markRestartKick(): TrackMark | null {
  return nowContext().ball === 'dead' && CENTRE_RESTART ? markRestart(CENTRE_RESTART) : null;
}

/* ---- marking ---- */

function addMark(m: Omit<TrackMark, 'id' | 'half' | 'time' | 't'>, lead = 0, at?: number, inHalf?: PeriodNum): TrackMark | null {
  // inHalf: a half's whistle marked for a given half (Confirm's Halves), before the video can tell.
  const half = inHalf ?? videoHalf() ?? (state.currentHalf === 'all' ? null : state.currentHalf);
  if(!half) return null;
  // lead: a hair earlier, so a mark implied by this one sorts before it.
  // at: a set moment instead of now (a click snapped to its restart).
  const t = at ?? Math.max(0, currentSeconds() - lead);
  const mark: TrackMark = {id: newId(), ...m, half, time: (at === undefined ? currentTime() : timeLabelAt(t)).slice(0, 8), t};
  state.marks.push(mark);
  state.myMarkIds.push(mark.id);
  putMark(mark);
  noteUndo({t: 'mark+', id: mark.id});
  changed();
  return mark;
}

const nowContext = () => {
  const half = videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
  return contextAt(currentSeconds(), half);
};

/** A click on the video in Pass 1: the ball is here, and whose it is.
    That is the ball live: play is on, so the clock runs, and the half has
    started (marked if it hasn't been). After a dead ball or stopped clock
    it's recorded even in the same place, as the restart. Returns what was
    recorded, or null when nothing changed. */
export function markZone(p: {x: number; y: number}, poss?: 'us' | 'opp'): string | null {
  return undoGroup('a tracked click', () => markZoneNow(zoneAt(p.y), poss, p));
}
/** The same from a key (the pad's zone keys): the zone, with no spot in it. */
export function markZoneKey(zone: ZoneKey, poss?: 'us' | 'opp'): string | null {
  return undoGroup('a tracked click', () => markZoneNow(zone, poss));
}

/** Which way we attack on the camera in a half, given H1's (the extension's
    "H1 attack"): the ends change at half-time. */
/** Whether we attack towards the camera's left in a period, from the first's (ends change as the sport says: endsSwapped). */
export const attacksLeft = (h1Left: boolean, half: PeriodNum) => h1Left !== endsSwapped(half);
const SNAP = 2; // seconds

function markZoneNow(zone: ZoneKey, poss?: 'us' | 'opp', p?: {x: number; y: number}): string | null {
  const now = nowContext();
  const said: string[] = [];
  const started = ensureHalfStarted();
  if(started) said.push(markLabel(started));
  const restart = now.ball === 'dead' || now.clock === 'off';
  // A penalty or free kick with nothing chosen: this click is the tap.
  const st = restart ? currentStoppage() : null;
  const why = st && stoppageOf(st);
  if(st && !st.option && why && STOPPAGES[why].playOn) markTapped(st, STOPPAGES[why].playOn!);
  else if(restart) awardedTap(currentSeconds(), videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf));
  const half = videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
  const tNow = currentSeconds();
  // The first position after a restart kick is recorded even where the
  // ball was before the score: it's where play starts.
  if(now.zone !== zone || now.poss !== poss || restart || said.length || awaitingPlace(tNow, half)){
    // A click within a couple of seconds of a restart (a scrum or lineout
    // coming out, a restart kick) is that restart: possession starts there.
    const rs = marksIn(half).filter(x => x.kind === 'ball' && x.value === 'live' && x.how && Math.abs(x.t - tNow) <= SNAP).pop();
    // No poss key at all for nobody's ball: Firestore won't store undefined.
    const m = addMark({kind: 'zone', value: zone, ...(poss ? {poss} : {}), ...(p ? {x: Math.round(p.x), y: Math.round(p.y)} : {})}, 0, rs ? rs.t + 0.05 : undefined);
    if(m) said.unshift(markLabel(m));
  }
  return said.length ? said.join(' · ') : null;
}


/** A kick-off tagged: the ball goes live at that moment, if it wasn't.
    Where positions are being clicked (against a video), the next click is
    the restart instead, so no bare "ball live" is added. */
export function ballLiveAt(e: TagEvent): TrackMark | null {
  const t = eventSeconds(e);
  if(t === null || contextAt(t, e.half).ball === 'live') return null;
  if(canSeek() && state.marks.some(m => m.half === e.half && m.kind === 'zone')) return null;
  const mark: TrackMark = {id: newId(), kind: 'ball', value: 'live', half: e.half, time: e.time, t};
  state.marks.push(mark);
  state.myMarkIds.push(mark.id);
  putMark(mark);
  return mark;
}

/* Live again is a position, so turning the ball back on repeats where the
   ball last was. With nowhere known yet, it falls back to a plain "ball
   live". */
function restartHere(fallback: Omit<TrackMark, 'id' | 'half' | 'time' | 't'>): TrackMark | null {
  const half = videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
  const last = marksIn(half).filter(m => m.kind === 'zone' && m.t <= currentSeconds()).pop();
  if(last) return addMark({kind: 'zone', value: last.value, poss: last.poss, x: last.x, y: last.y});
  // Against a video the restart is a click on the ball, which says where;
  // only live (no video to click) is there a bare "ball live".
  return canSeek() ? null : addMark(fallback);
}

/** Against a video: the ball is dead. Only that: pressed again while it's
    already dead it does nothing, as a double press would otherwise put
    the ball live again. Play restarts with a click on the ball or a Veo
    lineout or scrum. */
export function markDead(): TrackMark | null {
  return nowContext().ball === 'dead' ? null : markStoppage('other');
}

export function toggleBall(): TrackMark | null {
  return nowContext().ball === 'live' ? markStoppage('other') : restartHere({kind: 'ball', value: 'live'});
}

/** The dead-ball mark in force now, if the ball is dead. */
export function currentStoppage(): TrackMark | null {
  const half = videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
  const t = currentSeconds();
  if(contextAt(t, half).ball !== 'dead') return null;
  return marksIn(half).filter(m => m.kind === 'ball' && m.value === 'dead' && m.t <= t).pop() ?? null;
}

/* A whistle and its offence. A penalty, free kick or handling error is
   an event like any other, however it was made (a key on any pass, the
   why box, Check): the dead ball it stopped play for is found by time,
   from up to 30 s before the whistle (advantage played) to 3 s after, and
   it's only ever the first whistle after it. So a penalty tagged answers
   its whistle's why, and answering why tags one, at the whistle. */
export const WHISTLE_BEFORE = 30, WHISTLE_AFTER = 3;
const OFFENCE: Partial<Record<EventType, Stoppage>> = Object.fromEntries(STOPPAGE_KEYS
  .filter(k => STOPPAGES[k].offence && STOPPAGES[k].event).map(k => [STOPPAGES[k].event!, k]));
/** A reason the side awarded it chooses how to take (a penalty, a free kick: its `options`). */
/** A reason with options: a penalty or free kick, taken one way or another. */
const takenAs = (why: Stoppage | null | undefined) => !!why && !!STOPPAGES[why].options;
const isWhistle = (m: TrackMark) => m.kind === 'ball' && m.value === 'dead' && isOwnMark(m);

/** The penalty, free kick or handling error a dead ball of Trace's was
    for: of its reason's type when it has one, else any of the three. */
export function whistleEvent(m: TrackMark): TagEvent | undefined {
  if(!isWhistle(m)) return undefined;
  const given = m.reason && m.reason !== 'other' ? m.reason : undefined;
  const want = given && STOPPAGES[given].event;
  if(given && !want) return undefined;
  // What's after the whistle before it is that one's.
  const prev = state.marks.filter(x => isWhistle(x) && x.half === m.half && x.t < m.t).reduce((a, x) => Math.max(a, x.t), -Infinity);
  const from = Math.max(m.t - WHISTLE_BEFORE, prev + WHISTLE_AFTER);
  let best: TagEvent | undefined, gap = Infinity;
  for(const e of state.events){
    if(e.half !== m.half || isSuggested(e) || (want ? e.type !== want : !OFFENCE[e.type])) continue;
    const t = eventSeconds(e);
    if(t === null || t < from || t > m.t + WHISTLE_AFTER) continue;
    if(Math.abs(t - m.t) < gap){ best = e; gap = Math.abs(t - m.t); }
  }
  return best;
}

/** The whistle an offence stopped play for, if Trace marked one. */
export function whistleOf(e: TagEvent): TrackMark | undefined {
  const t = eventSeconds(e);
  if(t === null || !OFFENCE[e.type]) return undefined;
  return state.marks.filter(m => isWhistle(m) && m.half === e.half && m.t >= t - WHISTLE_AFTER && m.t <= t + WHISTLE_BEFORE)
    .sort((a, b) => a.t - b.t).find(m => whistleEvent(m)?.id === e.id);
}

/** Why the ball went dead: as answered, else the offence tagged for it. */
export function stoppageOf(m: TrackMark): Stoppage | undefined {
  if(m.reason && m.reason !== 'other') return m.reason;
  const e = whistleEvent(m);
  return e ? OFFENCE[e.type] : m.reason;
}

/** How play restarted after a dead ball, and by whom where Trace can
    tell: a kick while dead (whoever's), else the first restart: Veo's
    scrum or lineout (its feed or throw once given), a restart kick (R), or
    a click (the side it's for: a tap, play on). None if the half ended
    first. */
export function restartOf(dead: TrackMark): {kind: Restart; by?: 'us' | 'opp'; t: number} | null {
  const after = marksIn(dead.half).filter(m => m.t > dead.t);
  const live = after.find(m => m.kind === 'zone' || m.kind === 'period' || (m.kind === 'ball' && m.value === 'live'));
  const kick = after.find(m => m.kind === 'kick' && m.value === 'dead' && (!live || m.t < live.t));
  if(kick) return {kind: 'deadKick', t: kick.t};
  if(!live || live.kind === 'period') return null;
  if(isSetPieceRestart(live)){
    const e = setPieceEventFor(live), k = e && def(e.type).putIn;
    const by = k ? e.attrs?.[k] : undefined;
    return {kind: RESTART_HOWS[live.how!].kind ?? 'play', t: live.t, ...(by === 'us' || by === 'opp' ? {by} : {})};
  }
  const kind = live.how ? RESTART_HOWS[live.how]?.kind : undefined;
  if(kind) return {kind, t: live.t};
  return {kind: 'play', t: live.t, ...(live.kind === 'zone' && live.poss ? {by: live.poss} : {})};
}

/* When an offence happened. Its time is the whistle's (the clock, the
   dead ball it's for); with Offence at: Advantage it was at the advantage
   played before it (the last since the whistle before), which its clips
   and players go by. */
export function advantageFor(e: TagEvent): TagEvent | undefined {
  const t = eventSeconds(e);
  if(t === null) return undefined;
  const prev = state.marks.filter(m => isWhistle(m) && m.half === e.half && m.t < t - WHISTLE_AFTER).reduce((a, m) => Math.max(a, m.t), -Infinity);
  return state.events.filter(x => def(x.type).advantage && x.half === e.half && !isSuggested(x))
    .filter(x => { const s = eventSeconds(x); return s !== null && s > prev && s <= t; })
    .sort((a, b) => eventSeconds(a)! - eventSeconds(b)!).pop();
}
/** The offence's video time: the advantage's, if it was then, else its own. */
export function offenceTime(e: TagEvent): number | undefined {
  if(e.videoTime == null) return undefined;
  const a = e.attrs?.offenceAt === 'advantage' ? advantageFor(e) : undefined;
  return a?.videoTime ?? e.videoTime;
}
/** Who offended, at the advantage: the side it wasn't played to (its
    side, else whoever had the ball then). */
export function offenderAtAdvantage(e: TagEvent): 'us' | 'opp' | undefined {
  const a = advantageFor(e), t = a && eventSeconds(a);
  if(!a || t == null) return undefined;
  const to = (a.attrs?.side as 'us' | 'opp' | undefined) ?? contextAt(t, a.half).poss;
  return to && other(to);
}

/* An advantage that may still have been in play when play stopped for a
   mark at t (Check's ▶ Advantage). Play stopped at the last dead
   ball (or half's whistle) at or before t with no play between it and t
   (a restart at t, such as Veo's scrum, is the mark itself), else at t.
   A dead ball ends any advantage, and one signalled more than
   ADVANTAGE_FOR before is taken as over. */
export const ADVANTAGE_FOR = 30;
export function advantageInPlay(t: number, half: PeriodNum): TagEvent | undefined {
  const marks = marksIn(half);
  const stop = (m: TrackMark) => (m.kind === 'ball' && m.value === 'dead') || m.kind === 'period';
  const s = marks.filter(m => stop(m) && m.t <= t).pop();
  const play = s && marks.some(m => m.t > s.t && m.t < t && (m.kind === 'zone' || (m.kind === 'ball' && m.value === 'live')));
  const end = s && !play ? s.t : t;
  const prev = marks.filter(m => stop(m) && m.t < end).reduce((a, m) => Math.max(a, m.t), -Infinity);
  return state.events.filter(x => def(x.type).advantage && x.half === half && !isSuggested(x))
    .filter(x => { const a = eventSeconds(x); return a !== null && a > prev && a <= end && end - a <= ADVANTAGE_FOR; })
    .sort((a, b) => eventSeconds(a)! - eventSeconds(b)!).pop();
}

/* The kick taken while the ball was dead after a moment t (the ▶ Kick
   beside a box's clip): a penalty to touch or at goal, a conversion. Play
   stopped at the first dead ball from t (the offence is tagged up to
   WHISTLE_AFTER before its whistle), or at t when it was dead already;
   the kick is Trace's dead-ball Kick mark, or an event of a `deadKick`
   type, before the ball is next live. */
export function kickAfter(t: number, half: PeriodNum): number | undefined {
  const marks = marksIn(half);
  const isDead = (m: TrackMark) => (m.kind === 'ball' && m.value === 'dead') || (m.kind === 'period' && m.value === 'end');
  const live = (m: TrackMark) => m.kind === 'zone' || (m.kind === 'ball' && m.value === 'live') || (m.kind === 'period' && m.value === 'start');
  const stop = contextAt(t, half).ball === 'dead' ? t : marks.find(m => isDead(m) && m.t >= t && m.t - t <= WHISTLE_AFTER)?.t;
  if(stop == null) return undefined;
  const until = marks.find(m => m.t > stop && live(m))?.t ?? Infinity;
  const kicks = [
    ...marks.filter(m => m.kind === 'kick' && m.value === 'dead').map(m => m.t),
    ...state.events.filter(e => e.half === half && def(e.type)?.deadKick && !isRejected(e) && e.videoTime != null).map(e => e.videoTime!),
  ].filter(k => k > t + 0.5 && k >= stop && k < until);
  return kicks.length ? Math.min(...kicks) : undefined;
}

/* An answer's offence, tagged at the whistle as Tag would (its side from
   whose ball it was just before), unless one is tagged for it already.
   One at the whistle under another answer (PK for FK, a slip) becomes
   this one; one from further back (advantage) is left as it is. */
function giveOffence(m: TrackMark, had: TagEvent | undefined){
  const type = m.reason ? STOPPAGES[m.reason].event : undefined;
  const atWhistle = had && Math.abs((eventSeconds(had) ?? -1e9) - m.t) <= WHISTLE_AFTER ? had : undefined;
  if(!type){ if(atWhistle && m.reason !== 'other') removeEvent(atWhistle.id); return; }
  if(whistleEvent(m)) return;
  if(atWhistle){
    // Whose it was carries over (each type's side is the offender's).
    const k = roleKey(atWhistle.type, 'side'), nk = roleKey(type, 'side');
    // Else from whose ball it was, as Tag gives it (a knock-on's).
    const b = def(type).ptag?.[0], p = contextAt(m.t - 0.01, m.half).poss;
    const side = (k ? atWhistle.attrs?.[k] : undefined) ?? (b?.side && p ? (b.side === 'withBall' ? p : other(p)) : undefined);
    atWhistle.type = type;
    atWhistle.attrs = side && nk ? {[nk]: side} : {};
    delete atWhistle.outcome;
    if(side || !nk) delete atWhistle.needs; else atWhistle.needs = [nk];
    saveEdit(atWhistle);
    patchEvent(atWhistle.id, {needs: atWhistle.needs ?? null});
    return;
  }
  const b = def(type).ptag?.[0];
  if(b) tagPlay(type, b, m);
}

/** The ball goes dead, and why. `to` is who gets the restart (the
    penalty, the scrum feed). Pressed while the ball is already dead it
    corrects that stoppage instead of adding another, so a slip is one
    more tap. Returns the mark. */
export function markStoppage(reason: Stoppage, to?: 'us' | 'opp'): TrackMark | null {
  return undoGroup('the ball dead', () => markStoppageNow(reason, to));
}
function markStoppageNow(reason: Stoppage, to?: 'us' | 'opp'): TrackMark | null {
  const poss = nowContext().poss;
  const own = currentStoppage();
  const m = own && isOwnMark(own) ? own : addMark({kind: 'ball', value: 'dead'});
  if(!m) return null;
  return giveReason(m, reason, to, poss);
}

/** Why an earlier stoppage happened: Tag asks when the video reaches a
    whistle with no reason and no offence tagged for it, and Check asks of
    every one. Whose ball it was is read from just before it. */
export function setStoppageReason(id: string, reason: Stoppage): TrackMark | null {
  const m = state.marks.find(x => x.id === id && x.kind === 'ball' && x.value === 'dead');
  if(!m) return null;
  return undoGroup('why the ball was dead', () => giveReason(m, reason, undefined, contextAt(m.t - 0.01, m.half).poss));
}

function giveReason(m: TrackMark, reason: Stoppage, to: 'us' | 'opp' | undefined, poss: 'us' | 'opp' | undefined): TrackMark {
  // Whose restart the laws make it (a knock-on: the other side's scrum).
  const rel = STOPPAGES[reason].to;
  if(rel && !to && poss) to = rel === 'had' ? poss : other(poss);
  const had = whistleEvent(m);
  m.reason = reason;
  if(to) m.to = to; else delete m.to;
  if(m.option && !isPlayOn(m.option) && !STOPPAGES[reason].options?.some(o => o[0] === m.option)) delete m.option;
  // Older builds linked the event they made; it's found by time now.
  delete m.ev;
  giveOffence(m, had);
  // A tap Trace already saw (the click after the whistle) is the offence's
  // option too, though the offence was made or retyped only now.
  const e = whistleEvent(m), playOn = STOPPAGES[reason].playOn;
  if(e && playOn && m.option === playOn && !e.attrs?.option){ e.attrs = {...e.attrs, option: playOn}; saveEdit(e); }
  putMark(m);
  changed();
  return m;
}

/* The same for a set piece given a penalty or free kick (awardedAt): the
   click after it, with no Kick marked between, is the tap, set on its
   linked event if it has no option yet (tagging.ts setPieceAward). */
function awardedTap(t: number, half: PeriodNum){
  const ms = marksIn(half).filter(m => m.t <= t);
  const last = [...ms].reverse().find(m => awardedAt(m) || (m.kind === 'ball' && m.value === 'dead') || m.kind === 'zone');
  if(!last || !awardedAt(last) || ms.some(m => m.kind === 'kick' && m.t > last.t)) return;
  const sp = setPieceEventFor(last);
  const e = sp && state.events.find(x => x.link === sp.id && awardTypes(sp.type).includes(x.type));
  const playOn = e && STOPPAGE_KEYS.map(k => STOPPAGES[k]).find(r => r.event === e.type)?.playOn;
  if(e && playOn && !e.attrs?.option){ e.attrs = {...e.attrs, option: playOn}; saveEdit(e); }
}

function markTapped(m: TrackMark, playOn: string){
  if(!isOwnMark(m)) return;
  m.option = playOn;
  putMark(m);
  const e = whistleEvent(m);
  if(e && !e.attrs?.option){ e.attrs = {...e.attrs, option: playOn}; saveEdit(e); }
}

/** An option Trace sets itself: play went on (rugby's tap). */
const isPlayOn = (o: string) => STOPPAGE_KEYS.some(k => STOPPAGES[k].playOn === o);

const other = (t: 'us' | 'opp'): 'us' | 'opp' => t === 'us' ? 'opp' : 'us';

/** Whose restart is due, when Track can tell: who throws, feeds or kicks
    off. A penalty's or free kick's is up to the side awarded it, which
    Track doesn't know until a restart button says. */
export function restartTeam(m: TrackMark | null): 'us' | 'opp' | undefined {
  if(!m) return undefined;
  // The offence's side, once known, says it: the other side restarts (its
  // side can change after the whistle, e.g. read at the advantage).
  const ev = whistleEvent(m), k = ev && roleKey(ev.type, 'side'), by = k ? ev.attrs?.[k] : undefined;
  if(by === 'us' || by === 'opp') return other(by);
  if(m.to) return m.to;
  // A score: the other side restarts. Who scored is its event's side, once
  // answered, else whoever had the ball.
  if(m.label){
    const e = m.event ? state.events.find(x => x.id === m.event) : undefined;
    const k = e && roleKey(e.type, 'side'), s = k ? e.attrs?.[k] ?? e.auto?.attrs?.[k] : undefined;
    if(s === 'us' || s === 'opp') return other(s);
    const p = contextAt(m.t - 0.01, m.half).poss; return p ? other(p) : undefined;
  }
  return undefined;
}

/** Play is on, so the half has started: mark it if it hasn't been. */
function ensureHalfStarted(): TrackMark | null {
  const half = videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
  const t = currentSeconds();
  if(marksIn(half).some(m => m.kind === 'period' && m.value === 'start' && m.t <= t)) return null;
  return addMark({kind: 'period', value: 'start'}, 0.2);
}

/** Whether this half has had its final whistle by now. */
export function halfOver(): boolean {
  const half = videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
  const t = currentSeconds();
  return marksIn(half).filter(m => m.kind === 'period' && m.t <= t).pop()?.value === 'end';
}

/** A restart button. With a team it's a position: the ball where it went
    out (or halfway for a kick-off), that team's. Without, a plain ball
    live that the next click places. A penalty's or free kick's throw or
    feed also says who was awarded it, so its event gets its answer. */
export function markRestart(how: string, team?: 'us' | 'opp'): TrackMark | null {
  return undoGroup('a restart', () => markRestartNow(how, team));
}
function markRestartNow(how: string, team?: 'us' | 'opp'): TrackMark | null {
  const half = videoHalf() ?? (state.currentHalf === 'all' ? 1 : state.currentHalf);
  const st = currentStoppage();
  const why = st && stoppageOf(st);
  if(st && isOwnMark(st) && team && takenAs(why) && putsIn(how)){
    st.to = team;
    putMark(st);
    const e = whistleEvent(st);
    if(e){ e.attrs = {...e.attrs, side: other(team)}; delete e.needs; saveEdit(e); patchEvent(e.id, {needs: null}); }
  }
  ensureHalfStarted();
  if(!team) return addMark({kind: 'ball', value: 'live', how});
  const last = marksIn(half).filter(m => m.kind === 'zone' && m.t <= currentSeconds()).pop();
  const centre = !!RESTART_HOWS[how]?.centre;
  const x = centre ? 350 : last?.x ?? 350;
  // Halfway, into the receivers' half.
  const y = centre ? (team === 'us' ? 599 : 601) : last?.y ?? 600;
  return addMark({kind: 'zone', value: zoneAt(y), poss: team, x, y, how});
}

/** What a restart after `dead` is, for its label: a lineout after touch,
    a scrum after a knock-on, a tap after a tapped penalty. */
function restartAfter(dead: TrackMark | undefined): string {
  if(!dead) return '';
  // A half's start, and a score (an event that `stops` play), restart from halfway.
  const centre = CENTRE_RESTART ? restartName(CENTRE_RESTART) : '';
  if(dead.kind === 'period') return dead.value === 'start' ? centre : '';
  const why = stoppageOf(dead);
  if(!why) return stopsPlay(dead) ? centre : '';
  const option = dead.option ?? whistleEvent(dead)?.attrs?.option;
  if(option) return STOPPAGES[why].optionRestart?.[option] ?? '';
  return STOPPAGES[why].restart ?? '';
}

export function toggleMatchClock(): TrackMark | null {
  // The clock can restart with the ball still dead (after an injury), so
  // this one doesn't put the ball live.
  return addMark({kind: 'clock', value: nowContext().clock === 'on' ? 'off' : 'on'});
}

/** The start or end of a half: the end is the final whistle. */
export function markPeriod(value: 'start' | 'end', half?: PeriodNum): TrackMark | null {
  return addMark({kind: 'period', value}, 0, undefined, half);
}

export function removeMark(id: string){
  undoGroup('removing a tracked change', () => {
    const m = state.marks.find(x => x.id === id);
    if(!m) return;
    noteUndo({t: 'mark-', m: copyMark(m)});
    state.marks = state.marks.filter(x => x.id !== id);
    deleteMark(id);
  });
  changed();
}

/** Whose ball a position says it was: swapped from the adjust panel. */
export function setMarkPoss(id: string, poss: 'us' | 'opp'){
  const m = state.marks.find(x => x.id === id);
  if(!m || m.kind !== 'zone' || m.poss === poss) return;
  noteUndo({t: 'mark=', m: copyMark(m)});
  m.poss = poss;
  putMark(m);
  changed();
}

/** A small correction to when a change happened (Track's ⇆ slider).
    Events are their own: a whistle's offence stays where it was tagged. */
export function moveMark(id: string, t: number){
  const m = state.marks.find(x => x.id === id);
  if(!m) return;
  t = Math.max(0, Math.round(t*10)/10);
  if(t === m.t) return;
  noteUndo({t: 'mark=', m: copyMark(m)});
  m.t = t;
  m.time = timeLabelAt(t).slice(0, 8);
  putMark(m);
  changed();
}

/** Track's ⇆ on an event it lists (advantage): move it to video time t. */
export function moveEvent(id: string, t: number){
  const e = state.events.find(x => x.id === id);
  if(!e || e.videoTime == null) return;
  t = Math.max(0, Math.round(t*10)/10);
  if(t === e.videoTime) return;
  noteUndo({t: 'event=', e: {id: e.id, time: e.time, videoTime: e.videoTime, moved: !!e.auto?.moved}});
  e.videoTime = t;
  e.time = timeLabelAt(t).slice(0, 8);
  // A suggestion keeps the time it's given: the rules no longer move it.
  if(isSuggested(e) && !e.auto!.moved){
    e.auto = {...e.auto, moved: true};
    patchEvent(e.id, {time: e.time, videoTime: t, auto: e.auto});
  } else patchEvent(e.id, {time: e.time, videoTime: t});
  changed();
}

/** Set to video time, on every discrete box's clip row: an event, or a mark
    of Trace's, moved to where the video is now (an offence back to before
    advantage was played, a dead ball marked late). Veo's markers have
    Confirm's own Time row (setVeoTime), as they keep Veo's time beside. */
export const canMoveToVideo = (id: string) =>
  canSeek() && (state.events.some(e => e.id === id && e.videoTime != null) || state.marks.some(m => m.id === id && !isExternal(m)));

export function moveToVideo(id: string){
  const t = currentVideoSeconds();
  if(t === undefined) return;
  if(state.events.some(e => e.id === id)) moveEvent(id, t);
  else moveMark(id, t);
}

/** Track's Delete all: every change tracked on this match (not Veo's own
    markers, which aren't ours). One undo puts it all back. */
export function removeAllMarks(): number {
  const all = state.marks.slice();
  undoGroup('deleting everything tracked', () => {
    for(const m of all){
      noteUndo({t: 'mark-', m: copyMark(m)});
      deleteMark(m.id);
    }
    state.marks = [];
  });
  changed();
  return all.length;
}

export function markLabel(m: TrackMark): string {
  if(m.label){
    // Veo doesn't say who scored: whoever had the ball.
    const p = contextAt(m.t - 0.01, m.half).poss;
    return m.label+(isExternal(m) ? ' (from Veo)' : '')+(p ? ' · '+(p === 'us' ? 'ours' : 'theirs') : '');
  }
  if(m.kind === 'zone'){
    // A position is the ball live, with where it is and whose it is. Shown
    // as such when it's the restart; during play it's just the ball moving.
    const where = zoneName(m.value)+(m.poss === 'opp' ? ' · their ball' : m.poss === 'us' ? ' · our ball' : ' · nobody\'s ball');
    const before = contextAt(m.t - 0.001, m.half);
    if(before.ball !== 'dead' && before.clock !== 'off') return '→ '+where;
    const dead = marksIn(m.half).filter(x => x.t < m.t && ((x.kind === 'ball' && x.value === 'dead') || x.kind === 'period')).pop();
    const how = m.how ? restartName(m.how) : restartAfter(dead);
    return 'Ball live · '+(how ? how+' · ' : '')+where;
  }
  const why = m.kind === 'ball' && m.value === 'dead' ? stoppageOf(m) : undefined;
  if(why && why !== 'other'){
    const st = STOPPAGES[why];
    const side = (t: 'us' | 'opp') => t === 'us' ? 'ours' : 'theirs';
    const to = restartTeam(m);
    const who = to ? ' · '+(st.restart ? st.restart+' ' : '')+side(to) : '';
    // How it was taken: Trace's tap, else as its event says.
    const ev = whistleEvent(m), o = m.option ?? ev?.attrs?.option;
    const opt = o ? ' · '+(o === st.playOn ? o : (ev && ev.attrs?.option === o ? optionName(ev.type, 'option', o) : st.options?.find(x => x[0] === o)?.[1] ?? o).toLowerCase()) : '';
    // "Ball dead · penalty": the whistle, so it doesn't read as a second
    // penalty next to the event it made.
    return 'Ball dead · '+st.name.toLowerCase()+who+opt;
  }
  if(m.kind === 'ball' && m.how){
    return 'Ball live · '+restartName(m.how)+(isExternal(m) ? ' (from Veo)' : '');
  }
  // Track only says the ball is dead: why is for the tagging passes.
  if(m.kind === 'ball' && m.value === 'dead') return 'Ball dead';
  if(m.kind === 'kick') return 'Kick (ball dead)';
  if(m.kind === 'ball') return 'Ball live';
  if(m.kind === 'period') return (m.value === 'start' ? periodWords(m.half).start : periodWords(m.half).short+' end · final whistle')+(isExternal(m) ? ' (from Veo)' : '');
  return m.value === 'off' ? 'Clock stopped' : 'Clock running';
}

/* ---- numbers ---- */

/** Has this half had the ball's position tracked? Then 22m entries come
    from it rather than from the entry buttons. */
export const zonesTracked = (half: PeriodNum) => state.marks.some(m => m.half === half && m.kind === 'zone');

/** Entries from the ball's position: into a zone that's an entry for the
    side with the ball (its `entry`: rugby's their 22 with our ball, or
    ours with theirs). How it got there is the sport's (rugby's engine:
    kicked or carried). */
export function trackedEntries(half: PeriodNum): {t: number; side: 'us' | 'opp'; m: TrackMark}[] {
  const out: {t: number; side: 'us' | 'opp'; m: TrackMark}[] = [];
  let zone: string | undefined, poss: string | undefined;
  for(const m of marksIn(half)){
    if(m.kind !== 'zone') continue;
    // Into a zone that's an entry for the side with the ball (rugby: their 22 with ours).
    const side = zoneDef(m.value)?.entry;
    if(side && m.poss === side && !(zone === m.value && poss === side)) out.push({t: m.t, side, m});
    zone = m.value; poss = m.poss;
  }
  return out;
}

