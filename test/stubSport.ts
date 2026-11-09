/* A sport that isn't rugby, as small as a plugin can be: two event types,
   two zones, one dead-ball reason, one report. It proves the app runs on
   any sport's plugin (stubSport.test.ts), and finds what of rugby is still
   in the shared code.

   Like a real plugin it imports nothing from the app at runtime but the
   leaf module every sport shares (sports/common.ts); the rest is types.
   It borrows rugby's words, as they're only words (a real plugin has its own). */

import { US_THEM } from '../src/sports/common';
import { WORDS } from '../src/sports/rugby/words';
import type { SportLogic, SportPlugin } from '../src/sports/types';
import type { Capture, EventType, MatchStats } from '../src/types';
import type { ReportDef } from '../src/report/types';
import type { Metric } from '../src/report/metric';

type StubType = 'pass' | 'score';
type StubStoppage = 'other';
type StubStats = MatchStats & {passes: number};
// The app's EventType is still rugby's (to be widened): the stub's types, as it.
const T = (t: StubType) => t as string as EventType;

const capture = (): Capture => ({passes: ['setup', 'tag', 'review', 'stats'], locate: [], players: ['score'], off: []});

const METRICS: Metric<StubStats>[] = [{key: 'passes', label: 'Passes', value: s => s.passes}];
const REPORTS: ReportDef[] = [{id: 'match', name: 'Match report', tip: 'Every number.', outputs: ['view', 'window', 'text', 'deck'], blocks: [
  {kind: 'head', in: ['window', 'text']},
  {kind: 'stats', columns: [[{title: 'Scoring', metrics: ['points', 'oppPoints']}], [{title: 'Play', metrics: ['passes', 'possession']}]], in: ['view', 'window', 'text']},
  {kind: 'eventLog', in: ['text']},
  {kind: 'stats', period: 'all', columns: [[{title: 'Play', metrics: ['passes']}]], in: ['deck']},
]}];

const logic: SportLogic<StubStats> = {
  stats: c => ({
    score: {us: c.count(T('score'), undefined, {side: 'us'}), opp: c.count(T('score'), undefined, {side: 'opp'})},
    toReview: 0,
    passes: c.count(T('pass')),
  }),
  metrics: METRICS,
  reports: REPORTS,
  scoreDetail: () => '',
  observations: () => ({defence: [], attack: [], setpiece: [], kicking: []}),
  observationSections: [['attack', 'Attack']],
  observationColumns: [['attack']],
  sideLine: s => s.score.us+' scores',
  players: [{key: 'scores', name: 'scores', head: 'Sc', counts: e => e.type === T('score')}],
  engines: [],
  deadReasons: () => [],
  generatedMaps: () => [],
};

export const STUB = {
  key: 'stub',
  name: 'Stub ball',
  catalogue: {
    pass: {name: 'Pass', section: 'attack', tone: 'neutral',
      outcomes: [{key: 'complete', name: 'Complete', tone: 'positive'}, {key: 'dropped', name: 'Dropped', tone: 'negative'}],
      attrs: [{key: 'side', role: 'side', name: 'By', options: US_THEM, assumed: true, bare: true}]},
    score: {name: 'Score', section: 'scoring', tone: 'positive', outcomes: [], stops: true, players: 'always',
      attrs: [{key: 'side', role: 'side', name: 'Scored by', options: US_THEM}]},
  },
  legacy: {},
  sections: {defence: 'Defence', attack: 'Attack', setpiece: 'Set piece', scoring: 'Scoring', other: 'Other'},
  measured: [],
  words: WORDS,
  webPanels: {},
  harnessMarkers: [],
  deadReasons: {other: {name: 'Other', restarts: [['play', 'any']]}},
  restarts: {kickOff: {name: 'kick-off', kind: 'restartKick', centre: true}},
  zones: [
    {key: 'oppHalf', name: 'Their half', from: 0, to: 600, tone: 'us', territory: true},
    {key: 'ourHalf', name: 'Our half', from: 600, to: 1200, tone: 'opp'},
  ],
  workflows: {simple: capture, default: capture, full: capture},
  pitch: {markings: () => '', lines: {across: [600], along: []}, landmark: {name: 'Line', metres: 20, y: [400, 800]}},
  maps: {markers: [{key: 'spot', name: 'Spot', shape: 'circle', colour: '#000000'}], defaults: ['Scores']},
  logic: async () => logic,
} satisfies SportPlugin<StubType, StubStoppage, StubStats>;
