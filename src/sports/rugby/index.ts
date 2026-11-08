/* Rugby union, as a sport config (sports/types.ts). */

import type { Sport } from '../types';
import { DEFS, LEGACY, MEASURED, SECTION_NAMES, type RugbyType } from './catalogue';

export const rugby = {
  key: 'rugby',
  name: 'Rugby union',
  catalogue: DEFS,
  legacy: LEGACY,
  sections: SECTION_NAMES,
  measured: MEASURED,
} satisfies Sport<RugbyType>;
