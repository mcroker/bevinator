/* The sport's code: its suggestion rules (for infer.ts) and its numbers
   (for stats.ts), sports/<sport>/. Apart from sport() (sports/index.ts),
   which is data, because this code reads the app (track.ts, catalogue.ts),
   which reads the sport's data: in one object they would make an import
   cycle, and the data would be read before it was made. */

import { rugbyRules } from './rugby/rules';
import { rugbyStats } from './rugby/stats';
import { STAT_SECTIONS } from './rugby/statRows';
import { rugbyObservations } from './rugby/observations';
import { rugbyHalfText } from './rugby/report';
import { DEFINITIONS, comparisonColumns, scoreDetail, statColumns } from './rugby/deck';

const rugbyLogic = {
  rules: rugbyRules,
  stats: rugbyStats,
  statSections: STAT_SECTIONS,
  observations: rugbyObservations,
  /** The text export's sections for one half. */
  halfText: rugbyHalfText,
  /** The deck's content: each period slide's columns, the H1 v H2 table, the glossary. */
  deck: {scoreDetail, periodColumns: statColumns, comparisonColumns, glossary: DEFINITIONS},
};

export const sportLogic = () => rugbyLogic;
