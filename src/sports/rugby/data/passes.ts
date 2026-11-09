/* What the passes that ask the sport put first (Sport.passes). */

import type { Sport } from '../../../sport-sdk/data';
import type { RugbyType } from './catalogue';

export const PASSES: NonNullable<Sport<RugbyType>['passes']> = {
  // Check: the offences and turnovers a dead ball can be; its list, the events the rules make from Trace's clicks.
  check: {big: ['penalty', 'freeKick', 'handlingError', 'turnover'], list: ['turnover', 'entry22', 'handlingError']},
  // Timing: a ruck follows a tackle.
  rucks: {big: ['tackle']},
};
