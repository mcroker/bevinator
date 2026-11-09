/* What each stage asks of an event and what's still unanswered
   (fields.ts), a choice in a box (chooseField, pickValue's multi rules),
   the rows a box draws, and each tab's one list filter (listFilter.ts). */

import { describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { simVeo } from '../../../../../test/sim/veo';
import { chooseField, detailFields, fieldRows, missing, stageFields, stageNeeds, stageTodo } from '../../../../fields';
import { cleanValue, pickValue } from '../../../../catalogue';
import {
  faint, faintCls, itemTime, keyName, keyOrder, listItems, listOf, passes, plainClip, reveal, rowKey, setTodoOnly, showAll, showDefaults, shown,
  sourceById, sources, suggestionKeys, todoOnly, toggleShown,
} from '../../../../listFilter';
import { setWorkflow } from '../../../../workflow';
import type { TagEvent } from '../../../../types';

const e = (type: string, more: Partial<TagEvent> = {}): TagEvent => ({id: 'e1', type, half: 1, time: '01:00', videoTime: 60, ...more});
const KICK = [{key: 'entry22', multi: true}, {key: 'territorialGain', multi: true}, {key: 'none'}];

describe('pickValue: one rule for a choice', () => {
  test.each([
    // [current, chosen, again, result]
    [undefined, 'entry22', 'keep', 'entry22'],
    ['entry22', 'territorialGain', 'keep', 'entry22,territorialGain'],
    // In the catalogue's order, whichever was chosen first.
    ['territorialGain', 'entry22', 'keep', 'entry22,territorialGain'],
    // A multi one chosen again comes off; the last off leaves none.
    ['entry22,territorialGain', 'entry22', 'keep', 'territorialGain'],
    ['entry22', 'entry22', 'keep', undefined],
    // One that isn't multi replaces the lot, and is replaced by any.
    ['entry22,territorialGain', 'none', 'keep', 'none'],
    ['none', 'entry22', 'keep', 'entry22'],
    // A lone key chosen again: a detail clears, an outcome stays.
    ['none', 'none', 'keep', 'none'],
    ['none', 'none', 'clear', undefined],
  ] as const)('%s + %s (%s) → %s', (cur, key, again, out) => {
    expect(pickValue(cur, key, KICK, again)).toBe(out);
  });

  test('cleanValue keeps known keys, several only if all are multi', () => {
    expect(cleanValue('territorialGain,entry22,entry22', KICK)).toBe('entry22,territorialGain');
    expect(cleanValue('entry22,none', KICK)).toBe('entry22');
    expect(cleanValue('bogus', KICK)).toBeUndefined();
    expect(cleanValue(7, KICK)).toBeUndefined();
  });
});

describe('stages', () => {
  test('Confirm asks the catalogue\'s ask.confirm; a set piece\'s award is never wanted', async () => {
    await simVeo([]);
    const lo = e('lineout');
    expect(stageFields(lo, 'confirm')).toEqual(['throw', 'outcome', 'award', 'pos']);
    // No camera data: where isn't wanted. Awarded is optional. The throw is assumed (ours) but still asked.
    expect(stageNeeds(lo, 'confirm')).toEqual(['throw', 'outcome']);
    expect(stageTodo(lo, 'confirm')).toBe(true);
    expect(stageNeeds({...lo, outcome: 'won', attrs: {throw: 'us'}}, 'confirm')).toEqual([]);
    // A suggestion it asks about is to do though nothing is missing; rejected, never.
    const sug = {...lo, outcome: 'won', attrs: {throw: 'us'}, auto: {from: 'veo-lo-1'}};
    expect(stageTodo(sug, 'confirm')).toBe(true);
    expect(stageTodo({...sug, verdict: 'rejected' as const}, 'confirm')).toBe(false);
    // A tackle isn't Confirm's.
    expect(stageFields(e('tackle'), 'confirm')).toEqual([]);
    expect(stageTodo(e('tackle', {auto: {outcome: 'made'}}), 'confirm')).toBe(false);
  });

  test('Check asks a penalty\'s side, offence and how taken', async () => {
    await simVeo([]);
    const pk = e('penalty', {needs: ['side']});
    expect(stageFields(pk, 'check')).toEqual(['side', 'reason', 'option', 'pos']);
    expect(stageNeeds(pk, 'check')).toEqual(['side', 'reason', 'option']);
  });

  test('Details: the outcome, the questions it raised, Locate\'s steps', async () => {
    await simVeo([]);
    const lo = e('lineout', {outcome: 'lost', attrs: {throw: 'us'}});
    // Lost on our throw: a turnover, so its reason is asked (required).
    expect(detailFields(lo)[0]).toBe('throw');
    // Against a video, its place too (Details asks it whether or not the camera can give it).
    expect(stageNeeds(lo, 'details')).toEqual(['lostHow', 'pos']);
    expect(stageNeeds(e('lineout'), 'details')).toContain('outcome');
    // A penalty: how it was taken, Locate's step after its place.
    expect(stageNeeds(e('penalty', {attrs: {side: 'opp'}, pos: {x: 1, y: 2}}), 'details')).toEqual(['option']);
  });

  test('Timing a tackle\'s ruck; Players who, for the workflow\'s types of ours', async () => {
    await simVeo([]);
    const tk = e('tackle');
    expect(stageNeeds(tk, 'timing')).toEqual(['timed']);
    expect(stageNeeds({...tk, dur: 2}, 'timing')).toEqual([]);
    expect(stageNeeds({...tk, attrs: {ruck: 'none'}}, 'timing')).toEqual([]);
    // A suggested tackle isn't timed until taken.
    expect(stageFields({...tk, auto: {from: 'x'}}, 'timing')).toEqual([]);
    const tr = e('try', {attrs: {side: 'us'}});
    expect(stageNeeds(tr, 'players')).toEqual(['players']);
    expect(stageNeeds({...tr, players: [{num: 9}]}, 'players')).toEqual([]);
    // Theirs: never named.
    expect(stageFields({...tr, attrs: {side: 'opp'}}, 'players')).toEqual([]);
    expect(missing(tr, 'players')).toBe(true);
  });

  test('a detail the workflow leaves out isn\'t asked', async () => {
    await simVeo([]);
    setWorkflow('simple');
    expect(stageFields(e('penalty'), 'check')).not.toContain('reason');
    setWorkflow('default');
  });
});

describe('chooseField', () => {
  test('a detail chosen again clears; the last one cleared drops attrs', async () => {
    await simVeo([]);
    const x = e('lineout');
    chooseField(x, 'attr:throw:us');
    expect(x.attrs).toEqual({throw: 'us'});
    chooseField(x, 'attr:throw:us');
    expect(x.attrs).toBeUndefined();
  });

  test('Not completed and an award are one or the other', async () => {
    await simVeo([]);
    const sc = e('scrum');
    chooseField(sc, 'out:notCompleted');
    chooseField(sc, 'attr:award:penalty');
    expect(sc).toMatchObject({attrs: {award: 'penalty'}});
    expect(sc.outcome).toBeUndefined();
    chooseField(sc, 'out:won');
    chooseField(sc, 'out:notCompleted');
    expect(sc.attrs?.award).toBeUndefined();
    // An outcome chosen again stays.
    chooseField(sc, 'out:notCompleted');
    expect(sc.outcome).toBe('notCompleted');
  });

  test('a kick\'s good results together; No Advantage on its own', async () => {
    await simVeo([]);
    const k = e('kick');
    chooseField(k, 'out:territorialGain');
    chooseField(k, 'out:entry22');
    expect(k.outcome).toBe('entry22,territorialGain');
    chooseField(k, 'out:none');
    expect(k.outcome).toBe('none');
  });

  test('answering takes it off what the event was left asking', async () => {
    await simVeo([]);
    const pk = e('penalty', {needs: ['side']});
    chooseField(pk, 'attr:side:opp');
    expect(pk.needs).toBeUndefined();
  });

  test('Offence at: Advantage reads whose it was at the advantage', async () => {
    const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}]);
    v.view('track').at(65).click('oppHalf', 'opp').at(100).key('a').at(110).click('oppHalf', 'opp').at(118).key('P');
    const pk = state.events.find(x => x.type === 'penalty')!;
    expect(pk.needs).toEqual(['side']);
    chooseField(pk, 'attr:offenceAt:advantage');
    // Advantage to them: we offended.
    expect(pk.attrs).toMatchObject({side: 'us', offenceAt: 'advantage'});
    expect(pk.needs).toBeUndefined();
  });
});

describe('fieldRows', () => {
  test('a set piece\'s Won by, with PK / FK after a gap; suggested dashed', async () => {
    await simVeo([]);
    const sc = e('scrum', {auto: {outcome: 'won', attrs: {feed: 'opp'}}});
    const rows = fieldRows('scrum', sc, stageFields(sc, 'confirm'));
    expect(rows.map(r => r.label)).toEqual(['Fed by', 'Won by']);
    expect(rows[0].options.map(o => [o.label, o.sug])).toEqual([['Us', false], ['Them', true]]);
    expect(rows[1].options.map(o => [o.key, o.sug, o.gap ?? false])).toEqual([
      ['out:won', true, false], ['out:lost', false, false], ['out:notCompleted', false, false], ['attr:award:penalty', undefined, true], ['attr:award:freeKick', undefined, false]]);
  });

  test('numbered outcomes for Details\' keys; a penalty\'s side toned as bad for whoever conceded it', async () => {
    await simVeo([]);
    const k = e('kick', {outcome: 'none'});
    const out = fieldRows('kick', k, ['outcome'], undefined, true)[0];
    expect(out.options[0].label).toBe('1 22m Entry');
    expect(out.options.find(o => o.on)?.key).toBe('out:none');
    const side = fieldRows('penalty', e('penalty'), ['side'])[0];
    expect(side.options.map(o => [o.key, o.tone])).toEqual([['attr:side:us', 'opp'], ['attr:side:opp', 'us']]);
    // With no event yet: the guess, and only details the type has.
    expect(fieldRows('penalty', undefined, ['side', 'nope'], k => k === 'side' ? 'opp' : undefined)[0].options[1].sug).toBe(true);
  });
});

describe('the list filter', () => {
  test('each tab\'s keys to start with, and a row\'s key', async () => {
    const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}, {label: 'Lineout', seconds: 300}]);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d').at(110).key('r').at(115).key('k').at(118).key('w');
    const keys = sources('all').map(rowKey);
    expect(keys).toEqual(['veo:half', 'position', 'dead', 'restart', 'kick', 'clock', 'lineout', 'veo:half']);
    expect(['position', 'dead', 'lineout', 'tackle'].map(k => shown('track', k))).toEqual([true, true, true, false]);
    expect(['position', 'dead', 'restart', 'kick'].map(k => shown('tag', k))).toEqual([false, true, true, true]);
    expect(faint('track', 'conversion')).toBe(true);
    expect(faintCls('track', state.marks[0])).toBe('');
    expect(listOf('setup')).toBeNull();
    expect(keyName('veo:half')).toBe('Veo: half start / end');
    expect(keyName('by:veo')).toMatch(/^Suggested by /);
    expect(keyName('rejected')).toBe('Rejected');
    expect(keyOrder('period')).toBeLessThan(keyOrder('tackle'));
    // A suggestion shows by its engine's chip: Veo's on Confirm, not on Check.
    const lo = state.events.find(x => x.type === 'lineout')!;
    expect(suggestionKeys('all')).toEqual(['by:veo']);
    expect(passes('confirm', lo, () => true)).toBe(true);
    expect(passes('check', lo, () => true)).toBe(false);
    expect(sourceById('veo-half-600')).toBeDefined();
    expect(itemTime(lo)).toBe(303);
    expect(plainClip(lo)).toEqual({start: 300, end: 309});
  });

  test('chips on and off, All / None, Default, Only to do; a type tagged is revealed', async () => {
    const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}]);
    v.view('tag').at(100).key('t');
    const tk = state.events[0];
    expect(shown('check', 'tackle')).toBe(false);
    toggleShown('check', 'tackle');
    expect(listItems('check', 'all', () => false)).toContain(tk);
    setTodoOnly('check', true);
    expect(todoOnly('check')).toBe(true);
    expect(listItems('check', 'all', () => false)).toEqual([]);
    setTodoOnly('check', false);
    showAll('check', ['tackle', 'dead'], false);
    expect(shown('check', 'dead')).toBe(false);
    showDefaults('check');
    expect(shown('check', 'dead')).toBe(true);
    reveal('rucks', 'tackle');
    expect(state.listOverride.rucks).toBeUndefined();
    reveal('rucks', 'pass');
    expect(shown('rucks', 'pass')).toBe(true);
    // A rejected suggestion needs Rejected's chip too.
    expect(shown('confirm', 'rejected')).toBe(false);
  });

  // Trace's dead-ball Kick mark's key is its kind, 'kick', which is also
  // the kick from hand's type: the two share one chip, and as an event
  // type 'kick' isn't faint, so Tag's list doesn't grey the dead-ball
  // kicks out as its listKeys (faint marks: ['kick']) say.
  test.fails('Tag greys out Trace\'s dead-ball kicks, not kicks from hand', async () => {
    const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}]);
    v.view('track').at(65).click('oppHalf', 'us').at(70).key('k').at(80).key('d').at(90).key('k');
    const fromHand = state.events.find(x => x.type === 'kick')!, dead = state.marks.find(m => m.kind === 'kick')!;
    expect(faintCls('tag', fromHand)).toBe('');
    expect(faintCls('tag', dead)).toBe(' faint');
  });
});
