/* Football's zones along the pitch, for Trace's position: thirds (map
   units, portrait, our attack up: the goal lines at 75 and 1125, 350 a
   third). Keys are stored on marks: keep them. */

import type { ZoneDef } from '../../../sport-sdk/data';

export const ZONES: ZoneDef[] = [
  {key: 'attThird', name: 'Final third', from: 75, to: 425, tone: 'us', territory: true, entry: 'us', pad: 'third'},
  {key: 'midThird', name: 'Middle third', from: 425, to: 775, tone: 'us-light', pad: 'middle'},
  {key: 'defThird', name: 'Our third', from: 775, to: 1125, tone: 'opp', entry: 'opp', pad: 'third'},
];
