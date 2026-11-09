/* Football's reasons the ball goes dead, and how play restarts after each
   by the laws (DeadReason in catalogue.ts says what each field means).
   Most likely first. Keys are stored on marks: keep them. */

import type { DeadReason, RestartHow } from '../../../sport-sdk/data';

/* How play restarts, by a ball-live mark's `how` (stored: keep the keys):
   each restart type's (its catalogue `restarts`), and the kick-off from
   the centre (Trace's Restart, a half's start). */
export const RESTART_HOWS: Record<string, RestartHow> = {
  throwIn: {name: 'throw-in', kind: 'throwIn'},
  corner: {name: 'corner', kind: 'corner'},
  goalKick: {name: 'goal kick', kind: 'goalKick'},
  freeKick: {name: 'free kick', kind: 'freeKick'},
  penalty: {name: 'penalty kick', kind: 'penalty'},
  kickOff: {name: 'kick-off', kind: 'kickOff', centre: true},
};

export type SoccerStoppage = 'throwIn' | 'corner' | 'goalKick' | 'foul' | 'offside' | 'goal' | 'injury' | 'other';
export const DEAD_REASONS: Record<SoccerStoppage, DeadReason> = {
  // Out over the touchline: the other side throws in.
  throwIn: {name: 'Out for a throw-in', chip: 'Throw-in', to: 'other', key: 'throwIn', restart: 'throw-in', restarts: [['throwIn', 'other']]},
  // Over the goal line: a corner to the attack or a goal kick to the defence, whoever touched it last.
  corner: {name: 'Out for a corner', chip: 'Corner', key: 'corner', restart: 'corner', restarts: [['corner', 'any']]},
  goalKick: {name: 'Out for a goal kick', chip: 'Goal kick', key: 'goalKick', restart: 'goal kick', restarts: [['goalKick', 'any']]},
  // The side fouled restarts: a free kick, or a penalty kick in the box.
  foul: {name: 'Foul', event: 'foul', offence: true, side: 'notRestarting', key: 'foul', restart: 'free kick', restarts: [['freeKick', 'any'], ['penalty', 'any']]},
  offside: {name: 'Offside', event: 'offside', offence: true, side: 'notRestarting', to: 'other', key: 'offside', restart: 'free kick', restarts: [['freeKick', 'other']]},
  // The side that conceded kicks off.
  goal: {name: 'Goal', chip: 'Score', named: 'goal', to: 'other', key: 'goal', restart: 'kick-off', restarts: [['kickOff', 'other']]},
  // A dropped ball, or the ball given back.
  injury: {name: 'Injury', restart: 'dropped ball', restarts: [['play', 'any']]},
  other: {name: 'Other', restarts: [['play', 'any'], ['freeKick', 'any'], ['throwIn', 'any']]},
};
