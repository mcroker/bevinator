/* The sport being analysed. Everything that differs between sports is read
   through sport(); for now there is only rugby (the match's own sport
   comes with Phase 2 of the plan: state.sport). */

import { rugby } from './rugby';

export type { BarTone, Sport, ZoneDef } from './types';
export type { RugbyType } from './rugby/catalogue';
export type { RugbyStoppage } from './rugby/deadReasons';

export const sport = () => rugby;
