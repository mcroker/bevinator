/* ---------------------------------------------------------------
   RUNNING THE ENGINES — the same for every engine (types.ts)
   Every engine's rules run on every change, kept in line with their
   evidence. A suggestion follows its evidence while it's open, and goes
   when the evidence does. Decided, it's left alone for good: taken
   (`verdict: 'accepted'`, its values the answer) or rejected
   (`verdict: 'rejected'`, kept with its `auto` so the engine never makes
   it again, counted nowhere, shown only when a tab's filter asks; Restore
   reopens it). A fill guess rejected on a tagged event is `declined` on it.
   Nothing here knows any one engine.
---------------------------------------------------------------- */

import { state } from '../state';
import type { TagEvent } from '../types';
import { isOpenSuggestion, isRejected, isSuggested } from '../catalogue';
import { markRejected, saveEdit } from '../tagging';
import { deleteEvent, patchEvent, pushDismissed, putEvent } from '../sync/sync';
import { blanks } from '../infer';
import { withTrackCache } from '../track';
import type { Engine, EngineId, Made, Rule } from './types';
import { VEO } from './veo';
import { sportLogic } from '../sports';

export type { EngineId } from './types';
export { setCameraLook, cameraCentredAfter } from './veo';

/** Every engine, in the filter's order: Veo's, then the sport's. Read when
    the rules run, not when this loads, as the sport's engines read the app. */
export { fallbackEngine };
export const engines = (): Engine[] => [VEO, ...sportLogic().engines];
const rulesOf = <K extends Rule['kind']>(kind: K) =>
  engines().flatMap(g => g.rules.filter((r): r is Extract<Rule, {kind: K}> => r.kind === kind).map(r => ({g, r})));
const ruleById = (id?: string) => id ? engines().flatMap(g => g.rules.map(r => ({g, r}))).find(x => x.r.id === id) : undefined;

/** An engine for a suggestion none claims (an older build's): the sport's first. */
const fallbackEngine = () => sportLogic().engines[0]?.id ?? VEO.id;

/** The engine an event's suggestion (or the event itself) came from. */
export function engineOf(e: TagEvent): EngineId | undefined {
  const g = ruleById(e.auto?.rule)?.g ?? engines().find(x => x.id === e.by || x.oldBy?.includes(e.by ?? ''));
  return g?.id;
}

/** Why it was suggested: its engine's own words for it, else its rule's reason. */
export function suggestionReason(e: TagEvent): string {
  const x = ruleById(e.auto?.rule);
  return (x && x.g.explain?.(e)) ?? x?.r.why ?? 'from Track';
}
export const suggestionWhy = (e: TagEvent) => 'Suggested: '+suggestionReason(e);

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

/* Older builds kept a rejected fill guess as `no-<rule>-<event id>` in
   state.dismissed; still read, never written. */
const oldFillKey = (rule: string, id: string) => 'no-'+rule+'-'+id;
const declined = (e: TagEvent, rule: string) => !!e.declined?.includes(rule) || state.dismissed.includes(oldFillKey(rule, e.id));

/** Bring the fill guesses into line. A suggestion with no rule (an older
    build's) is left as it is. A type takes the first fill rule that applies. */
/* A guess only sets an event's `auto`, which Trace's play doesn't read
   (a guessed winner doesn't count): worked out once for every guess. */
function fillEvents(): number { return withTrackCache(fillAll); }
function fillAll(): number {
  let n = 0;
  const fills = rulesOf('fill');
  for(const e of state.events){
    if(isSuggested(e) || (e.auto && !e.auto.rule)) continue;
    const x = fills.find(f => f.r.applies(e));
    const g = x && !declined(e, x.r.id) ? blanks(e, x.r.guess(e)) : null;
    const want = g && x ? {...g, rule: x.r.id} : null;
    if(same(want, e.auto)) continue;
    logChange('fill', e.id, e.auto, want);
    if(want) e.auto = want; else delete e.auto;
    patchEvent(e.id, {auto: want});
    n++;
  }
  return n;
}

/** Bring the made suggestions into line with their evidence. */
function makeEvents(): number {
  const want: Made[] = [];
  const ready = new Set(engines().filter(g => !g.ready || g.ready()).map(g => g.id));
  // The rules only read: Trace's play worked out once for all of them.
  withTrackCache(() => { for(const {g, r} of rulesOf('make')){
    const out: Made[] = [];
    r.make(out);
    for(const w of out){ w.auto.rule = r.id; w.by = g.id; }
    want.push(...out);
  } });
  const ids = new Set(want.map(w => w.id));
  let n = 0;
  // An open suggestion whose evidence has gone goes too (unless its engine's
  // evidence hasn't loaded: then it's unknown, not gone). A decided one stays.
  for(const e of state.events.filter(e => e.id.startsWith('auto-') && isOpenSuggestion(e) && !e.verdict && !ids.has(e.id)
    && ready.has(engineOf(e) ?? fallbackEngine()))){
    state.events = state.events.filter(x => x !== e);
    logChange('remove', e.id, e.auto, null);
    deleteEvent(e.id);
    n++;
  }
  for(const w of want){
    // Taken out by an older build: not made again.
    if(state.dismissed.includes(w.id)) continue;
    const have = state.events.find(e => e.id === w.id);
    if(!have){
      logChange('make', w.id, null, w.auto);
      state.events.push(w);
      putEvent(w);
      n++;
      continue;
    }
    if(!have.by){ have.by = w.by; patchEvent(have.id, {by: w.by}); n++; }
    // Decided (taken, or rejected): never touched again.
    if(have.verdict || !isSuggested(have)) continue;
    // Still open: it follows its evidence, but a time moved by hand stays where it was put.
    if(have.auto?.moved) Object.assign(w, {auto: {...w.auto, moved: true}, videoTime: have.videoTime, time: have.time, half: have.half});
    // Whose it was, once the evidence tells (or no longer does).
    if(!same(have.needs, w.needs)){
      if(w.needs) have.needs = w.needs; else delete have.needs;
      patchEvent(have.id, {needs: w.needs ?? null});
      n++;
    }
    if(!same(have.auto, w.auto) || have.videoTime !== w.videoTime || have.time !== w.time){
      logChange('follow', have.id, {auto: have.auto, videoTime: have.videoTime, time: have.time}, {auto: w.auto, videoTime: w.videoTime, time: w.time});
      Object.assign(have, {auto: w.auto, videoTime: w.videoTime, time: w.time, half: w.half});
      patchEvent(have.id, {auto: w.auto, videoTime: w.videoTime, time: w.time, half: w.half});
      n++;
    }
  }
  return n;
}

/** Events made for real (not suggestions): made once, never changed. */
function realEvents(): number {
  let n = 0;
  for(const {g, r} of rulesOf('real')){
    const out: TagEvent[] = [];
    r.make(out);
    for(const w of out){
      if(state.dismissed.includes(w.id) || state.events.some(e => e.id === w.id)) continue;
      w.by = g.id;
      logChange('real', w.id, null, w);
      state.events.push(w);
      putEvent(w);
      n++;
    }
  }
  return n;
}

/* Two records of one thing folded into one (merge rules): what `into`
   leaves blank is taken from `from` (its outcome, details, places, players,
   time), then `from` goes, dismissed so no rule makes it again. An open
   suggestion given an answer that way is taken: it was answered. */
function mergeEvents(): number {
  let n = 0;
  for(const {r} of rulesOf('merge')) for(const {from, into} of r.pairs()){
    const a = state.events.find(e => e.id === from), b = state.events.find(e => e.id === into);
    if(!a || !b || a === b) continue;
    const answered = !!a.outcome && !isSuggested(a);
    if(!b.outcome && a.outcome) b.outcome = a.outcome;
    for(const [k, v] of Object.entries(a.attrs ?? {})) if(!b.attrs?.[k]) b.attrs = {...b.attrs, [k]: v};
    if(!b.pos && a.pos) b.pos = a.pos;
    if(!b.end && a.end) b.end = a.end;
    if(b.dur == null && a.dur != null) b.dur = a.dur;
    if(!b.players?.length && a.players?.length) b.players = a.players;
    if(b.needs){ const left = b.needs.filter(k => !b.attrs?.[k]); if(left.length) b.needs = left; else delete b.needs; }
    logChange('merge', a.id, null, b.id);
    state.events = state.events.filter(e => e !== a);
    deleteEvent(a.id);
    if(a.id.startsWith('auto-') && !state.dismissed.includes(a.id)){ state.dismissed.push(a.id); pushDismissed(); }
    patchEvent(b.id, {outcome: b.outcome ?? null, attrs: b.attrs ?? null, pos: b.pos ?? null, end: b.end ?? null, dur: b.dur ?? null,
      players: b.players ?? null, needs: b.needs ?? null});
    if(answered && isOpenSuggestion(b)) acceptSuggestion(b);
    n++;
  }
  return n;
}

/* Events from before an event said what made it, or when `by` named the
   rule: their engine, by their id or old `by`. */
function backfillBy(): number {
  let n = 0;
  for(const e of state.events){
    const g = engines().find(x => (!e.by && x.idPrefix?.test(e.id)) || (!!e.by && x.oldBy?.includes(e.by)));
    if(!g || e.by === g.id) continue;
    e.by = g.id;
    patchEvent(e.id, {by: g.id});
    n++;
  }
  return n;
}

/** Run every engine over the match. Returns how many suggestions were
    made or changed. */
export function suggestFromTrack(): number {
  suggestLog.length = 0;
  // Fill rules read possession: none until Track has some.
  // Merged first: a record about to go mustn't stand in for the other (taggedNear).
  return mergeEvents() + (state.marks.some(m => m.kind === 'zone') ? fillEvents() : 0) + makeEvents() + realEvents() + backfillBy();
}

export const hasSuggestion = (e: TagEvent) => !!e.auto && !isRejected(e);

/** Take a suggestion: it becomes the answer. */
export function acceptSuggestion(e: TagEvent){
  if(!e.auto || isRejected(e)) return;
  if(e.auto.outcome && !e.outcome) e.outcome = e.auto.outcome;
  if(e.auto.attrs) e.attrs = {...e.auto.attrs, ...e.attrs};
  // What the guess answered is no longer a question (a penalty's whose,
  // left in `needs`): kept there, it would stay to do though answered.
  const had = e.needs;
  if(had){ const left = had.filter(k => !e.attrs?.[k]); if(left.length) e.needs = left; else delete e.needs; }
  const madeOne = isSuggested(e);
  delete e.auto;
  if(madeOne) e.verdict = 'accepted';
  saveEdit(e);
  patchEvent(e.id, {auto: null, ...(madeOne ? {verdict: 'accepted'} : {}), ...(had && had !== e.needs ? {needs: e.needs ?? null} : {})});
}

export function acceptAll(): number {
  const list = state.events.filter(hasSuggestion);
  list.forEach(acceptSuggestion);
  return list.length;
}

/** Reject a suggestion. A made one stays, rejected, so its engine never
    makes it again (Restore reopens it); a guess on a tagged event is
    declined there for good. Undoable. */
export function rejectSuggestion(e: TagEvent){
  if(!e.auto || isRejected(e)) return;
  if(isSuggested(e)) return markRejected(e);
  if(e.auto.rule && !e.declined?.includes(e.auto.rule)){
    e.declined = [...e.declined ?? [], e.auto.rule];
    patchEvent(e.id, {declined: e.declined});
  }
  delete e.auto;
  patchEvent(e.id, {auto: null});
}

/** A rejected suggestion back to an open one. */
export function restoreSuggestion(e: TagEvent){
  if(!isRejected(e)) return;
  delete e.verdict;
  patchEvent(e.id, {verdict: null});
}
