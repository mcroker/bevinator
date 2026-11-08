/* Each tab's one list filter (Confirm, Trace, Check, Tag, Details,
   Timing, Players: ListFilter in ui/MatchList.tsx, under Events in
   View ▾). Every row has a key: an
   event's type, or a kind of Trace or Veo mark. Each tab shows its own
   keys to start with, and any key can be shown or hidden on any of them;
   "Only to do" leaves out what needs nothing. What passes it is the tab's
   one list (`listItems`): the rows under the box, and what ‹ Prev / Next ›
   and Next to do step through. An event tagged on a tab is shown there
   (`reveal`), whatever its filter said. Per window, not kept. */

import { state, type ListId, type View } from './state';
import { changed } from './store';
import type { Half, TagEvent, TrackMark } from './types';
import { CATALOGUE, EVENT_TYPES, def, isEventType, playOnFor } from './catalogue';
import { eventSeconds, marksIn, offenceTime } from './track';
import type { Span } from './clip';

export type { ListId };
const LISTS: ListId[] = ['confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players'];
/** The view's list, if it has one (the discrete and continuous passes). */
export const listOf = (view: View): ListId | null => (LISTS as View[]).includes(view) ? view as ListId : null;
export type Item = TagEvent | TrackMark;
const isMark = (x: Item): x is TrackMark => 'kind' in x;
/** Where it is: a mark's time, an event's video time (else its clock time). */
export const itemTime = (x: Item) => isMark(x) ? x.t : eventSeconds(x) ?? Infinity;

/** Everything a list can show, in match order: the events, Trace's marks
    and Veo's (even a Veo half start Trace's own stands in for). */
export function sources(half: Half): Item[] {
  const marks = marksIn(half), seen = new Set(marks.map(m => m.id));
  const all: Item[] = [...state.events.filter(e => half === 'all' || e.half === half), ...marks,
    ...state.external.filter(m => !seen.has(m.id) && (half === 'all' || m.half === half))];
  return all.sort((a, b) => a.half - b.half || itemTime(a) - itemTime(b));
}
/** Any row by id: an event, a Trace mark or a Veo marker. */
export const sourceById = (id: string): Item | undefined =>
  state.events.find(e => e.id === id) ?? state.marks.find(m => m.id === id) ?? state.external.find(m => m.id === id);

/** A row's clip when the tab has none of its own for it (a row that
    isn't the pass's own kind): 3 s before to 3 s after, plus an event's playOn. */
export function plainClip(x: Item): Span | null {
  const t = isMark(x) ? x.t : x.videoTime;
  // An offence from the advantage played before its whistle.
  const from = isMark(x) ? t : offenceTime(x);
  return t == null || from == null ? null : {start: Math.max(0, from - 3), end: t + 3 + (isMark(x) ? 0 : playOnFor(x.type))};
}

/** A row's key: its event type; a Veo marker by what it marks; else the
    kind of Trace mark. */
export function rowKey(x: Item): string {
  if(!isMark(x)) return x.type;
  if(x.id.startsWith('veo-')) return 'veo:'+(x.id.startsWith('veo-lo-') ? 'lineout' : x.id.startsWith('veo-sc-') ? 'scrum'
    : x.id.startsWith('veo-half-') ? 'half' : x.label === 'Conversion' ? 'conversion' : 'try');
  return x.kind === 'zone' ? 'position' : x.kind === 'ball' ? (x.value === 'dead' ? 'dead' : 'restart') : x.kind;
}

const MARKS: [string, string][] = [
  ['veo:half', 'Veo: half start / end'], ['veo:lineout', 'Veo: lineout'], ['veo:scrum', 'Veo: scrum'], ['veo:try', 'Veo: try'], ['veo:conversion', 'Veo: conversion'],
  ['period', 'Half start / end'], ['dead', 'Ball dead'], ['restart', 'Restart'], ['kick', 'Kick (ball dead)'], ['position', 'Position'], ['clock', 'Clock'],
];
export const keyName = (k: string) => MARKS.find(([m]) => m === k)?.[1] ?? (isEventType(k) ? CATALOGUE[k].name : k);
/** Keys in the filter's order: marks, then event types as the catalogue has them. */
export const keyOrder = (k: string) => { const i = MARKS.findIndex(([m]) => m === k); return i >= 0 ? i : MARKS.length + EVENT_TYPES.indexOf(k as never); };

/* Each list's keys to start with: Confirm Veo's markers (and half starts
   and ends, which it can mark too); Trace its own
   marks (and Advantage, which it marks); Check what Trace gave (dead
   balls, turnovers, 22m entries, knock-ons); Tag every event, with Trace's
   frame (halves, dead balls, restarts) between; Details every event and
   Trace's frame round them, not each position (nor Veo's own markers,
   which its events stand for); Timing the types it times; Players those
   chosen in Setup. */
const DEFAULTS: Record<ListId, (k: string) => boolean> = {
  confirm: k => k.startsWith('veo:') || k === 'period',
  track: k => !isEventType(k) || k === 'advantage',
  check: k => ['dead', 'turnover', 'entry22', 'handlingError'].includes(k),
  tag: k => isEventType(k) || ['period', 'dead', 'restart', 'veo:half', 'veo:try', 'veo:conversion'].includes(k),
  review: k => !k.startsWith('veo:') && k !== 'position' && k !== 'clock',
  rucks: k => isEventType(k) && !!def(k).timed,
  players: k => isEventType(k) && state.playerTypes.includes(k),
};

export const shown = (list: ListId, k: string) => state.listOverride[list]?.[k] ?? DEFAULTS[list](k);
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

/** Passes the list's filter: its key shown, and with Only to do, still wanting something. */
export const passes = (list: ListId, x: Item, todo: (x: Item) => boolean) => shown(list, rowKey(x)) && (!todoOnly(list) || todo(x));
/** The tab's one list: every row in match order that passes its filter. */
export const listItems = (list: ListId, half: Half, todo: (x: Item) => boolean) => sources(half).filter(x => passes(list, x, todo));
