/* Its numbers (SportLogic.stats), and their type. */

import type { MatchStats, SportLogic } from '../../../src/sport-sdk';

export type StubStats = MatchStats & {passes: number};

export const stubStats: SportLogic<StubStats>['stats'] = c => ({
  score: {us: c.count('score', undefined, {side: 'us'}), opp: c.count('score', undefined, {side: 'opp'})},
  toReview: 0,
  passes: c.count('pass'),
});
