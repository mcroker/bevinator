/* Rugby's code: its numbers, reports, observations, players' columns,
   suggestion engines, why the ball went dead and the maps drawn from the
   events. Loaded by the plugin's `logic` (index.ts) once the app's modules
   are, as this code reads them (track.ts, catalogue.ts) and they read the
   plugin's data. */

import { rugbyStats, type RugbyStats } from './stats';
import { METRICS, scoreDetail } from './metrics';
import { REPORTS } from './reports';
import { rugbyObservations } from './observations';
import { RUGBY } from './engine';
import { deadReasons, setPieceGuess } from './guess';
import { PLAYER_COLUMNS } from './players';
import { rugbyGeneratedMaps } from './generated';
import { readMatchCard } from './cardpdf';
import { isSetPiece, putInKey, winnerOutcome, type Guess, type SportLogic } from '../../sport-sdk';

export const rugbyLogic: SportLogic<RugbyStats> = {
  stats: rugbyStats,
  metrics: METRICS,
  reports: REPORTS,
  scoreDetail,
  observations: rugbyObservations,
  observationSections: [['defence', 'Defence'], ['attack', 'Attack'], ['setpiece', 'Set Piece'], ['kicking', 'Kicking from Hand']],
  observationColumns: [['defence'], ['attack'], ['setpiece', 'kicking']],
  sideLine: (s, side) => { const n = side === 'us' ? s.ourTry : s.oppTry; return n+(n === 1 ? ' try' : ' tries'); },
  players: PLAYER_COLUMNS,
  engines: [RUGBY],
  deadReasons,
  generatedMaps: rugbyGeneratedMaps,
  cueGuess: e => {
    if(!isSetPiece(e.type)) return null;
    // The throw or feed as already chosen on it, for the winner's guess.
    const g = setPieceGuess(e), out: Guess = {};
    if(g.winner) out.outcome = winnerOutcome(e.type, g.winner);
    if(g.team) out.attrs = {[putInKey(e.type)!]: g.team};
    return out;
  },
  matchCard: {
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
  },
};
