/* The sport's suggestion rules (sports/<sport>/rules.ts), for the engine
   (infer.ts). Apart from sport() (sports/index.ts) because the rules read
   Track (track.ts), which reads the sport's zones and catalogue: in the
   same object they would make an import cycle, and the catalogue would
   be read before it was made. */

import { rugbyRules } from './rugby/rules';

export const sportRules = () => rugbyRules;
