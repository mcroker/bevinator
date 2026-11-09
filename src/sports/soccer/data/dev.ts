/* For developing football (Sport.dev): the dev harness's fake Veo markers,
   as a football recording has them (no Half start: its periods are its
   halves, which the harness can't serve, so Confirm asks for them). */

import type { Sport } from '../../../sport-sdk/data';

export const DEV: NonNullable<Sport['dev']> = {
  harnessMarkers: [
    {label: 'Kickoff', seconds: 60}, {label: 'Throw-in', seconds: 200}, {label: 'Corner', seconds: 320},
    {label: 'Goal', seconds: 500}, {label: 'Kickoff', seconds: 560}, {label: 'Free kick', seconds: 900},
  ],
};
