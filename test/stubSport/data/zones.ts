/* Trace's zones (Sport.zones), from the end we attack. */

import type { ZoneDef } from '../../../src/sport-sdk/data';

export const ZONES: ZoneDef[] = [
  {key: 'oppHalf', name: 'Their half', from: 0, to: 600, tone: 'us', territory: true, pad: 'half'},
  {key: 'ourHalf', name: 'Our half', from: 600, to: 1200, tone: 'opp', pad: 'half'},
];
