/* Rugby union, as a sport config (sports/types.ts). */

import type { Sport } from '../types';
import { DEFS, LEGACY, MEASURED, SECTION_NAMES, type RugbyType } from './catalogue';
import { DEAD_REASONS, type RugbyStoppage } from './deadReasons';
import { ZONES } from './zones';
import { WORKFLOWS } from './workflows';

export const rugby = {
  key: 'rugby',
  name: 'Rugby union',
  catalogue: DEFS,
  legacy: LEGACY,
  sections: SECTION_NAMES,
  measured: MEASURED,
  deadReasons: DEAD_REASONS,
  zones: ZONES,
  workflows: WORKFLOWS,
} satisfies Sport<RugbyType, RugbyStoppage>;
