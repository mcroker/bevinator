import { test, expect } from 'vitest';
import { state } from '../src/state';
import { applySnapshot } from '../src/persistence';
import { computeStats } from '../src/stats';
import { suggestFromTrack } from '../src/engines';

test('modules load and an empty match computes', () => {
  applySnapshot({});
  suggestFromTrack();
  expect(state.events).toEqual([]);
  expect(computeStats('all')).toBeTruthy();
});
