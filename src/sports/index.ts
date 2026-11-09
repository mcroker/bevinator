/* The sport being analysed. Everything that differs between sports is read
   through sport(). The match says which it is (state.sport, on the match
   doc, in saves and files; missing reads as rugby). For now there is only
   rugby, so sport() is always it; reading state.sport comes with the second
   sport (the plan's Phase 4). */

import { rugby } from './rugby';

export type { BarTone, Sport, SportMaps, SportPitch, ZoneDef } from './types';
export type { RugbyType } from './rugby/catalogue';
export type { RugbyStoppage } from './rugby/deadReasons';

/** Every sport this build knows, by its key (state.sport). */
export const SPORTS = {rugby} as const;
export type SportKey = keyof typeof SPORTS;
export const SPORT_KEYS = Object.keys(SPORTS) as SportKey[];

export const sport = () => rugby;
