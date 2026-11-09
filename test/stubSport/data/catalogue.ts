/* Its event types (Sport.catalogue), their sections, and its union. */

import { US_THEM, type Def } from '../../../src/sport-sdk/data';

export type StubType = 'pass' | 'score';

export const DEFS = {
  pass: {name: 'Pass', section: 'attack', tone: 'neutral',
    outcomes: [{key: 'complete', name: 'Complete', tone: 'positive'}, {key: 'dropped', name: 'Dropped', tone: 'negative'}],
    attrs: [{key: 'side', role: 'side', name: 'By', options: US_THEM, assumed: true, bare: true}],
    ptag: [{label: 'Pass', title: 'A pass by the side with the ball', key: 'pass', at: 1, side: 'withBall'}]},
  score: {name: 'Score', section: 'scoring', tone: 'positive', outcomes: [], stops: true, players: 'always',
    ptag: [{label: 'Score', title: 'A score by the side with the ball', key: 'score', at: 2, side: 'withBall'}],
    attrs: [{key: 'side', role: 'side', name: 'Scored by', options: US_THEM}]},
} satisfies Record<StubType, Def>;

export const SECTIONS = {defence: 'Defence', attack: 'Attack', setpiece: 'Set piece', scoring: 'Scoring', other: 'Other'};
