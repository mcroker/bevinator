import { afterEach, describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { asks, liveAttrs, locateSteps } from '../../../../catalogue';
import { stageFields, stageNeeds } from '../../../../fields';
import { capture, preset, readWorkflow, toggleCustom } from '../../../../workflow';
import { cleanCapture } from '../../../../sanitize';
import { passesShown } from '../../../../ext/passes';
import type { TagEvent } from '../../../../types';

const ev = (e: Partial<TagEvent>): TagEvent => ({id: 'e', type: 'penalty', half: 1, time: '00:00', ...e});
const keys = (e: TagEvent) => liveAttrs(e).map(a => a.key);

afterEach(() => { state.workflow = 'default'; state.custom = null; });

describe('workflows', () => {
  test('Default (a new match): every pass and detail but a lineout\'s zone; players for tries and penalties', () => {
    expect(state.workflow).toBe('default');
    expect(keys(ev({}))).toContain('reason');
    expect(keys(ev({type: 'handlingError'}))).toContain('kind');
    expect(keys(ev({type: 'lineout', attrs: {throw: 'us'}}))).not.toContain('zone');
    expect(passesShown()).toEqual(['setup', 'confirm', 'track', 'check', 'tag', 'review', 'rucks', 'players', 'stats']);
    expect(capture().players).toEqual(['penalty', 'dropGoal', 'goalKick', 'try', 'conversion', 'ourPen']);
  });

  test('Full: everything, players for every type that can have them', () => {
    state.workflow = 'full';
    expect(capture().players).toEqual(expect.arrayContaining(['tackle', 'carry', 'penalty', 'lineout', 'scrum', 'try']));
    expect(keys(ev({type: 'lineout', attrs: {throw: 'us'}}))).toContain('zone');
    expect(capture().passes).toEqual(preset('default').passes);
    expect(capture().off).toEqual([]);
  });

  test('Simple: Tag, Details and Players for the scores, a penalty or error without its kind', () => {
    state.workflow = 'simple';
    expect(passesShown()).toEqual(['setup', 'tag', 'review', 'players', 'stats']);
    expect(capture().players).toEqual(['dropGoal', 'goalKick', 'try', 'conversion', 'ourPen']);
    const pk = ev({});
    expect(keys(pk)).not.toContain('reason');
    expect(asks('penalty', 'check')).not.toContain('reason');
    expect(stageFields(pk, 'details')).not.toContain('reason');
    expect(stageNeeds(pk, 'players')).toEqual([]);
    expect(keys(ev({type: 'handlingError'}))).not.toContain('kind');
    expect(keys(ev({type: 'freeKick'}))).not.toContain('reason');
    // Still placed, as in Full; kicks aren't.
    expect(locateSteps(pk)).toEqual(['pos', 'option']);
    expect(locateSteps(ev({type: 'kick', attrs: {by: 'us'}}))).toEqual([]);
    expect(locateSteps(ev({type: 'kickOff'}))).toEqual([]);
    expect(locateSteps(ev({type: 'dropOut'}))).toEqual([]);
    expect(locateSteps(ev({type: 'lineout'}))).toEqual(['pos']);
  });

  test('Custom: a type not placed has no Locate, and a detail off takes its step', () => {
    state.workflow = 'custom'; state.custom = {...preset('default')};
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

  test('older saves: reduced is Simple; their Full asks what it did (Full, or Custom with its Players types)', () => {
    expect(readWorkflow('reduced', undefined).workflow).toBe('simple');
    expect(readWorkflow('full', undefined, preset('full').players).workflow).toBe('full');
    // Older builds ticked these for a new match.
    const r = readWorkflow('full', undefined, ['tackle', 'turnover', 'carry', 'lineBreak', 'handlingError', 'kick']);
    expect(r.workflow).toBe('custom');
    expect(r.custom?.players).toEqual(['tackle', 'turnover', 'carry', 'lineBreak', 'handlingError', 'kick']);
    expect(r.custom?.off).toEqual([]);
    expect(r.custom?.passes).toEqual(preset('full').passes);
    // This build's Full has no Players types beside it.
    expect(readWorkflow('full', undefined).workflow).toBe('full');
    expect(readWorkflow('custom', undefined).workflow).toBe('default');
    expect(readWorkflow('nonsense', undefined).workflow).toBe('default');
  });

  test('cleanCapture keeps only known passes, types and details', () => {
    expect(cleanCapture({passes: ['tag', 'Bad Key!', 3], locate: ['kick', 'nope'], players: ['tackle', 'tackle'], off: ['penalty.reason', 'penalty.nope', 'nope.reason']}))
      .toEqual({passes: ['tag'], locate: ['kick'], players: ['tackle'], off: ['penalty.reason']});
    expect(cleanCapture('x')).toBeNull();
  });
});
