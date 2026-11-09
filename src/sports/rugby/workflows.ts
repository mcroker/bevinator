/* Rugby's preset workflows (workflow.ts): what each captures.
   - Full: every pass, everything the catalogue asks, and players named
     for every type that can have them (`players`).
   - Default (a new match): Full, but players named only for the scores
     (`players: 'always'`) and the penalty (`'on'`), and no lineout zone.
   - Simple: Setup, Tag, Details, Players and Report; kicks not placed
     (a kick from hand's from and to, where a kick-off or drop-out landed),
     the rest placed as ever; players named for the scores only; and a
     penalty, free kick, handling error or lineout without its offence,
     kind or zone. */

import type { Capture } from '../../types';
import type { Def } from '../../catalogue';
import { DEFS, type RugbyType } from './catalogue';

const TYPES = Object.keys(DEFS) as RugbyType[];
const def = (t: RugbyType): Def => DEFS[t];

const ALL_PASSES = ['setup', 'confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players', 'stats'];

const full = (): Capture => ({
  passes: ALL_PASSES,
  locate: TYPES.filter(t => def(t).locate),
  players: TYPES.filter(t => def(t).players),
  off: [],
});

// Where on the line our throw went: Full only.
const LINEOUT_ZONE = 'lineout.zone';

const byDefault = (): Capture => ({
  ...full(),
  players: TYPES.filter(t => def(t).players === 'on' || def(t).players === 'always'),
  off: [LINEOUT_ZONE],
});

// Kicks in play and restarts: where they went from and to. Not in Simple.
const KICKS_PLACED: RugbyType[] = ['kick', 'kickOff', 'dropOut'];

const simple = (): Capture => ({
  ...byDefault(),
  // Players for the scores alone.
  passes: ['setup', 'tag', 'review', 'players', 'stats'],
  locate: byDefault().locate.filter(t => !KICKS_PLACED.includes(t as RugbyType)),
  players: TYPES.filter(t => def(t).players === 'always'),
  // That it was a penalty, free kick or handling error, not which offence or kind.
  off: [LINEOUT_ZONE, 'penalty.reason', 'freeKick.reason', 'handlingError.kind'],
});

export const WORKFLOWS = {simple, default: byDefault, full};
