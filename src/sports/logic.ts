/* The sport's code: its suggestion rules (for infer.ts) and its numbers
   (for stats.ts), sports/<sport>/. Apart from sport() (sports/index.ts),
   which is data, because this code reads the app (track.ts, catalogue.ts),
   which reads the sport's data: in one object they would make an import
   cycle, and the data would be read before it was made. */

import { rugbyRules } from './rugby/rules';
import { rugbyStats } from './rugby/stats';

const rugbyLogic = {rules: rugbyRules, stats: rugbyStats};

export const sportLogic = () => rugbyLogic;
