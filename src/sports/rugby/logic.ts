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
import { deadReasons } from './guess';
import { PLAYER_COLUMNS } from './players';
import { rugbyGeneratedMaps } from './generated';
import type { SportLogic } from '../../sport-sdk';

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
};
