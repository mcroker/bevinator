/* The sports this build knows, each a plugin (SportPlugin, sports/types.ts):
   one module per sport, sports/<sport>/index.ts, and one line in SPORTS.
   Nothing else in the app imports a sport's own modules.

   A plugin is two halves, loaded at two times:
   - its data (sport()), read as the app's modules load (catalogue.ts,
     track.ts, …): so the sport is chosen before they are (useSport);
   - its code (sportLogic()), which reads those modules: loaded after them,
     once, by activateSport (startApp; the tests' setup).

   The match says its sport (state.sport, on the match doc, in saves and
   files; missing reads as rugby). For now every match is rugby; choosing
   the plugin from state.sport comes with the second sport (the plan's
   Phase 4). */

import { rugby } from './rugby';
import type { Sport, SportLogic, SportPlugin } from './types';

export type { BarTone, CueDef, PlayerColumn, Sport, SportLogic, SportMaps, SportPitch, SportPlugin, ZoneDef } from './types';

/** Every sport this build knows, by its key (state.sport). */
export type SportKey = 'rugby';
/* Typed by hand, not `typeof`: a plugin's type reads its code's, which
   reads state.ts's, which reads SportKey. */
export const SPORTS: Record<SportKey, SportPlugin<any, any, any>> = {rugby};
export const SPORT_KEYS = Object.keys(SPORTS) as SportKey[];
/** A match that doesn't say its sport (every match from before there was a choice). */
export const DEFAULT_SPORT: SportKey = 'rugby';

let plugin: SportPlugin<any, any, any> = rugby;
let read = false;
let logic: {of: SportPlugin<any, any, any>; code: SportLogic} | undefined;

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
