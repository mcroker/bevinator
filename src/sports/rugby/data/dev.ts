/* For developing the sport (Sport.dev): the dev harness's fake Veo markers. */

import type { Sport } from '../../../sport-sdk/data';

export const DEV: NonNullable<Sport['dev']> = {
  // A half start, a lineout, a scrum, a try and its conversion, H2's start.
  harnessMarkers: [
    {label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420},
    {label: 'Try', seconds: 500}, {label: 'Conversion', seconds: 560}, {label: 'Half start', seconds: 2700},
  ],
};
