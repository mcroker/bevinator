/* The sport's code: its numbers (for stats.ts), its reports, its
   suggestion engines and why the ball went dead (Check), sports/<sport>/. Apart from sport() (sports/index.ts), which is data, because this code reads the app (track.ts, catalogue.ts),
   which reads the sport's data: in one object they would make an import
   cycle, and the data would be read before it was made. */

import { rugbyStats } from './rugby/stats';
import { STAT_SECTIONS } from './rugby/statRows';
import { rugbyObservations } from './rugby/observations';
import { rugbyHalfText } from './rugby/report';
import { DEFINITIONS, comparisonColumns, scoreDetail, statColumns } from './rugby/deck';
import { RUGBY } from './rugby/engine';
import { deadReasons } from './rugby/guess';
import { PLAYER_COLUMNS } from './rugby/players';
import type { Observations, Stats, TagEvent } from '../types';

/** A per-player number (players.ts playerStats): its field on a player's
    line, its words in the text export, its table heading, and the events
    of ours naming the player that count for it. */
export interface PlayerColumn { key: string; name: string; head: string; counts: (e: TagEvent) => boolean }
import { rugbyGeneratedMaps } from './rugby/generated';

const rugbyLogic = {
  stats: rugbyStats,
  statSections: STAT_SECTIONS,
  observations: rugbyObservations,
  /** The observations' sections, headed (Report), and how the deck's
      observations slide groups them into its three columns. */
  observationSections: [['defence', 'Defence'], ['attack', 'Attack'], ['setpiece', 'Set Piece'], ['kicking', 'Kicking from Hand']] as [keyof Observations, string][],
  observationColumns: [['defence'], ['attack'], ['setpiece', 'kicking']] as (keyof Observations)[][],
  /** Each side's line under its name in the Stats window's head (its tries). */
  sideLine: (s: Stats, side: 'us' | 'opp') => { const n = side === 'us' ? s.ourTry : s.oppTry; return n+(n === 1 ? ' try' : ' tries'); },
  /** The per-player numbers, in order. */
  players: PLAYER_COLUMNS,
  /** The text export's sections for one half. */
  halfText: rugbyHalfText,
  /** The deck's content: each period slide's columns, the H1 v H2 table, the glossary. */
  deck: {scoreDetail, periodColumns: statColumns, comparisonColumns, glossary: DEFINITIONS},
  /** Its suggestion engines (beside Veo's, src/engines/veo.ts). */
  engines: [RUGBY],
  /** Why a dead ball went dead: every reason the evidence allows, likeliest first (Check). */
  deadReasons,
  /** The maps drawn from the events (maps/generated.ts). */
  generatedMaps: rugbyGeneratedMaps,
};

export const sportLogic = () => rugbyLogic;
