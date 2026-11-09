/* Why the ball went dead (Sport.deadReasons) and how play restarts (Sport.restarts). */

import type { DeadReason, RestartHow } from '../../../src/sport-sdk/data';

export type StubStoppage = 'other';

export const DEAD_REASONS: Record<StubStoppage, DeadReason> = {other: {name: 'Other', restarts: [['play', 'any']]}};
export const RESTART_HOWS: Record<string, RestartHow> = {kickOff: {name: 'kick-off', kind: 'restartKick', centre: true}};
