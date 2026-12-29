/* What Veo's markers mean in rugby (sports/types.ts CueDef): each a
   suggested event, Confirm's to take. Ids are stored: keep them. */

import type { CueDef } from '../../../sport-sdk/data';
import type { RugbyType } from './catalogue';

export const CUES: Record<string, CueDef<RugbyType>> = {
  // A score's side from the end the camera faced; a conversion's, else at its try.
  try: {label: 'Try', group: 'score', delay: 3, type: 'try', id: 'try', near: 90, side: {}},
  conversion: {label: 'Conversion', group: 'score', delay: 3, type: 'goalKick', id: 'conv', near: 90, side: {after: 'try'}, outcome: 'made', attrs: {kind: 'conversion'}},
  // A set piece's put-in and winner are guessed (logic.ts cueGuess).
  lineout: {label: 'Lineout', group: 'lo', delay: 3, type: 'lineout', id: 'lo', near: 8},
  scrum: {label: 'Scrum', group: 'sc', delay: 3, type: 'scrum', id: 'sc', near: 8},
};
