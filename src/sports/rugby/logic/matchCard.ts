/* Rugby's match card (SportLogic.matchCard): the RFU's GMS PDF, read by
   cardpdf.ts, and its checks against what was tagged. */

import type { MatchCardDef } from '../../../sport-sdk';
import { readMatchCard } from './cardpdf';
import type { RugbyStats } from './stats';

export const MATCH_CARD: MatchCardDef<RugbyStats> = {
  tip: 'Optional. The RFU match card PDF from GMS: our team sheet becomes the squad (shirt numbers and names for Players), blank team names are filled in, and the result and tries are kept to check against what was tagged. Shared with everyone on the match.',
  accept: '.pdf,application/pdf',
  file: 'PDF',
  read: readMatchCard,
  scores: 'tries',
  noise: ['rfc', 'rugby'],
  check: (s, us, them) => [
    ...(us.tries !== null && us.tries !== s.ourTry ? ['our tries '+s.ourTry+' (card '+us.tries+')'] : []),
    ...(them.tries !== null && them.tries !== s.oppTry ? ['their tries '+s.oppTry+' (card '+them.tries+')'] : []),
  ],
};
