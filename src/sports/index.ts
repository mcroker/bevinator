/* The sports this build knows, each a plugin (SportPlugin, sports/types.ts):
   one module per sport, sports/<sport>/index.ts, and one line in SPORTS.
   Nothing else in the app imports a sport's own modules.

   A plugin is two halves, loaded at two times:
   - its data (sport()), read as the app's modules load (catalogue.ts,
     track.ts, …): so the sport is chosen before they are (useSport);
   - its code (sportLogic()), which reads those modules: loaded after them,
     once, by activateSport (startApp; the tests' setup).

   The match says its sport (state.sport, on the match doc, in saves and
   files; missing reads as the default). Each entry chooses the plugin
   before it imports the app, from what it knows of the match (the
   address, a stored choice, the source), and a match found to be of
   another sport once loaded reloads the page into it (isPageSport,
   onOtherSport). */

import { rugby } from './rugby';
import { soccer } from './soccer';
import type { Sport, SportLogic, SportPlugin } from './types';

export type { SportPeriods } from './types';
export type { BarTone, CueDef, PlayerColumn, Sport, SportLogic, SportMaps, SportPitch, SportPlugin, ZoneDef } from './types';

/** Every sport this build knows, by its key (state.sport). */
export type SportKey = 'rugby' | 'soccer';
/* Typed by hand, not `typeof`: a plugin's type reads its code's, which
   reads state.ts's, which reads SportKey. */
export const SPORTS: Record<SportKey, SportPlugin<any, any, any>> = {rugby, soccer};
export const SPORT_KEYS = Object.keys(SPORTS) as SportKey[];
/** A match that doesn't say its sport (every match from before there was a choice). */
export const DEFAULT_SPORT: SportKey = 'rugby';

let plugin: SportPlugin<any, any, any> = rugby;
let read = false;
let logic: {of: SportPlugin<any, any, any>; code: SportLogic} | undefined;

/** The key of the sport this page runs (a plugin's, so the stub's too). */
export const pageSport = (): string => plugin.key;

/** What this page does with a match of another sport: reload into it, or
    refuse one this build doesn't know (null). Each entry sets it. */
export type OtherSport = (key: SportKey | null) => void;
let other: OtherSport | null = null;
export const onOtherSport = (fn: OtherSport | null) => { other = fn; };

/** A loaded match's sport (raw, so untrusted): true when it's this page's,
    else the entry's handler runs and the match must not be applied (its
    events are another catalogue's). Missing is the default sport (every
    match from before there was a choice). With no handler (the tests,
    tools reading files), any match is read on this page's sport. */
/** A match's sport as stored (raw): missing is the default; unknown stays as given. */
export const matchSport = (v: unknown): string => v === undefined || v === null || v === '' ? DEFAULT_SPORT : String(v).slice(0, 20);

export function isPageSport(v: unknown): boolean {
  const k = matchSport(v);
  if(k === plugin.key || !other) return true;
  other(SPORT_KEYS.find(s => s === k) ?? null);
  return false;
}

/** The sport a video source says a recording is, by each plugin's `sources`; null when none claims it. */
export const sportFromSource = (source: string, value: unknown): SportKey | null =>
  typeof value === 'string' ? SPORT_KEYS.find(k => SPORTS[k].sources?.[source]?.includes(value.toLowerCase())) ?? null : null;

/** A sport key from an address or a store, if this build knows it. */
export const knownSport = (v: unknown): SportKey | null => SPORT_KEYS.find(k => k === v) ?? null;

/** The sport's data. */
export const sport = (): Sport => { read = true; return plugin; };

/** Choose the sport, before the app's modules load: they read its data as
    they do, so a change after that would leave them on the old one. */
export function useSport(p: SportPlugin<any, any, any>){
  if(p === plugin) return;
  if(read) throw new Error('useSport('+p.key+'): the app has already read '+plugin.key+"'s data");
  plugin = p; logic = undefined;
}

/** Load the sport's code. Every way in awaits it before running the app. */
export async function activateSport(){
  if(logic?.of === plugin) return;
  const of = plugin, code = await of.logic();
  /* Shared code sees the sport's numbers as MatchStats: computeStats hands
     every hook the sport's own numbers, so each gets what it was written for. */
  logic = {of, code: code as unknown as SportLogic};
}

/** The sport's code: its numbers, reports, engines, … (SportLogic). */
export function sportLogic(): SportLogic {
  if(logic?.of !== plugin) throw new Error('sportLogic() before activateSport()');
  return logic.code;
}
