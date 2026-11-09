/* A match of the stub sport (../stubSport/) played through every pass
   against the simulated Veo, as matches.test.ts plays rugby's: what of
   rugby the shared code still needs shows up here. */

import { beforeEach, expect, test, vi } from 'vitest';
import { STUB } from '../stubSport/index';

beforeEach(async () => {
  vi.resetModules();
  const sports = await import('../../src/sports');
  sports.useSport(STUB);
  await sports.activateSport();
});

test('every pass', async () => {
  const {simVeo} = await import('./veo');
  const {state} = await import('../../src/state');
  const {setView} = await import('../../src/ext/passes');
  const {buildExportText} = await import('../../src/textExport');
  const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Half end', seconds: 2460},
    {label: 'Half start', seconds: 2700}, {label: 'Half end', seconds: 5100}]);
  const views = ['setup', 'confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players', 'stats'] as const;
  for(const p of views) v.view(p);

  // Trace, with Tag's keys: passes, a dead ball and its restart, a score and its restart.
  v.view('track').at(65).click('ourHalf', 'opp').at(95).click('oppHalf', 'us').at(100).key('p').at(105).key('p')
    .at(108).key('d').at(112).key('r').at(115).click('oppHalf', 'us').at(130).key('T')
    .at(140).key('r').at(145).click('ourHalf', 'opp').at(2705).click('ourHalf', 'us');
  const dead = state.marks.find(m => m.kind === 'ball' && m.value === 'dead')!;
  v.view('check').why(dead.id, 'other');
  for(const p of views){ setView(p); v.settle(); }
  expect(state.events.map(e => [e.type, e.attrs?.side])).toEqual([['pass', 'us'], ['pass', 'us'], ['score', 'us']]);
  expect(buildExportText()).toContain('Passes');
});

test("Veo's markers: the sport's suggest its events, rugby's are ignored", async () => {
  const {simVeo} = await import('./veo');
  const {state} = await import('../../src/state');
  const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300}, {label: 'Goal', seconds: 600},
    {label: 'Try', seconds: 700}, {label: 'Half end', seconds: 2460}]);
  v.view('track').at(65).click('ourHalf', 'opp').at(500).click('oppHalf', 'us');
  // The goal: a suggested score, ours (we had the ball), 2 s after Veo's marker, the ball dead from it.
  expect(state.external.map(m => [m.id, m.kind, m.value])).toEqual([
    ['veo-half-600', 'period', 'start'], ['veo-goal-6000', 'ball', 'dead'], ['veo-half-24600', 'period', 'end']]);
  expect(state.events.map(e => [e.id, e.type, e.auto?.from, e.auto?.attrs, e.videoTime, e.by])).toEqual([
    ['auto-goal-1-602', 'score', 'veo-goal-6000', {side: 'us'}, 602, 'veo']]);
  v.view('confirm').confirm('auto-goal-1-602', []);
  expect(state.events[0].auto).toBeUndefined();
  for(const p of ['track', 'check', 'tag', 'review', 'stats'] as const) v.view(p);
});
