/* Rugby union, as a sport plugin (SportPlugin, sports/types.ts): one line
   per field, each from its file in data/; its code in logic.ts (logic/),
   loaded on activation. The template every sport follows is in CLAUDE.md
   ("A sport plugin's layout"). */

import type { SportLogic, SportPlugin } from '../../sport-sdk/data';
import type { RugbyStats } from './logic/stats';
import { DEFS, LEGACY, MEASURED, SECTION_NAMES, type RugbyType } from './data/catalogue';
import { DEAD_REASONS, RESTART_HOWS, type RugbyStoppage } from './data/reasons';
import { ZONES } from './data/zones';
import { legacyEvent } from './data/legacy';
import { WORDS } from './data/words';
import { WEB_PANELS } from './data/webPanels';
import { WORKFLOWS } from './data/workflows';
import { PITCH } from './data/pitch';
import { MAPS } from './data/maps';
import { CUES } from './data/cues';
import { KEYS } from './data/keys';
import { PASSES } from './data/passes';
import { DEV } from './data/dev';
import { PERIODS } from './data/periods';

export const rugby = {
  key: 'rugby',
  name: 'Rugby union',
  // Veo's match data names it so (`sport: "rugby"`, checked 9 Nov 2026).
  sources: {veo: ['rugby']},
  periods: PERIODS,
  catalogue: DEFS,
  legacy: LEGACY,
  legacyEvent,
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
  passes: PASSES,
  // Typed, not inferred: inferring it would read state.ts's type, which reads SportKey, which reads this.
  logic: (): Promise<SportLogic<RugbyStats>> => import('./logic').then(m => m.rugbyLogic),
} satisfies SportPlugin<RugbyType, RugbyStoppage, RugbyStats>;
