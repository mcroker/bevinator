/* The app on a sport that isn't rugby (../stubSport/): chosen before the
   app's modules load, as a build would, then a match through the rules
   and every output. What fails here is rugby still in the shared code. */

import { beforeEach, expect, test, vi } from 'vitest';
import { STUB } from '../stubSport/index';
import { fakePptx } from '../fakePptx';

// Fresh modules each test, with the stub chosen before any reads its data.
beforeEach(async () => {
  vi.resetModules();
  const sports = await import('../../src/sports');
  sports.useSport(STUB);
  await sports.activateSport();
});

const ENTRIES = [
  '../../src/ui/WebApp', '../../src/ext/ui/Panel', '../../src/ext/passes', '../../src/catalogue', '../../src/track',
  '../../src/stats', '../../src/infer', '../../src/sanitize', '../../src/deck', '../../src/textExport', '../../src/report',
];

test.each(ENTRIES)('%s loads', async path => {
  expect(Object.keys(await import(path)).length).toBeGreaterThan(0);
});

test('the sport is chosen before the app reads it', async () => {
  const sports = await import('../../src/sports');
  expect(sports.sport().key).toBe('stub');
  // No match card: the box isn't offered.
  expect((await import('../../src/matchcard')).cardDef()).toBeUndefined();
  const {SPORTS} = sports;
  expect(() => sports.useSport(SPORTS.rugby)).toThrow(/already read/);
});

test('a match: its events, the rules, its numbers and every output', async () => {
  const {snapshot, applySnapshot} = await import('../../src/persistence');
  const {state} = await import('../../src/state');
  const {suggestFromTrack} = await import('../../src/engines');
  const {computeStats} = await import('../../src/stats');
  const {playerStats} = await import('../../src/players');
  const {buildExportText} = await import('../../src/textExport');
  const {generateObservations} = await import('../../src/observations');
  const {generatedMaps} = await import('../../src/maps/generated');
  const {addReportSlides} = await import('../../src/deck');
  const {reportById} = await import('../../src/report');

  applySnapshot({...snapshot(), events: [
    {id: 'a1', type: 'pass', half: 1, time: '01:00', outcome: 'complete'},
    {id: 'a2', type: 'pass', half: 1, time: '02:00', outcome: 'dropped', attrs: {side: 'opp'}},
    {id: 'a3', type: 'score', half: 2, time: '41:00', attrs: {side: 'us'}, players: [{num: 9}]},
    {id: 'a4', type: 'lineout', half: 1, time: '03:00'},   // rugby's: not this sport's
    {id: 'a5', type: 'pass', half: 4, time: '50:00', outcome: 'complete'},   // its fourth quarter
    {id: 'a6', type: 'pass', half: 5, time: '60:00', outcome: 'complete'},   // past its most: dropped
  ]});
  expect(state.events.map(e => e.id)).toEqual(['a1', 'a2', 'a3', 'a5']);
  // Four periods: quarters, in the report's columns and the text.
  const {reportPeriods} = await import('../../src/report/periods');
  expect(reportPeriods().map(p => p.short)).toEqual(['Match', 'Q1', 'Q2', 'Q3', 'Q4']);
  expect((computeStats(4) as unknown as {passes: number}).passes).toBe(1);
  for(let i = 0; i < 10 && suggestFromTrack(); i++);

  const all = computeStats('all') as unknown as {passes: number; score: {us: number}};
  expect(all.passes).toBe(3);
  expect(all.score.us).toBe(1);
  expect(playerStats('all')[0]).toMatchObject({num: 9, scores: 1});
  const text = buildExportText();
  expect(text).toContain('Passes');
  expect(text).toContain('QUARTER 4');
  expect(generateObservations().attack).toEqual([]);
  expect(generatedMaps()).toEqual([]);
  const {pptx, slides} = fakePptx();
  addReportSlides(pptx as unknown as Parameters<typeof addReportSlides>[0], reportById('match'));
  expect(slides.length).toBeGreaterThan(0);
});
