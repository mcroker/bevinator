/* Football's code (SportLogic): one line per field, each from its file in
   logic/. Loaded by the plugin's `logic` (index.ts) once the app's modules are. */

import type { SportLogic } from '../../sport-sdk';
import { soccerStats, type SoccerStats } from './logic/stats';
import { METRICS, scoreDetail, sideLine } from './logic/metrics';
import { REPORTS } from './logic/reports';
import { OBSERVATION_COLUMNS, OBSERVATION_SECTIONS, soccerObservations } from './logic/observations';
import { PLAYER_COLUMNS } from './logic/players';
import { deadReasons } from './logic/guess';
import { soccerGeneratedMaps } from './logic/generated';

export const soccerLogic: SportLogic<SoccerStats> = {
  stats: soccerStats,
  metrics: METRICS,
  reports: REPORTS,
  scoreDetail,
  observations: soccerObservations,
  observationSections: OBSERVATION_SECTIONS,
  observationColumns: OBSERVATION_COLUMNS,
  sideLine,
  players: PLAYER_COLUMNS,
  engines: [],
  deadReasons,
  generatedMaps: soccerGeneratedMaps,
};
