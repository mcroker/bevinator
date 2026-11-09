/* Football (key `soccer`), as a sport plugin (SportPlugin, sports/types.ts):
   one line per field, each from its file in data/; its code in logic.ts
   (logic/), loaded on activation. Lean to start: Setup, Confirm, Trace,
   Tag, Details, Players and Report; no Check or Timing, and no engine of
   its own (Veo's suggests from its markers). */

import type { SportLogic, SportPlugin } from '../../sport-sdk/data';
import type { SoccerStats } from './logic/stats';
import { DEFS, LEGACY, MEASURED, SECTION_NAMES, type SoccerType } from './data/catalogue';
import { DEAD_REASONS, RESTART_HOWS, type SoccerStoppage } from './data/reasons';
import { ZONES } from './data/zones';
import { WORDS } from './data/words';
import { WEB_PANELS } from './data/webPanels';
import { WORKFLOWS } from './data/workflows';
import { PITCH } from './data/pitch';
import { MAPS } from './data/maps';
import { CUES } from './data/cues';
import { KEYS } from './data/keys';
import { DEV } from './data/dev';

export const soccer = {
  key: 'soccer',
  name: 'Football',
  // Veo's match data names it so (`sport: "football"`, read 9 Nov 2026).
  sources: {veo: ['football', 'soccer']},
  // Two halves; extra time can make four.
  periods: {count: 2, max: 4},
  catalogue: DEFS,
  legacy: LEGACY,
  sections: SECTION_NAMES,
  measured: MEASURED,
  words: WORDS,
  webPanels: WEB_PANELS,
  dev: DEV,
  deadReasons: DEAD_REASONS,
  restarts: RESTART_HOWS,
  zones: ZONES,
  workflows: WORKFLOWS,
  pitch: PITCH,
  maps: MAPS,
  keys: KEYS,
  cues: CUES,
  // Typed, not inferred: inferring it would read state.ts's type, which reads SportKey, which reads this.
  logic: (): Promise<SportLogic<SoccerStats>> => import('./logic').then(m => m.soccerLogic),
} satisfies SportPlugin<SoccerType, SoccerStoppage, SoccerStats>;
