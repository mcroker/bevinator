/* Events, maps and map items arrive from match files, autosaves and other
   people's devices (shared matches). They end up in innerHTML and SVG, so
   each field is checked and anything odd is dropped or defaulted. */

import type { CameraSetup, Capture, CardTeam, MapItem, MarkerShape, MatchCard, PitchMap, TagEvent, TrackMark, Workflow } from './types';
import type { View } from './state';
import { LEGACY, STOPPAGE_KEYS, attrOpts, cleanValue, def, eventSide, isEventType, type Stoppage } from './catalogue';
import { validId } from './ids';
import { DEFAULT_SPORT, SPORT_KEYS, sport, type SportKey } from './sports';

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object';
const num = (v: unknown, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null;
/** A shirt number, 1 to 99, or null: one out of range is dropped, not
    clamped onto another player's (0 isn't a second 1). */
const shirt = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 99 ? v : null;
const word = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9]{1,40}$/.test(v) ? v : null;
const colour = (v: unknown) => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : '#E8452C';
const SHAPES: MarkerShape[] = ['triangle','diamond','rect','hept','cross','circle'];

/** A period's number (stored as `half`): a whole number from 1 to the most the sport's matches have, else none. */
export const cleanPeriod = (v: unknown): number | null => {
  const p = sport().periods, most = p.max ?? p.count;  // periods.ts periodMax (not imported: it reads state)
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= most ? v : null;
};

export function cleanEvent(raw: unknown, id?: string): TagEvent | null {
  if(!isObj(raw)) return null;
  const eid = validId(id ?? raw.id);
  const half = cleanPeriod(raw.half);
  // Before v14 the outcome was part of the type (lineoutWon).
  const legacy = typeof raw.type === 'string' && Object.hasOwn(LEGACY, raw.type) ? LEGACY[raw.type] : null;
  const type = legacy ? legacy.type : raw.type;
  if(!eid || !half || !isEventType(type)) return null;
  const e: TagEvent = {
    id: eid,
    type,
    half,
    time: typeof raw.time === 'string' ? raw.time.slice(0, 8) : '',
  };
  const d = def(type);
  // Set by a later edit, else as the legacy type implied, else as the
  // sport reads its older fields (rugby: a pre-v14 kick's detail).
  const old = sport().legacyEvent;
  const outcome = 'outcome' in raw ? raw.outcome
    : legacy ? legacy.outcome
    : old?.outcome?.(type, raw);
  // One outcome, or several `multi` ones (a kick's good results).
  const out = cleanValue(outcome, d.outcomes);
  if(out) e.outcome = out;
  const given = isObj(raw.attrs) ? raw.attrs : {};
  const attrs: Record<string, string> = {};
  for(const a of d.attrs){
    const v = Object.hasOwn(given, a.key) ? given[a.key] : legacy?.attrs?.[a.key];
    const ok = cleanValue(v, attrOpts(a));
    if(ok) attrs[a.key] = ok;
  }
  // Details from older fields (rugby: a scrum's penalty, now its award),
  // checked as any detail is.
  if(old?.attrs){
    const got = {outcome: e.outcome, attrs: {...attrs}};
    old.attrs(type, given, got);
    for(const a of d.attrs){ const ok = cleanValue(got.attrs[a.key], attrOpts(a)); if(ok) attrs[a.key] = ok; }
    const o = cleanValue(got.outcome, d.outcomes);
    if(o) e.outcome = o;
  }
  if(Object.keys(attrs).length) e.attrs = attrs;
  if(Array.isArray(raw.players)){
    const players = raw.players.slice(0, 15).flatMap(p => {
      const n = isObj(p) ? num(p.num, 0, 99) : null;
      if(n === null || !Number.isInteger(n) || n < 1) return [];
      const role = isObj(p) ? word(p.role) : null;
      return [role ? {num: n, role} : {num: n}];
    });
    if(players.length) e.players = players;
  }
  const point = (p: unknown) => {
    if(!isObj(p)) return null;
    const x = num(p.x, -500, 2000), y = num(p.y, -500, 2000);
    return x !== null && y !== null ? {x, y} : null;
  };
  const pos = point(raw.pos), end = point(raw.end);
  if(pos) e.pos = pos;
  if(end) e.end = end;
  if(Array.isArray(raw.needs)){
    const needs = raw.needs.map(word).filter((k): k is string => !!k && d.attrs.some(a => a.key === k)).slice(0, 5);
    if(needs.length) e.needs = needs;
  }
  if(isObj(raw.auto)){
    const a = raw.auto, auto: NonNullable<TagEvent['auto']> = {};
    const out = cleanValue(a.outcome, d.outcomes);
    if(out) auto.outcome = out;
    if(isObj(a.attrs)){
      const at: Record<string, string> = {};
      for(const x of d.attrs){ const ok = cleanValue((a.attrs as Raw)[x.key], attrOpts(x)); if(ok) at[x.key] = ok; }
      if(Object.keys(at).length) auto.attrs = at;
    }
    const from = validId(a.from);
    if(from) auto.from = from;
    const rule = word(a.rule);
    if(rule) auto.rule = rule;
    if(a.moved === true) auto.moved = true;
    // A `from` alone: the event itself is the suggestion (infer.ts).
    if(auto.outcome || auto.attrs || auto.from) e.auto = auto;
  }
  const by = word(raw.by);
  if(by) e.by = by;
  if(raw.verdict === 'accepted' || raw.verdict === 'rejected') e.verdict = raw.verdict;
  if(Array.isArray(raw.declined)){
    const d = raw.declined.map(word).filter((k): k is string => !!k).slice(0, 10);
    if(d.length) e.declined = d;
  }
  const link = validId(raw.link);
  if(link) e.link = link;
  const dur = num(raw.dur, 0, 600);
  if(dur !== null) e.dur = dur;
  const v = num(raw.videoTime, 0, 1e6);
  if(v !== null) e.videoTime = v;
  // The opposition's events never have a player named (the squad is ours).
  if(e.players && eventSide(e) === 'opp') delete e.players;
  return e;
}

const MARK_VALUES: Record<TrackMark['kind'], string[]> = {
  zone: sport().zones.map(z => z.key), ball: ['live', 'dead'], clock: ['on', 'off'], period: ['start', 'end'], kick: ['dead'],
};

export function cleanMark(raw: unknown, id?: string): TrackMark | null {
  if(!isObj(raw)) return null;
  const mid = validId(id ?? raw.id);
  const kind = raw.kind as TrackMark['kind'];
  const half = cleanPeriod(raw.half);
  const t = num(raw.t, 0, 1e6);
  if(!mid || !half || t === null || !Object.hasOwn(MARK_VALUES, kind) || !MARK_VALUES[kind].includes(raw.value as string)) return null;
  const m: TrackMark = {id: mid, kind, value: raw.value as string, half, t,
    time: typeof raw.time === 'string' ? raw.time.slice(0, 8) : ''};
  if(kind === 'ball' && raw.value === 'dead'){
    if(STOPPAGE_KEYS.includes(raw.reason as Stoppage)) m.reason = raw.reason as TrackMark['reason'];
    if(raw.to === 'us' || raw.to === 'opp') m.to = raw.to;
    const opt = word(raw.option);
    if(opt) m.option = opt;
    const ev = validId(raw.ev);
    if(ev) m.ev = ev;
  }
  if(raw.tv === 'no') m.tv = 'no';
  const how = word(raw.how);
  if(how && (kind === 'zone' || (kind === 'ball' && raw.value === 'live'))) m.how = how;
  if(kind === 'zone'){
    // No poss: a Ctrl-click, nobody's ball.
    if(raw.poss === 'us' || raw.poss === 'opp') m.poss = raw.poss;
    const x = num(raw.x, -500, 2000), y = num(raw.y, -500, 2000);
    if(x !== null && y !== null){ m.x = x; m.y = y; }
  }
  return m;
}

export function cleanItem(raw: unknown, id?: string): MapItem | null {
  if(!isObj(raw)) return null;
  const iid = validId(id ?? raw.id);
  const tool = word(raw.tool);
  if(!iid || !tool) return null;
  // Generous bounds: the map is 700×1200 plus its surround.
  const c = (v: unknown) => num(v, -500, 2000);
  if(raw.kind === 'marker'){
    const x = c(raw.x), y = c(raw.y);
    if(x === null || y === null) return null;
    const shape = SHAPES.includes(raw.shape as MarkerShape) ? raw.shape as MarkerShape : 'circle';
    return {id: iid, kind: 'marker', tool, shape, colour: colour(raw.colour), x, y};
  }
  if(raw.kind === 'line'){
    const x1 = c(raw.x1), y1 = c(raw.y1), x2 = c(raw.x2), y2 = c(raw.y2);
    if(x1 === null || y1 === null || x2 === null || y2 === null) return null;
    return {id: iid, kind: 'line', tool, colour: colour(raw.colour), x1, y1, x2, y2};
  }
  if(raw.kind === 'text'){
    const x = c(raw.x), y = c(raw.y);
    if(x === null || y === null || typeof raw.text !== 'string') return null;
    return {id: iid, kind: 'text', tool, colour: colour(raw.colour), x, y, text: raw.text.slice(0, 500)};
  }
  return null;
}

export function cleanMap(raw: unknown, id?: string): PitchMap | null {
  if(!isObj(raw)) return null;
  const mid = validId(id ?? raw.id);
  if(!mid) return null;
  const items = Array.isArray(raw.items) ? raw.items.map(i => cleanItem(i)).filter((i): i is MapItem => !!i) : [];
  return {
    id: mid,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 80) : 'Map',
    inDeck: raw.inDeck !== false,
    items,
  };
}

export function cleanCamera(v: unknown): CameraSetup {
  if(!isObj(v)) return {};
  const out: CameraSetup = {};
  const c = v.cal;
  if(isObj(c)){
    const halfX = num(c.halfX, -1e4, 1e4), halfZ = num(c.halfZ, -1e4, 1e4), angle = num(c.angle, -1, 1), perMetre = num(c.perMetre, 0, 1e4);
    if(halfX !== null && halfZ !== null && angle !== null && perMetre){
      out.cal = {halfX, halfZ, angle, perMetre};
      const near = num(c.near, -1e4, 0);
      if(near !== null) out.cal.near = near;
    }
  }
  if(isObj(v.pts)){
    const pts: NonNullable<CameraSetup['pts']> = {};
    for(const k of ['halfNear', 'halfFar', 'left22', 'right22', 'touch'] as const){
      const g = v.pts[k];
      const x = isObj(g) ? num(g.x, -1e4, 1e4) : null, z = isObj(g) ? num(g.z, -1e4, 1e4) : null;
      if(x !== null && z !== null) pts[k] = {x, z};
    }
    if(Object.keys(pts).length) out.pts = pts;
  }
  if(v.attack === 'left' || v.attack === 'right') out.attack = v.attack;
  return out;
}

export function cleanSquad(v: unknown): {num: number; name: string}[] {
  if(!Array.isArray(v)) return [];
  return v.flatMap(p => {
    const n = isObj(p) ? shirt(p.num) : null;
    if(n === null) return [];
    return [{num: n, name: isObj(p) && typeof p.name === 'string' ? p.name.slice(0, 40) : ''}];
  }).slice(0, 60);
}

const text = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : '';
const count = (v: unknown) => { const n = num(v, 0, 999); return n === null ? null : Math.round(n); };

function cleanCardTeam(v: unknown): CardTeam {
  const t = isObj(v) ? v : {};
  const players = Array.isArray(t.players) ? t.players.flatMap(p => {
    const n = isObj(p) ? shirt(p.num) : null;
    if(n === null) return [];
    return [{num: n, name: text((p as Raw).name, 40), ...((p as Raw).fr === true ? {fr: true} : {})}];
  }).slice(0, 40) : [];
  return {name: text(t.name, 80), pts: count(t.pts), tries: count(t.tries), players};
}

/** The imported match card, or null for none. */
export function cleanCard(v: unknown): MatchCard | null {
  if(!isObj(v)) return null;
  const scoring = Array.isArray(v.scoring) ? v.scoring.flatMap(r => {
    const min = isObj(r) ? count(r.min) : null;
    return min === null ? [] : [{min, text: text((r as Raw).text, 120), score: text((r as Raw).score, 12)}];
  }).slice(0, 40) : [];
  return {date: text(v.date, 20), home: cleanCardTeam(v.home), away: cleanCardTeam(v.away), ours: v.ours === 'away' ? 'away' : 'home', scoring};
}

/** A list of ids (dismissed suggestions). */
export function cleanIds(v: unknown): string[] {
  return Array.isArray(v) ? [...new Set(v.map(validId).filter((x): x is string => !!x))].slice(0, 2000) : [];
}

/** Veo marker id → corrected seconds (Confirm). */
export function cleanVeoTimes(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if(!isObj(v)) return out;
  for(const [k, t] of Object.entries(v).slice(0, 500)){
    const id = validId(k), s = num(t, 0, 1e6);
    if(id && id.startsWith('veo-') && s !== null) out[id] = Math.round(s * 10) / 10;
  }
  return out;
}

const PROGRESS_VIEWS: readonly View[] = ['confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players'];

export function cleanProgress(v: unknown): Partial<Record<View, number>> {
  const out: Partial<Record<View, number>> = {};
  if(!isObj(v)) return out;
  for(const k of PROGRESS_VIEWS){ const s = num(v[k], 0, 1e6); if(s !== null) out[k] = Math.round(s); }
  return out;
}

/** The match doc's `progress`: email → that person's progress. */
export function cleanTeamProgress(v: unknown): Record<string, Partial<Record<View, number>>> {
  const out: Record<string, Partial<Record<View, number>>> = {};
  if(!isObj(v)) return out;
  for(const [k, p] of Object.entries(v).slice(0, 50)){
    if(k.length > 200 || !k.includes('@')) continue;
    const c = cleanProgress(p);
    if(Object.keys(c).length) out[k] = c;
  }
  return out;
}

export function cleanLines(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((l): l is string => typeof l === 'string').map(l => l.slice(0, 1000)).slice(0, 50) : [];
}

/** Which generated maps go in the deck (maps/generated.ts ids). */
export function cleanGenInDeck(v: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if(isObj(v)) for(const [k, on] of Object.entries(v)) if(/^gen-[a-z]+$/.test(k)) out[k] = on !== false;
  return out;
}

/** A list of event type keys (older builds' Players types). */
export function cleanTypes(v: unknown): string[] | null {
  return Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string' && /^[A-Za-z0-9]{1,40}$/.test(t)) : null;
}

/** The match's workflow; older builds' 'reduced' is Simple. */
export const cleanWorkflow = (v: unknown): Workflow | null =>
  v === 'reduced' ? 'simple' : v === 'simple' || v === 'default' || v === 'full' || v === 'custom' ? v : null;

/** Custom's settings (workflow.ts): known passes, types and type.detail pairs only. */
export function cleanCapture(v: unknown): Capture | null {
  if(!isObj(v)) return null;
  const list = (x: unknown, ok: (s: string) => boolean) =>
    Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string' && s.length <= 80 && ok(s)))].slice(0, 300) : [];
  return {
    passes: list(v.passes, s => /^[a-z]{2,20}$/.test(s)),
    locate: list(v.locate, isEventType),
    players: list(v.players, isEventType),
    off: list(v.off, s => { const [t, k] = s.split('.'); return isEventType(t) && def(t).attrs.some(a => a.key === k); }),
  };
}

/** The match's sport: one this build knows, else rugby (every match before
    there was a choice). */
export const cleanSport = (v: unknown): SportKey => SPORT_KEYS.find(k => k === v) ?? DEFAULT_SPORT;
/** A match date: YYYY-MM-DD, else unknown. */
export const cleanDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
/** A kick-off time: HH:MM (24-hour), else unknown. */
export const cleanTime = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '';
export const cleanName = (v: unknown) => typeof v === 'string' ? v.slice(0, 80) : '';
/** The Report's summary: free text, as typed. */
export const cleanSummary = (v: unknown) => typeof v === 'string' ? v.slice(0, 4000) : '';
