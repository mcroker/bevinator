import { afterEach, expect, test } from 'vitest';
import { state } from '../../../../state';
import { syncGoalPoints } from '../../../../measure';
import type { TagEvent } from '../../../../types';

/* A kick at goal's outcome scores what its type's `goal` says (rugby's
   goal kick: our conversion, or our penalty goal by its kind). */
const kick = (e: Partial<TagEvent>): TagEvent => ({id: 'g1', type: 'goalKick', half: 1, time: '10:00', videoTime: 600, ...e});
const made = () => state.events.filter(e => e.link === 'g1').map(e => [e.type, e.outcome, e.attrs]);

afterEach(() => { state.events = []; });

test('made adds its score, missed takes it back', () => {
  const g = kick({outcome: 'made', attrs: {kind: 'conversion'}});
  state.events = [g];
  syncGoalPoints(g);
  expect(made()).toEqual([['conversion', 'made', {side: 'us'}]]);
  syncGoalPoints(g);
  expect(made().length).toBe(1);
  g.outcome = 'missed';
  syncGoalPoints(g);
  expect(made()).toEqual([]);
});

test("a penalty's is a penalty goal; with no kind, a conversion", () => {
  const p = kick({outcome: 'made', attrs: {kind: 'penalty'}});
  state.events = [p];
  syncGoalPoints(p);
  expect(made()).toEqual([['ourPen', undefined, undefined]]);
  state.events = [];
  const n = kick({outcome: 'made'});
  state.events = [n];
  syncGoalPoints(n);
  expect(made()).toEqual([['conversion', 'made', {side: 'us'}]]);
});

test('one like it tagged within 90 s is it; theirs is not', () => {
  const g = kick({outcome: 'made', attrs: {kind: 'conversion'}});
  state.events = [g, {id: 'c0', type: 'conversion', half: 1, time: '10:30', videoTime: 630, outcome: 'made', attrs: {side: 'opp'}}];
  syncGoalPoints(g);
  expect(made().length).toBe(1);
  state.events = [g, {id: 'c1', type: 'conversion', half: 1, time: '10:30', videoTime: 630, outcome: 'made', attrs: {side: 'us'}}];
  syncGoalPoints(g);
  expect(made()).toEqual([]);
});
