/* The sport's code: its numbers (for stats.ts), its reports, its
   suggestion engines and why the ball went dead (Check), sports/<sport>/. Apart from sport() (sports/index.ts), which is data, because this code reads the app (track.ts, catalogue.ts),
   which reads the sport's data: in one object they would make an import
   cycle, and the data would be read before it was made. */

import { rugbyStats } from './rugby/stats';
import { METRICS, scoreDetail as sideScore } from './rugby/metrics';
import { REPORTS } from './rugby/reports';
import { rugbyObservations } from './rugby/observations';
import { RUGBY } from './rugby/engine';
import { deadReasons } from './rugby/guess';
import { PLAYER_COLUMNS } from './rugby/players';
import { rugbyGeneratedMaps } from './rugby/generated';
import type { RugbyStats } from './rugby/stats';
import type { SportLogic } from './types';

export type { PlayerColumn, SportLogic } from './types';

const rugbyLogic: SportLogic<RugbyStats> = {
  stats: rugbyStats,
  metrics: METRICS,
  reports: REPORTS,
  scoreDetail: sideScore,
  observations: rugbyObservations,
  /** The observations' sections, headed (Report), and how the deck's
      observations slide groups them into its three columns. */
  observationSections: [['defence', 'Defence'], ['attack', 'Attack'], ['setpiece', 'Set Piece'], ['kicking', 'Kicking from Hand']],
  observationColumns: [['defence'], ['attack'], ['setpiece', 'kicking']],
  /** Each side's line under its name in the Stats window's head (its tries). */
  sideLine: (s, side) => { const n = side === 'us' ? s.ourTry : s.oppTry; return n+(n === 1 ? ' try' : ' tries'); },
  /** The per-player numbers, in order. */
  players: PLAYER_COLUMNS,
  /** Its suggestion engines (beside Veo's, src/engines/veo.ts). */
  engines: [RUGBY],
  /** Why a dead ball went dead: every reason the evidence allows, likeliest first (Check). */
  deadReasons,
  /** The maps drawn from the events (maps/generated.ts). */
  generatedMaps: rugbyGeneratedMaps,
};

/* Shared code sees the sport's numbers as MatchStats: computeStats hands
   every hook the sport's own numbers, so each gets what it was written for. */
export const sportLogic = (): SportLogic => rugbyLogic as unknown as SportLogic;
