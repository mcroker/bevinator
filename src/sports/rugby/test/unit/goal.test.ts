import { afterEach, expect, test } from 'vitest';
import { state } from '../../../../state';
import { cleanEvent } from '../../../../sanitize';
import { computeStats } from '../../../../stats';
import { suggestFromTrack } from '../../../../engines';
import type { TagEvent } from '../../../../types';
import type { RugbyStats } from '../../logic/stats';

const stats = () => computeStats(1) as unknown as RugbyStats;

/* Every kick at goal is one goal kick, a conversion or a penalty by its
   kind: older files' types read as one, and an older build's second
   record of the same kick folds into the other. */
const ev = (e: Partial<TagEvent> & {id: string; type: string}): TagEvent => ({half: 1, time: '10:00', ...e} as TagEvent);
const run = () => { for(let i = 0; i < 10 && suggestFromTrack(); i++); };

afterEach(() => { state.events = []; state.dismissed = []; });

test('older files\' conversions and penalty goals read as goal kicks', () => {
  expect(cleanEvent({id: 'a', type: 'conversion', half: 1, time: '10:00', outcome: 'missed', attrs: {side: 'opp'}}))
    .toMatchObject({type: 'goalKick', outcome: 'missed', attrs: {side: 'opp', kind: 'conversion'}});
  expect(cleanEvent({id: 'b', type: 'ourConv', half: 1, time: '10:00'}))
    .toMatchObject({type: 'goalKick', outcome: 'made', attrs: {side: 'us', kind: 'conversion'}});
  expect(cleanEvent({id: 'c', type: 'ourPen', half: 1, time: '10:00'}))
    .toMatchObject({type: 'goalKick', outcome: 'made', attrs: {side: 'us', kind: 'penalty'}});
  expect(cleanEvent({id: 'd', type: 'oppPen', half: 1, time: '10:00'}))
    .toMatchObject({type: 'goalKick', outcome: 'made', attrs: {side: 'opp', kind: 'penalty'}});
});

test('points by kind: a conversion 2, a penalty goal 3, a miss none', () => {
  state.events = [
    ev({id: 't', type: 'try', videoTime: 600, attrs: {side: 'us'}}),
    ev({id: 'c', type: 'goalKick', videoTime: 660, outcome: 'made', attrs: {side: 'us', kind: 'conversion'}}),
    ev({id: 'p', type: 'goalKick', videoTime: 900, outcome: 'made', attrs: {side: 'us', kind: 'penalty'}}),
    ev({id: 'm', type: 'goalKick', videoTime: 1200, outcome: 'missed', attrs: {side: 'us', kind: 'penalty'}}),
    ev({id: 'o', type: 'goalKick', videoTime: 1500, outcome: 'made', attrs: {side: 'opp', kind: 'penalty'}}),
  ];
  const s = stats();
  expect([s.ourPoints, s.ourConv, s.ourPen, s.oppPoints, s.oppPen]).toEqual([10, 1, 1, 3, 1]);
  expect(s.goalPct).toBe(67);
});

test('a try or penalty shot with no kick at goal gets one; with one, none more', () => {
  state.events = [
    ev({id: 't1', type: 'try', videoTime: 600, attrs: {side: 'us'}}),
    ev({id: 't2', type: 'try', videoTime: 1500, attrs: {side: 'opp'}}),
    ev({id: 'c2', type: 'goalKick', videoTime: 1560, attrs: {side: 'opp', kind: 'conversion'}}),
    // Conceded by them: ours to kick.
    ev({id: 'p1', type: 'penalty', videoTime: 2000, attrs: {side: 'opp', option: 'shotMissed'}}),
  ];
  run();
  const gks = state.events.filter(e => e.type === 'goalKick').map(e => [e.id, e.attrs?.kind, e.attrs?.side, e.outcome]);
  expect(gks).toEqual([['c2', 'conversion', 'opp', undefined], ['auto-gk-t1', 'conversion', 'us', undefined], ['auto-gk-p1', 'penalty', 'us', 'missed']]);
});

test('an older build\'s second record of a kick folds into the other', () => {
  state.events = [
    ev({id: 't1', type: 'try', videoTime: 600, attrs: {side: 'us'}}),
    // The goal kick made for the try, placed and answered in Details.
    ev({id: 'auto-gk-t1', type: 'goalKick', videoTime: 663, link: 't1', outcome: 'missed', pos: {x: 300, y: 200}, attrs: {kind: 'conversion', side: 'us'}, by: 'rugby'}),
    // Veo's conversion beside it, taken in Confirm: it wins where both answered.
    cleanEvent({id: 'auto-conv-1-663', type: 'conversion', half: 1, time: '11:03', videoTime: 663, outcome: 'made', attrs: {side: 'us'}, verdict: 'accepted', by: 'veo'})!,
    // The points a made goal kick added, linked to it.
    cleanEvent({id: 'x', type: 'ourPen', half: 1, time: '15:30', videoTime: 930, link: 'auto-gk-p1'})!,
    ev({id: 'p1', type: 'penalty', videoTime: 900, attrs: {side: 'opp', option: 'shot'}}),
    ev({id: 'auto-gk-p1', type: 'goalKick', videoTime: 930, link: 'p1', outcome: 'made', attrs: {kind: 'penalty'}, by: 'rugby'}),
  ];
  run();
  expect(state.events.filter(e => e.type === 'goalKick').map(e => [e.id, e.outcome, e.attrs, e.pos])).toEqual([
    ['auto-conv-1-663', 'made', {side: 'us', kind: 'conversion'}, {x: 300, y: 200}],
    ['auto-gk-p1', 'made', {kind: 'penalty', side: 'us'}, undefined],
  ]);
  expect(state.dismissed).toContain('auto-gk-t1');
  expect(stats().ourPoints).toBe(10);
});
