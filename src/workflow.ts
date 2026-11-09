/* The match's workflow: what it captures (`Capture`, types.ts). Simple,
   Default and Full are the sport's presets (`sport().workflows`); Custom is the
   match's own, chosen chip by chip (ui/WorkflowPopup.tsx). It's on the
   match, so everyone tagging it asks the same.

   Everything that asks reads it through one place each: the tabs
   (`passesShown`, ext/passes.ts), the details (`liveAttrs` / `asks` /
   `locateSteps` in catalogue.ts, handed `capture` here, as the catalogue
   can't read state), and who's named (`playerTypes`). */

import { state } from './state';
import { changed } from './store';
import { sport } from './sports';
import { CATALOGUE, EVENT_TYPES, PLAYER_TYPES, def, ourEvent, setCaptureSource, type EventType } from './catalogue';
import { cleanCapture, cleanTypes, cleanWorkflow } from './sanitize';
import { pushWorkflow } from './sync/sync';
import type { Capture, Preset, TagEvent, Workflow } from './types';

export const WORKFLOW_NAMES: [Workflow, string][] = [['simple', 'Simple'], ['default', 'Default'], ['full', 'Full'], ['custom', 'Custom']];

const presets = new Map<string, Capture>();
/** A preset's settings, made once per sport. */
export function preset(id: Preset): Capture {
  const k = sport().key+':'+id;
  let c = presets.get(k);
  if(!c) presets.set(k, c = sport().workflows[id]());
  return c;
}

/** What the match captures just now. */
export const capture = (): Capture =>
  state.workflow === 'custom' ? state.custom ?? preset('default') : preset(state.workflow);
setCaptureSource(capture);

/** The types Players names. */
export const playerTypes = () => capture().players;
export const namesPlayers = (t: string) => capture().players.includes(t);
/** Players asks who on this event: a type the workflow names, and ours. */
export const namesPlayersOn = (e: TagEvent) => namesPlayers(e.type) && ourEvent(e);

/** A file, autosave or older build's settings, as this build has them.
    Older builds had Full (every detail, as Full now) and Simplified
    ('reduced'), and kept the Players types on the device (`playerTypes`,
    always saved with them): their Full reads as the preset with the same
    players, else as Custom: Full's with those players, so it asks what it
    did. */
export function readWorkflow(w: unknown, custom: unknown, oldTypes?: unknown): {workflow: Workflow; custom: Capture | null} {
  const id = cleanWorkflow(w) ?? 'default', c = cleanCapture(custom);
  if(id === 'custom') return c ? {workflow: 'custom', custom: c} : {workflow: 'default', custom: null};
  const types = cleanTypes(oldTypes)?.filter(t => (PLAYER_TYPES as string[]).includes(t));
  if(id === 'full' && types){
    const base = preset('full');
    if(sameSet(types, base.players)) return {workflow: 'full', custom: c};
    return {workflow: 'custom', custom: {...base, players: types}};
  }
  return {workflow: id, custom: c};
}
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x));

/** Pick a workflow. Custom starts from the one on show, the first time. */
export function setWorkflow(w: Workflow){
  if(w === 'custom' && !state.custom) state.custom = copy(capture());
  state.workflow = w;
  pushWorkflow();
  changed();
}

const copy = (c: Capture): Capture => ({passes: [...c.passes], locate: [...c.locate], players: [...c.players], off: [...c.off]});

/** Custom, started again from a preset. */
export function customFrom(p: Preset){
  state.custom = copy(preset(p));
  state.workflow = 'custom';
  pushWorkflow();
  changed();
}

/** Turn one of Custom's settings on or off: a pass, a type placed or
    named, a detail (`off` holds those turned off). Always a new object,
    as what reads it caches by it. */
export function toggleCustom(list: keyof Capture, key: string){
  const c = copy(state.custom ?? capture());
  const has = c[list].includes(key);
  c[list] = has ? c[list].filter(k => k !== key) : [...c[list], key];
  state.custom = c;
  state.workflow = 'custom';
  pushWorkflow();
  changed();
}

/* ---- what Custom offers ---- */

/** A type's details that can be left out: not whose it was (its side) or
    its put-in, which the rest of the app reads. */
export const toggleDetails = (t: EventType) => {
  const d = def(t);
  return d.attrs.filter(a => a.role !== 'side' && a.key !== d.putIn);
};
/** The types Custom lists: those with anything to turn on or off. */
export const customTypes = () => EVENT_TYPES.filter(t =>
  !!CATALOGUE[t].locate || (PLAYER_TYPES as string[]).includes(t) || toggleDetails(t).length > 0);
