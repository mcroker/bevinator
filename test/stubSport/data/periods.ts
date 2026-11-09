/* The stub's periods (Sport.periods): four quarters, ends changing at half-time, so the app runs on a count that isn't two. */

import type { SportPeriods } from '../../../src/sport-sdk/data';

export const PERIODS: SportPeriods = {count: 4, swapEnds: 'half'};
