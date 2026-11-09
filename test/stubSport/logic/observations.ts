/* Its observations (SportLogic.observations): none drafted; one section. */

import type { Observations } from '../../../src/sport-sdk';

export const stubObservations = (): Observations => ({defence: [], attack: [], setpiece: [], kicking: []});
export const OBSERVATION_SECTIONS: [string, string][] = [['attack', 'Attack']];
export const OBSERVATION_COLUMNS: string[][] = [['attack']];
