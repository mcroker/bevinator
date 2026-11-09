/* Each tab's one list filter (Confirm, Trace, Check, Tag, Details,
   Timing, Players: ListFilter in ui/MatchList.tsx, under Events in
   View ▾). Every row has a key: an event's type, or a kind of Trace or
   Veo mark. A suggestion (an event an engine made, not yet taken) also
   needs its engine's chip on (`by:veo`, `by:rugby`), and a rejected one
   the Rejected chip: which suggestions a tab shows is by engine, never by
   type. Each tab shows its own keys and engines to start with (its
   `listKeys` in PASS_DEFS), and any chip can be turned on or off on any
   of them; "Only to do" leaves out what needs nothing. What passes it is the tab's
   one list (`listItems`): the rows under the box, and what ‹ Prev / Next ›
   and Next to do step through. An event tagged on a tab is shown there
   (`reveal`), whatever its filter said. Per window, not kept. */

import { state, type ListId, type View } from './state';
import { changed } from './store';
import type { Half, TagEvent, TrackMark } from './types';
import { CATALOGUE, CENTRE_RESTART, EVENT_TYPES, asks, def, isEventType, isRejected, isSuggested, playOnFor } from './catalogue';
import type { EngineId } from './engines/types';
import { sportLogic } from './sports';
import { engineOf, engines as allEngines, fallbackEngine } from './engines';
import { eventSeconds, listMarks, offenceTime } from './track';
import type { Span } from './clip';
import { namesPlayers } from './workflow';

export type { ListId };
const LISTS: ListId[] = ['confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players'];
/** The view's list, if it has one (the discrete and continuous passes). */
export const listOf = (view: View): ListId | null => (LISTS as View[]).includes(view) ? view as ListId : null;
export type Item = TagEvent | TrackMark;
const isMark = (x: Item): x is TrackMark => 'kind' in x;
/** Where it is: a mark's time, an event's video time (else its clock time). */
export const itemTime = (x: Item) => isMark(x) ? x.t : eventSeconds(x) ?? Infinity;

/** Everything a list can show, in match order: the events, Trace's marks
    and Veo's half markers (even a Veo half start Trace's own stands in
    for). Veo's other markers aren't rows: the events made from them are. */
export function sources(half: Half): Item[] {
  // The restart from halfway (R: the sport's centre restart, rugby's
  // kick-off) where an event that starts play was tagged is the same
  // moment twice: the event is the row.
  const kickOffs = state.events.filter(e => def(e.type).startsPlay && e.videoTime != null).map(e => e.videoTime!);
  const marks = listMarks(half).filter(m => !(m.how === CENTRE_RESTART && kickOffs.some(t => Math.abs(t - m.t) <= 2))), seen = new Set(marks.map(m => m.id));
  const all: Item[] = [...state.events.filter(e => half === 'all' || e.half === half), ...marks,
    ...state.external.filter(m => m.kind === 'period' && !seen.has(m.id) && (half === 'all' || m.half === half))];
  return all.sort((a, b) => a.half - b.half || itemTime(a) - itemTime(b));
}
/** Any row by id: an event, a Trace mark or a Veo marker. */
export const sourceById = (id: string): Item | undefined =>
  state.events.find(e => e.id === id) ?? state.marks.find(m => m.id === id) ?? state.external.find(m => m.id === id && m.kind === 'period');

/** A row's clip when the tab has none of its own for it (a row that
    isn't the pass's own kind): 3 s before to 3 s after, plus an event's playOn. */
export function plainClip(x: Item): Span | null {
  const t = isMark(x) ? x.t : x.videoTime;
  // An offence from the advantage played before its whistle.
  const from = isMark(x) ? t : offenceTime(x);
  return t == null || from == null ? null : {start: Math.max(0, from - 3), end: t + 3 + (isMark(x) ? 0 : playOnFor(x.type))};
}

/** A row's key: its event type; Veo's half marker; else the kind of Trace mark. */
export function rowKey(x: Item): string {
  if(!isMark(x)) return x.type;
  if(x.id.startsWith('veo-')) return 'veo:half';
  // A ball live with no restart named (L with no position yet, a kick-off)
  // is its own key: Trace lists it, Tag leaves it out. A dead-ball Kick
  // isn't 'kick', the kick from hand's type: each has its own chip.
  return x.kind === 'zone' ? 'position' : x.kind === 'ball' ? (x.value === 'dead' ? 'dead' : x.how ? 'restart' : 'live') : x.kind === 'kick' ? 'kick:dead' : x.kind;
}

const MARKS = [
  ['veo:half', 'Veo: half start / end'],
  ['period', 'Half start / end'], ['dead', 'Ball dead'], ['restart', 'Restart'], ['live', 'Ball live'], ['kick:dead', 'Kick (ball dead)'], ['position', 'Position'], ['clock', 'Clock'],
] as const;
/** A row key that isn't an event type: a kind of Trace mark, or Veo's half marker. */
export type MarkKey = typeof MARKS[number][0];
export const keyName = (k: string) => MARKS.find(([m]) => m === k)?.[1] ?? (isEventType(k) ? CATALOGUE[k].name : null)
  ?? (k === REJECTED ? 'Rejected' : isEngineKey(k) ? 'Suggested by '+engineName(k.slice(3)) : k);
/** Keys in the filter's order: marks, then event types as the catalogue has them. */
export const keyOrder = (k: string) => { const i = MARKS.findIndex(([m]) => m === k); return i >= 0 ? i : MARKS.length + EVENT_TYPES.indexOf(k as never); };

/* Whose suggestions a tab shows: a chip per engine (`by:<engine>`), and
   Rejected for those turned down (kept so they aren't made again). */
export const REJECTED = 'rejected';
const engineName = (id: string) => allEngines().find(g => g.id === id)?.name ?? id;
export const engineKey = (g: EngineId) => 'by:'+g;
export const isEngineKey = (k: string) => k.startsWith('by:');
/** The suggestion chips that mean something in the match: each engine with a suggestion, and Rejected if any is. */
export function suggestionKeys(half: Half): string[] {
  const evs = sources(half).filter((x): x is TagEvent => !isMark(x) && isSuggested(x));
  const engines = allEngines().map(g => g.id).filter(g => evs.some(e => engineOf(e) === g));
  return [...engines.map(engineKey), ...(evs.some(isRejected) ? [REJECTED] : [])];
}

/** Event types picked out by the catalogue: those with any of these flags,
    that a stage asks something of (`ask.confirm` / `ask.check`), that
    Setup offers players for, or named; or kinds of mark (`marks`, for
    `faint` only). A key passes if any part says so. */
export interface TypeRule {
  flags?: readonly ('stops' | 'restarts' | 'deadKick' | 'timed' | 'advantage')[];
  asks?: 'confirm' | 'check';
  players?: true;
  types?: readonly string[];
  marks?: readonly MarkKey[];
}
/** A tab's keys to start with, as data: each pass's `listKeys` in
    PASS_DEFS (ext/passes.ts), given here by `setListDefaults`. */
export interface ListSpec {
  /** Kinds of mark shown: these, or every one but `except`. */
  marks: readonly MarkKey[] | {except: readonly MarkKey[]};
  /** Event types shown: every one, or those the rule picks. */
  types: 'all' | TypeRule;
  /** Of the types and marks shown, those greyed out, as context for the tab's own rows. */
  faint?: TypeRule;
  /** Whose suggestions it shows (the rest of its events show by their type, however made). */
  engines?: readonly EngineId[];
  /** The same on the web build, where there's no Confirm or Check: its
      Review is the only place a suggestion is taken. */
  webEngines?: readonly EngineId[];
}
/** In a list's `engines`: the sport's own engines, whatever their ids. */
export const SPORT_ENGINES = 'sport';
const engineIds = (ids: readonly EngineId[]) => ids.flatMap(id => id === SPORT_ENGINES ? sportLogic().engines.map(g => g.id) : [id]);
const picks = (r: TypeRule, k: string) => isEventType(k) ? (
  !!r.flags?.some(f => !!def(k)[f]) || (!!r.asks && asks(k, r.asks).length > 0)
  || (!!r.players && namesPlayers(k)) || !!r.types?.includes(k)) : !!r.marks?.includes(k as MarkKey);

let SPECS: Partial<Record<ListId, ListSpec>> = {};
export function setListDefaults(d: Partial<Record<ListId, ListSpec>>){ SPECS = d; }
/** The web build (main.tsx) takes each list's `webEngines` where it has them. */
let web = false;
export function webListDefaults(){ web = true; }

/** The tab's default for a key: shown, hidden, or shown faint. */
function byDefault(list: ListId, k: string): boolean | 'faint' {
  const s = SPECS[list];
  if(!s || k === REJECTED) return false;
  if(isEngineKey(k)){ const ids = (web && s.webEngines) || s.engines; return !!ids && engineIds(ids).includes(k.slice(3)); }
  if(!isEventType(k) ? !(Array.isArray(s.marks) ? s.marks.includes(k as MarkKey) : !(s.marks as {except: readonly MarkKey[]}).except.includes(k as MarkKey))
    : s.types !== 'all' && !picks(s.types, k)) return false;
  return s.faint && picks(s.faint, k) ? 'faint' : true;
}

export const shown = (list: ListId, k: string) => state.listOverride[list]?.[k] ?? !!byDefault(list, k);
/** A key the tab shows greyed out, as context (its default says 'faint'). */
export const faint = (list: ListId, k: string) => byDefault(list, k) === 'faint';
/** The row's class for that. */
export const faintCls = (list: ListId, x: Item) => faint(list, rowKey(x)) ? ' faint' : '';
export function toggleShown(list: ListId, k: string){
  state.listOverride = {...state.listOverride, [list]: {...state.listOverride[list], [k]: !shown(list, k)}};
  changed();
}
/** All, or none, of these keys. */
export function showAll(list: ListId, keys: string[], on: boolean){
  state.listOverride = {...state.listOverride, [list]: {...state.listOverride[list], ...Object.fromEntries(keys.map(k => [k, on]))}};
  changed();
}
/** Shown, if it wasn't: a type just tagged on this tab. */
export function reveal(list: ListId, k: string){
  if(shown(list, k)) return;
  state.listOverride = {...state.listOverride, [list]: {...state.listOverride[list], [k]: true}};
  changed();
}
/** Back to the list's own keys. */
export function showDefaults(list: ListId){ const o = {...state.listOverride}; delete o[list]; state.listOverride = o; changed(); }

export const todoOnly = (list: ListId) => !!state.listTodo[list];
export function setTodoOnly(list: ListId, on: boolean){ state.listTodo = {...state.listTodo, [list]: on}; changed(); }

/** A suggestion's own chips: its engine's, and Rejected if it was. Anything else needs none. */
const suggestionShown = (list: ListId, x: Item) => isMark(x) || !isSuggested(x)
  || (shown(list, engineKey(engineOf(x) ?? fallbackEngine())) && (!isRejected(x) || shown(list, REJECTED)));
/** Passes the list's filter: its key shown, a suggestion's engine (and
    Rejected) too, and with Only to do, still wanting something. */
export const passes = (list: ListId, x: Item, todo: (x: Item) => boolean) =>
  shown(list, rowKey(x)) && suggestionShown(list, x) && (!todoOnly(list) || todo(x));
/** The tab's one list: every row in match order that passes its filter. */
export const listItems = (list: ListId, half: Half, todo: (x: Item) => boolean) => sources(half).filter(x => passes(list, x, todo));
