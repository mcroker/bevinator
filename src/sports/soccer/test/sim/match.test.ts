/* A football match played through the app against the simulated Veo,
   pass by pass as an analyst would, on football's plugin: Veo's football
   markers and periods, Trace by thirds with its whistles, Tag's keys,
   Confirm, Details; then everything the app works out snapshotted. */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { join } from 'node:path';
import { soccer } from '../../index';

const SNAPS = join(__dirname, '../__snapshots__');

beforeEach(async () => {
  vi.resetModules();
  const sports = await import('../../../index');
  sports.useSport(soccer);
  await sports.activateSport();
});
afterEach(() => { vi.unstubAllGlobals(); });

test('a football match', async () => {
  // Veo's periods (its match API), as a football recording has them: no Half start markers.
  history.replaceState(null, '', '/matches/sim-football/');
  vi.stubGlobal('fetch', vi.fn(async (_url: string) => ({ok: true, json: async () => [{timeframe: [60, 2460]}, {timeframe: [2700, 5100]}]}) as Response));
  const {simVeo} = await import('../../../../../test/sim/veo');
  const {snapshotOutputs} = await import('../../../../../test/outputs');
  const {state} = await import('../../../../state');
  const {periodStarts} = await import('../../../../ext/cues');

  const v = await simVeo([
    {label: 'Kickoff', seconds: 60}, {label: 'Throw-in', seconds: 200}, {label: 'Corner', seconds: 320},
    {label: 'Goal', seconds: 500}, {label: 'Kickoff', seconds: 560}, {label: 'Free kick', seconds: 900},
    {label: 'Kickoff', seconds: 2700}, {label: 'Goal kick', seconds: 3000}, {label: 'Penalty kick', seconds: 3500}, {label: 'Goal', seconds: 3510},
  ]);
  await new Promise(r => setTimeout(r, 0));
  v.settle();
  // The halves from Veo's periods.
  expect(periodStarts()).toEqual([60, 2700]);

  // Trace: whose ball and which third; T, C, F while live are the whistle and why.
  v.view('track')
    .at(62).click('midThird', 'us').at(150).click('attThird', 'us').at(195).key('T')
    .at(205).click('attThird', 'us').at(300).key('s').at(310).key('C')
    .at(325).click('attThird', 'us').at(480).key('s').at(498).key('g')
    .at(565).click('midThird', 'opp').at(600).key('t').at(610).click('defThird', 'opp').at(890).key('f')
    .at(905).click('midThird', 'us')
    .at(2705).click('midThird', 'opp').at(2950).click('defThird', 'opp').at(2990).key('G')
    .at(3005).click('defThird', 'us').at(3400).click('attThird', 'us').at(3490).key('f')
    .at(3515).click('midThird', 'opp');

  // Tag: open play in the first half.
  v.view('tag').at(100).key('p').at(110).key('p').at(130).key('c').at(700).key('i').at(720).key('k');

  // Confirm: every suggestion from Veo, its taker or scorer where it's asked.
  v.view('confirm');
  // A goal's and a corner's side come from Veo (who had the ball); a restart's taker is asked.
  const taker: Record<string, string> = {throwIn: 'us', freeKick: 'us', goalKick: 'opp', penalty: 'us'};
  for(const e of state.events.filter(x => x.auto?.from && x.by === 'veo'))
    v.confirm(e.id, taker[e.type] ? ['attr:side:'+taker[e.type], ...(e.type === 'penalty' ? ['out:scored'] : [])] : []);

  // Details: the shots' outcomes and where; the card's whose.
  const at = (type: string, t: number) => state.events.find(e => e.type === type && Math.round(e.videoTime ?? -1) === t)!.id;
  v.view('review')
    .open(at('shot', 300)).choose('out:offTarget').place(300, 200)
    .open(at('shot', 480)).choose('out:onTarget').place(350, 150)
    .open(at('card', 720)).choose('attr:side:us', 'out:yellow');

  // Two goals: the one tagged at 498 s stands for Veo's at 500 s (near it), and Veo's in the second half.
  expect(state.events.filter(e => e.type === 'goal').sort((a, b) => (a.videoTime ?? 0) - (b.videoTime ?? 0)).map(e => [e.half, e.attrs?.side, e.by ?? 'tagged'])).toEqual([[1, 'us', 'tagged'], [2, 'us', 'veo']]);
  await snapshotOutputs(SNAPS, 'sim-football');
});
