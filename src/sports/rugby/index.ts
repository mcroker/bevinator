/* Rugby union, as a sport plugin (sports/types.ts SportPlugin): its data
   here, its code in logic.ts, loaded on activation. */

import type { SportLogic, SportPlugin } from '../../sport-sdk/data';
import type { RugbyStats } from './stats';
import { DEFS, LEGACY, MEASURED, SECTION_NAMES, type RugbyType } from './catalogue';
import { DEAD_REASONS, RESTART_HOWS, type RugbyStoppage } from './deadReasons';
import { ZONES } from './zones';
import { legacyEvent } from './legacy';
import { WORDS } from './words';
import { WEB_PANELS } from './webPanels';
import { WORKFLOWS } from './workflows';
import { PITCH } from './pitch';
import { MAPS } from './maps';
import { CUES } from './cues';
import { KEYS } from './keys';

export const rugby = {
  key: 'rugby',
  name: 'Rugby union',
  catalogue: DEFS,
  legacy: LEGACY,
  legacyEvent,
  sections: SECTION_NAMES,
  measured: MEASURED,
  words: WORDS,
  webPanels: WEB_PANELS,
  // A half start, a lineout, a scrum, a try and its conversion, H2's start.
  dev: {harnessMarkers: [
    {label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420},
    {label: 'Try', seconds: 500}, {label: 'Conversion', seconds: 560}, {label: 'Half start', seconds: 2700},
  ]},
  deadReasons: DEAD_REASONS,
  restarts: RESTART_HOWS,
  zones: ZONES,
  workflows: WORKFLOWS,
  pitch: PITCH,
  maps: MAPS,
  keys: KEYS,
  cues: CUES,
  passes: {
    // Check: the offences and turnovers a dead ball can be; its list, the events the rules make from Trace's clicks.
    check: {big: ['penalty', 'freeKick', 'handlingError', 'turnover'], list: ['turnover', 'entry22', 'handlingError']},
    // Timing: a ruck follows a tackle.
    rucks: {big: ['tackle']},
  },
  // Typed, not inferred: inferring it would read state.ts's type, which reads SportKey, which reads this.
  logic: (): Promise<SportLogic<RugbyStats>> => import('./logic').then(m => m.rugbyLogic),
} satisfies SportPlugin<RugbyType, RugbyStoppage, RugbyStats>;
