/* The sport SDK: what a sport's code may import from the app (its
   numbers, metrics, engines, guessers, generated maps: everything its
   plugin's `logic` loads). Loaded after the app's modules, so it can hand
   on the app's helpers. The data half (./data.ts) is everything a sport's
   data may import too.

   It's the app's promise to a sport: what's here stays, and a sport needs
   nothing else (test/unit/sdk.test.ts checks). Add to it as a sport needs;
   a sport reaching past it into the app is what to avoid. */

import { state } from '../state';
import type { TagEvent } from '../types';

export * from './data';

// Events: what a type is, its details, whose it is.
export {
  attrOf, def, eventSide, fits, isRejected, isSetPiece, isSuggested, metresGained, metresLong, needsReview, optionName, putInKey, winnerOutcome,
} from '../catalogue';
// Trace's play: its marks, and what holds at a moment.
export {
  contextAt, eventSeconds, isExternal, marksIn, offenderAtAdvantage, restartOf, setPieceWinner, trackedEntries, whistleEvent, whistleOf,
} from '../track';
// Engines and the helpers every engine shares.
export { isDeadMark, made, real, taggedNear, type Why } from '../infer';
export type { Engine, EngineId, Guess, Made, Rule } from '../engines/types';
// Numbers and how reports show them.
export type { Counter } from '../stats';
export { NONE, or, pc, plural, signed } from '../report/format';

/** The match's events, as they are now (read only: a sport changes the
    match only through what its hooks return). */
/** The match's periods, numbered from 1, and their words (src/periods.ts). */
export { periodCount, periodNums, periodWords } from '../periods';

export const matchEvents = (): readonly TagEvent[] => state.events;
