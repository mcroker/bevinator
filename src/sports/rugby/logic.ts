/* Rugby's code (SportLogic): one line per field, each from its file in
   logic/. Loaded by the plugin's `logic` (index.ts) once the app's modules
   are, as this code reads them (track.ts, catalogue.ts) and they read the
   plugin's data. */

import type { SportLogic } from '../../sport-sdk';
import { rugbyStats, type RugbyStats } from './logic/stats';
import { METRICS, scoreDetail, sideLine } from './logic/metrics';
import { REPORTS } from './logic/reports';
import { OBSERVATION_COLUMNS, OBSERVATION_SECTIONS, rugbyObservations } from './logic/observations';
import { PLAYER_COLUMNS } from './logic/players';
import { RUGBY } from './logic/engine';
import { cueGuess, deadReasons } from './logic/guess';
import { rugbyGeneratedMaps } from './logic/generated';
import { MATCH_CARD } from './logic/matchCard';

export const rugbyLogic: SportLogic<RugbyStats> = {
  stats: rugbyStats,
  metrics: METRICS,
  reports: REPORTS,
  scoreDetail,
  observations: rugbyObservations,
  observationSections: OBSERVATION_SECTIONS,
  observationColumns: OBSERVATION_COLUMNS,
  sideLine,
  players: PLAYER_COLUMNS,
  engines: [RUGBY],
  deadReasons,
  generatedMaps: rugbyGeneratedMaps,
  cueGuess,
  matchCard: MATCH_CARD,
};
