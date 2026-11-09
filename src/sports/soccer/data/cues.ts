/* What Veo's markers mean in football (sports/types.ts CueDef): each a
   suggested event, Confirm's to take. Labels as Veo shows them (read on a
   football recording, 9 Nov 2026). Ids are stored: keep them. Veo's shots
   and fouls aren't read: open play is Tag's. */

import type { CueDef } from '../../../sport-sdk/data';
import type { SoccerType } from './catalogue';

export const CUES: Record<string, CueDef<SoccerType>> = {
  // A goal's side from the end the camera faced, as rugby's try; so a corner's (it's taken at the end attacked).
  goal: {label: 'Goal', group: 'goal', delay: 2, type: 'goal', id: 'goal', near: 60, side: {}},
  corner: {label: 'Corner', group: 'cn', delay: 2, type: 'corner', id: 'cn', near: 15, side: {}},
  throwIn: {label: 'Throw-in', group: 'ti', delay: 2, type: 'throwIn', id: 'ti', near: 8},
  goalKick: {label: 'Goal kick', group: 'gk', delay: 2, type: 'goalKick', id: 'gk', near: 10},
  freeKick: {label: 'Free kick', group: 'fk', delay: 2, type: 'freeKick', id: 'fk', near: 15},
  penalty: {label: 'Penalty kick', group: 'pk', delay: 2, type: 'penalty', id: 'pk', near: 30},
  kickOff: {label: 'Kickoff', group: 'ko', delay: 0, type: 'kickOff', id: 'ko', near: 15},
};
