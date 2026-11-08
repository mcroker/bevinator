/* ---------------------------------------------------------------
   SUGGESTIONS — the engine
   Runs the sport's suggestion rules (sports/rugby/rules.ts for rugby,
   through sportLogic().rules) over the match and keeps what they suggest in
   line with the evidence: made, followed, removed when the evidence goes,
   taken or rejected. These are offered as suggestions (event.auto) to
   confirm; stats ignore them until accepted.
---------------------------------------------------------------- */

import { state } from './state';
import type { Stoppage, TagEvent, TrackMark } from './types';
import { def, isSuggested } from './catalogue';
import { isExternal } from './track';
import { saveEdit, settleSource } from './tagging';
import { deleteEvent, patchEvent, pushDismissed, putEvent } from './sync/sync';
import { validId } from './ids';
import { sportLogic } from './sports/logic';
import type { Guess, Made, Why } from './evidence';

export { setCameraLook, type Why } from './evidence';

/* Why the ball went dead: every reason the evidence allows, most likely
   first (the sport's ranking), and the likeliest. */
export const deadReasons = (dead: TrackMark): Why<Stoppage>[] => sportLogic().rules.deadReasons(dead);
export const stoppageGuess = (dead: TrackMark): Why<Stoppage> | null => deadReasons(dead)[0] ?? null;

/** A guess cut to what isn't answered already; null if that's nothing. */
function blanks(e: TagEvent, g: Guess | null): Guess | null {
  if(!g) return null;
  const out: Guess = {};
  if(g.outcome && !e.outcome && def(e.type).outcomes.some(o => o.key === g.outcome)) out.outcome = g.outcome;
  for(const [k, v] of Object.entries(g.attrs ?? {})) if(!e.attrs?.[k]) (out.attrs ??= {})[k] = v;
  return out.outcome || out.attrs ? out : null;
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

function realEvents(): number {
  let n = 0;
  for(const r of sportLogic().rules.real){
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


/** Why it was suggested: its rule's reason. */
export function suggestionReason(e: TagEvent): string {
  const {fill, make} = sportLogic().rules;
  const r = e.auto?.rule && [...fill, ...make].find(x => x.id === e.auto!.rule);
  // A rule may say more for one event (a Veo score: which evidence gave its side).
  const own = r && 'reason' in r ? r.reason?.(e) : undefined;
  return own ?? (r ? r.why : 'from Track');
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
    const r = sportLogic().rules.fill.find(x => x.applies(e));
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
  const make = sportLogic().rules.make;
  const fromVeo = (rule?: string) => !!make.find(r => r.id === rule)?.fromVeo;
  for(const r of make){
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
  let n = 0;
  for(const e of state.events.filter(e => e.id.startsWith('auto-') && isSuggested(e) && !ids.has(e.id)
    && (veoKnown || !fromVeo(e.auto?.rule)))){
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
    if(!fromVeo(w.auto.rule) && state.events.some(e => e.type === w.type && e.auto?.from === w.auto.from)) continue;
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

