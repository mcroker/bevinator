/* Rugby's zones along the pitch, for Trace's position (map units, portrait,
   our attack up: the try lines at 100 and 1100, the 22s at 320 and 880,
   halfway at 600). Keys are stored on marks: keep them. */

import type { ZoneDef } from '../../../sport-sdk/data';

export const ZONES: ZoneDef[] = [
  {key: 'opp22', name: 'Opp 22', from: 100, to: 320, tone: 'us', territory: true, entry: 'us', pad: '22'},
  {key: 'oppHalf', name: 'Opp half', from: 320, to: 600, tone: 'us-light', territory: true, pad: 'half'},
  {key: 'ourHalf', name: 'Our half', from: 600, to: 880, tone: 'opp-light', pad: 'half'},
  {key: 'our22', name: 'Our 22', from: 880, to: 1100, tone: 'opp', entry: 'opp', pad: '22'},
];
