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
import { rugbyGeneratedMaps } from './rugby/generated';

const rugbyLogic = {
  stats: rugbyStats,
  statSections: STAT_SECTIONS,
  observations: rugbyObservations,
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
