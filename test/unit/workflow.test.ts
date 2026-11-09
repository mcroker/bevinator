import { afterEach, describe, expect, test } from 'vitest';
import { state } from '../../src/state';
import { asks, liveAttrs, locateSteps } from '../../src/catalogue';
import { stageFields, stageNeeds } from '../../src/fields';
import { capture, preset, readWorkflow, toggleCustom } from '../../src/workflow';
import { cleanCapture } from '../../src/sanitize';
import { passesShown } from '../../src/ext/passes';
import type { TagEvent } from '../../src/types';

const ev = (e: Partial<TagEvent>): TagEvent => ({id: 'e', type: 'penalty', half: 1, time: '00:00', ...e});
const keys = (e: TagEvent) => liveAttrs(e).map(a => a.key);

afterEach(() => { state.workflow = 'full'; state.custom = null; });

describe('workflows', () => {
  test('Full asks everything the catalogue does', () => {
    expect(keys(ev({}))).toContain('reason');
    expect(keys(ev({type: 'handlingError'}))).toContain('kind');
    expect(passesShown()).toEqual(['setup', 'confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players', 'stats']);
    expect(capture().players).toContain('tackle');
  });

  test('Simple: Tag and Details, no players, a penalty or error without its kind', () => {
    state.workflow = 'simple';
    expect(passesShown()).toEqual(['setup', 'tag', 'review', 'stats']);
    expect(capture().players).toEqual([]);
    const pk = ev({});
    expect(keys(pk)).not.toContain('reason');
    expect(asks('penalty', 'check')).not.toContain('reason');
    expect(stageFields(pk, 'details')).not.toContain('reason');
    expect(stageNeeds(pk, 'players')).toEqual([]);
    expect(keys(ev({type: 'handlingError'}))).not.toContain('kind');
    // Still placed, as in Full.
    expect(locateSteps(pk)).toEqual(['pos', 'option']);
  });

  test('Custom: a type not placed has no Locate, and a detail off takes its step', () => {
    state.workflow = 'custom'; state.custom = {...preset('full')};
    toggleCustom('locate', 'lineout');
    expect(locateSteps(ev({type: 'lineout'}))).toEqual([]);
    expect(asks('lineout', 'confirm')).not.toContain('pos');
    toggleCustom('off', 'penalty.option');
    expect(locateSteps(ev({}))).toEqual(['pos']);
    toggleCustom('passes', 'players');
    expect(passesShown()).not.toContain('players');
    // Setup and Report can't be turned off.
    toggleCustom('passes', 'setup');
    expect(passesShown()).toContain('setup');
  });

  test('older saves: reduced is Simple; Players types other than Full\'s are Custom', () => {
    expect(readWorkflow('reduced', undefined).workflow).toBe('simple');
    expect(readWorkflow('full', undefined, preset('full').players).workflow).toBe('full');
    const r = readWorkflow('full', undefined, ['tackle', 'penalty']);
    expect(r.workflow).toBe('custom');
    expect(r.custom?.players).toEqual(['tackle', 'penalty']);
    expect(r.custom?.passes).toEqual(preset('full').passes);
    expect(readWorkflow('custom', undefined).workflow).toBe('full');
    expect(readWorkflow('nonsense', undefined).workflow).toBe('full');
  });

  test('cleanCapture keeps only known passes, types and details', () => {
    expect(cleanCapture({passes: ['tag', 'Bad Key!', 3], locate: ['kick', 'nope'], players: ['tackle', 'tackle'], off: ['penalty.reason', 'penalty.nope', 'nope.reason']}))
      .toEqual({passes: ['tag'], locate: ['kick'], players: ['tackle'], off: ['penalty.reason']});
    expect(cleanCapture('x')).toBeNull();
  });
});
