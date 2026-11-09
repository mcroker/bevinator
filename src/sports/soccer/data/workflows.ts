/* Football's preset workflows (workflow.ts): what each captures. Lean:
   no Check or Timing.
   - Full: Setup, Confirm, Trace, Tag, Details, Players, Report; players
     named for every type that can have them.
   - Default: the same without Players' wider asks: players for the goals
     (`'always'`) and the shots, cards and penalty kicks (`'on'`).
   - Simple: Setup, Tag, Details, Players and Report; players for the
     goals only. */

import type { Capture, Def } from '../../../sport-sdk/data';
import { DEFS, type SoccerType } from './catalogue';

const TYPES = Object.keys(DEFS) as SoccerType[];
const def = (t: SoccerType): Def => DEFS[t];

const full = (): Capture => ({
  passes: ['setup', 'confirm', 'track', 'tag', 'review', 'players', 'stats'],
  locate: TYPES.filter(t => def(t).locate),
  players: TYPES.filter(t => def(t).players),
  off: [],
});
const byDefault = (): Capture => ({...full(), players: TYPES.filter(t => def(t).players === 'on' || def(t).players === 'always')});
const simple = (): Capture => ({...byDefault(), passes: ['setup', 'tag', 'review', 'players', 'stats'], players: TYPES.filter(t => def(t).players === 'always')});

export const WORKFLOWS = {simple, default: byDefault, full};
