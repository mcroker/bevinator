/* Its code (SportLogic): one line per field, from logic/. */

import type { SportLogic } from '../../src/sport-sdk';
import { stubStats, type StubStats } from './logic/stats';
import { METRICS, scoreDetail, sideLine } from './logic/metrics';
import { REPORTS } from './logic/reports';
import { OBSERVATION_COLUMNS, OBSERVATION_SECTIONS, stubObservations } from './logic/observations';
import { PLAYER_COLUMNS } from './logic/players';

export const stubLogic: SportLogic<StubStats> = {
  stats: stubStats,
  metrics: METRICS,
  reports: REPORTS,
  scoreDetail,
  observations: stubObservations,
  observationSections: OBSERVATION_SECTIONS,
  observationColumns: OBSERVATION_COLUMNS,
  sideLine,
  players: PLAYER_COLUMNS,
  engines: [],
  deadReasons: () => [],
  generatedMaps: () => [],
};
