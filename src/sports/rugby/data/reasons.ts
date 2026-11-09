/* Rugby's reasons the ball goes dead, and how play restarts after each by
   the laws (see DeadReason in catalogue.ts for what each field means). In
   this order: most likely first, as Check offers them. Keys are stored on
   marks: keep them. */

import type { DeadReason, RestartHow } from '../../../sport-sdk/data';

const PK_OPTIONS: [string, string][] = [['shot', 'Shot'], ['kick', 'Kick to touch'], ['scrum', 'Scrum']];
/* A penalty or free kick kicked goes to touch: the ball stays dead until
   the lineout throw. A shot is followed by a kick-off or drop-out. */
const OPTION_RESTART: Record<string, string> = {shot: 'restart', tap: 'tap', kick: 'lineout', scrum: 'scrum'};

/* How play restarts, by a ball-live mark's `how` (stored: keep the keys).
   Veo's lineouts and scrums make the put-ins, Trace's Restart the
   kick-off; the rest are older builds' restart buttons, still read. */
export const RESTART_HOWS: Record<string, RestartHow> = {
  throw: {name: 'lineout', kind: 'lineout', putIn: true},
  quickThrow: {name: 'quick throw'},
  feed: {name: 'scrum', kind: 'scrum', putIn: true},
  kickOff: {name: 'kick-off', kind: 'restartKick', centre: true},
  missedTouch: {name: 'kick missed touch'},
  playOn: {name: 'shot missed, play on'},
};
/* Spelled out rather than read from the table: a reason names its event's
   type, and a type's Tag button its reason, so reading either from its
   table would make the types circular. Record<> still holds the two to
   the same keys. */
export type RugbyStoppage = 'handling' | 'touch' | 'penalty' | 'freeKick' | 'try' | 'injury' | 'unplayableRuck' | 'unplayableMaul'
  | 'madeDead' | 'heldUp' | 'kickedDead' | 'restartFault' | 'turnover' | 'regathered' | 'other';
export const DEAD_REASONS: Record<RugbyStoppage, DeadReason> = {
  handling: {name: 'Handling error', event: 'handlingError', offence: true, to: 'other', key: 'handlingError', restart: 'scrum',
    // Advantage played and over: the other side plays on.
    restarts: [['scrum', 'other'], ['play', 'other']]},
  // Into touch, carried or kicked in open play. A penalty kicked to touch is a penalty.
  touch: {name: 'Touch', to: 'other', key: 'lineout', restart: 'lineout', restarts: [['lineout', 'other']]},
  // No option chosen: the next possession click is the tap.
  penalty: {name: 'Penalty', chip: 'PK', event: 'penalty', offence: true, side: 'notRestarting', key: 'penalty', restart: 'tap', playOn: 'tap', options: PK_OPTIONS, optionRestart: OPTION_RESTART,
    restarts: [['play', 'any'], ['deadKick', 'any'], ['lineout', 'any'], ['scrum', 'any'], ['restartKick', 'any']]},
  freeKick: {name: 'Free kick', chip: 'FK', event: 'freeKick', offence: true, side: 'notRestarting', key: 'freeKick', restart: 'tap', playOn: 'tap', options: PK_OPTIONS.slice(1), optionRestart: OPTION_RESTART,
    restarts: [['play', 'any'], ['deadKick', 'any'], ['lineout', 'any'], ['scrum', 'any']]},
  // The side that conceded kicks off.
  try: {name: 'Try', chip: 'Score', named: 'try', to: 'other', key: 'try', restart: 'kick-off', restarts: [['restartKick', 'other']]},
  injury: {name: 'Injury', to: 'had', restart: 'scrum', restarts: [['scrum', 'had']]},
  // The side in possession feeds after a ruck; the side not in possession at its start after a maul.
  unplayableRuck: {name: 'Unplayable ruck', to: 'had', restart: 'scrum', restarts: [['scrum', 'had']]},
  unplayableMaul: {name: 'Unplayable maul', to: 'other', restart: 'scrum', restarts: [['scrum', 'other']]},
  // Grounded by the defence in its in-goal: carried back, the attack's 5 m
  // scrum; taken in by the attack, the defence's goal-line drop-out.
  madeDead: {name: 'Made dead in goal', chip: 'Made dead', to: 'other', restart: 'scrum or drop-out',
    restarts: [['scrum', 'other'], ['restartKick', 'other']],
    inGoal: {scrum: 'carried back and made dead in goal', restartKick: 'taken in and made dead in goal'}},
  // A goal-line drop-out by the defending side.
  heldUp: {name: 'Held up in goal', chip: 'Held up', to: 'other', restart: 'drop-out', restarts: [['restartKick', 'other']],
    inGoal: {restartKick: 'taken in and held up'}},
  // Kicked through the in-goal: the other side's choice of a scrum where it was kicked or a drop-out.
  kickedDead: {name: 'Kicked dead', to: 'other', restart: 'scrum or drop-out', restarts: [['scrum', 'other'], ['restartKick', 'other']]},
  // A kick-off or drop-out short of 10 m or out on the full: the other side's choice, or kicked again.
  restartFault: {name: 'Restart fault', to: 'other', restart: 'scrum', restarts: [['scrum', 'other'], ['lineout', 'other'], ['restartKick', 'any']]},
  turnover: {name: 'Turnover', event: 'turnover', restarts: [['play', 'other']]},
  regathered: {name: 'Kick regathered', restarts: [['play', 'other']]},
  // A bare dead ball (D), or one with nothing to say: Check stops asking.
  other: {name: 'Ball dead', chip: 'Other', key: 'other', restarts: [['scrum', 'had']]},
};
