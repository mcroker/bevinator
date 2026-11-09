/* A sport that isn't rugby, as small as a plugin can be: two event types,
   two zones, one dead-ball reason, one report, four quarters. It's the template's layout
   at its smallest (CLAUDE.md, "A sport plugin's layout"): copy it to start
   a sport. It proves the app runs on any sport's plugin (stubSport.test.ts,
   sim/stub.test.ts), and finds what of rugby is still in the shared code.

   Like a real plugin it imports from the app only through the SDK. It
   borrows rugby's words, as they're only words (a real plugin has its
   own): the one import past its own folder. */

import type { SportLogic, SportPlugin } from '../../src/sport-sdk/data';
import { WORDS } from '../../src/sports/rugby/data/words';
import type { StubStats } from './logic/stats';
import { DEFS, SECTIONS, type StubType } from './data/catalogue';
import { DEAD_REASONS, RESTART_HOWS, type StubStoppage } from './data/reasons';
import { ZONES } from './data/zones';
import { PITCH } from './data/pitch';
import { MAPS } from './data/maps';
import { CUES } from './data/cues';
import { KEYS } from './data/keys';
import { WORKFLOWS } from './data/workflows';

export const STUB = {
  key: 'stub',
  name: 'Stub ball',
  // Four quarters, ends changing at half-time: the app on a count of periods that isn't two.
  periods: {count: 4, swapEnds: 'half'},
  catalogue: DEFS,
  legacy: {},
  sections: SECTIONS,
  measured: [],
  words: WORDS,
  keys: KEYS,
  webPanels: {},
  deadReasons: DEAD_REASONS,
  restarts: RESTART_HOWS,
  zones: ZONES,
  workflows: WORKFLOWS,
  pitch: PITCH,
  cues: CUES,
  maps: MAPS,
  logic: (): Promise<SportLogic<StubStats>> => import('./logic').then(m => m.stubLogic),
} satisfies SportPlugin<StubType, StubStoppage, StubStats>;
