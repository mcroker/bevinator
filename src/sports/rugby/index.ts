/* Rugby union, as a sport config (sports/types.ts). */

import type { Sport } from '../types';
import { DEFS, LEGACY, MEASURED, SECTION_NAMES, type RugbyType } from './catalogue';
import { DEAD_REASONS, RESTART_HOWS, type RugbyStoppage } from './deadReasons';
import { ZONES } from './zones';
import { legacyEvent } from './legacy';
import { WORDS } from './words';
import { WORKFLOWS } from './workflows';
import { PITCH } from './pitch';
import { MAPS } from './maps';

export const rugby = {
  key: 'rugby',
  name: 'Rugby union',
  catalogue: DEFS,
  legacy: LEGACY,
  legacyEvent,
  sections: SECTION_NAMES,
  measured: MEASURED,
  words: WORDS,
  deadReasons: DEAD_REASONS,
  restarts: RESTART_HOWS,
  zones: ZONES,
  workflows: WORKFLOWS,
  pitch: PITCH,
  maps: MAPS,
} satisfies Sport<RugbyType, RugbyStoppage>;
