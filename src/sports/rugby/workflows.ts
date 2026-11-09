/* Rugby's preset workflows (workflow.ts): what each captures. Full is
   every pass and everything the catalogue asks; Simple is Tag and Details
   (with Setup and Report), every placed type still placed, no players
   named, and an offence or error recorded as one without its kind. */

import type { Capture } from '../../types';
import type { Def } from '../../catalogue';
import { DEFS, type RugbyType } from './catalogue';

const TYPES = Object.keys(DEFS) as RugbyType[];
const def = (t: RugbyType): Def => DEFS[t];

const full = (): Capture => ({
  passes: ['setup', 'confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players', 'stats'],
  locate: TYPES.filter(t => def(t).locate),
  players: TYPES.filter(t => def(t).players === 'on'),
  off: [],
});

const simple = (): Capture => ({
  ...full(),
  passes: ['setup', 'tag', 'review', 'stats'],
  players: [],
  // That it was a penalty or a handling error, not which offence or kind.
  off: ['penalty.reason', 'handlingError.kind'],
});

export const WORKFLOWS = {simple, full};
