/* A hostile match file, or a device sending rubbish: everything loaded
   goes through sanitize.ts, which keeps what it knows, clamps numbers,
   bounds lengths and drops the rest. What reaches markup must never
   carry a script or an odd id. */

import { describe, expect, test } from 'vitest';
import {
  cleanCamera, cleanCapture, cleanCard, cleanDate, cleanEvent, cleanGenInDeck, cleanIds, cleanItem, cleanLines, cleanMap, cleanMark, cleanName,
  cleanProgress, cleanSport, cleanSquad, cleanSummary, cleanTeamProgress, cleanTime, cleanTypes, cleanVeoTimes, cleanWorkflow,
} from '../../../../sanitize';

describe('an event', () => {
  test('players: shirt numbers 1–99, a role a plain word, at most 15; none on theirs', () => {
    const e = cleanEvent({id: 'a', type: 'try', half: 1, time: '01:00', attrs: {side: 'us'},
      players: [{num: 0}, {num: 9.5}, {num: 7, role: '<b>'}, {num: 10, role: 'kicker'}, 'x', {num: 120}, ...Array(20).fill({num: 3})]});
    expect(e?.players?.slice(0, 3)).toEqual([{num: 7}, {num: 10, role: 'kicker'}, {num: 99}]);
    // The first 15 read: 9 threes after the 99.
    expect(e?.players).toHaveLength(12);
    expect(cleanEvent({id: 'a', type: 'try', half: 1, time: '', attrs: {side: 'opp'}, players: [{num: 7}]})?.players).toBeUndefined();
  });

  test('places, durations and video times clamped; junk dropped', () => {
    const e = cleanEvent({id: 'a', type: 'kick', half: 1, time: '01:00:00:00', pos: {x: 1e9, y: -1e9}, end: {x: 'a', y: 1},
      dur: 1e5, videoTime: -5, link: '<x>', by: 'r u g b y'});
    expect(e).toEqual({id: 'a', type: 'kick', half: 1, time: '01:00:00', pos: {x: 2000, y: -500}, dur: 600, videoTime: 0});
    expect(cleanEvent({id: 'a', type: 'kick', half: 1, time: 5, videoTime: NaN, dur: Infinity})).toEqual({id: 'a', type: 'kick', half: 1, time: ''});
  });

  test('needs only its own details; a suggestion only what fits', () => {
    const e = cleanEvent({id: 'a', type: 'penalty', half: 1, time: '', needs: ['side', 'nope', '<x>', 5],
      auto: {outcome: 'x', attrs: {side: 'opp', option: 'yeet', __proto__: {polluted: 1}}, from: 'veo-lo-3000', rule: 'penalty Option', moved: 'yes'},
      verdict: 'maybe', declined: ['setPiece', '<x>', ...Array(12).fill('kick')]});
    expect(e).toEqual({id: 'a', type: 'penalty', half: 1, time: '', needs: ['side'], auto: {attrs: {side: 'opp'}, from: 'veo-lo-3000'},
      declined: ['setPiece', ...Array(9).fill('kick')]});
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // Nothing left of the suggestion: none.
    expect(cleanEvent({id: 'a', type: 'tackle', half: 1, time: '', auto: {rule: 'x'}})?.auto).toBeUndefined();
    expect(cleanEvent({id: 'a', type: 'tackle', half: 1, time: '', verdict: 'rejected', auto: {from: 'x'}})).toMatchObject({verdict: 'rejected', auto: {from: 'x'}});
  });

  test('a multi outcome keeps its known keys in order; a mixed one its first', () => {
    expect(cleanEvent({id: 'a', type: 'kick', half: 1, time: '', outcome: 'territorialGain,entry22,bogus'})?.outcome).toBe('entry22,territorialGain');
    expect(cleanEvent({id: 'a', type: 'kick', half: 1, time: '', outcome: 'none,entry22'})?.outcome).toBe('none');
  });

  test('an id with markup, an inherited type name, or no object at all: none', () => {
    expect(cleanEvent({id: '"><script>', type: 'tackle', half: 1})).toBeNull();
    expect(cleanEvent({id: 'a', type: 'toString', half: 1})).toBeNull();
    expect(cleanEvent({id: 'a', type: '__proto__', half: 1})).toBeNull();
    expect(cleanEvent(null)).toBeNull();
    expect(cleanEvent({type: 'tackle', half: 1}, 'given')).toMatchObject({id: 'given'});
  });
});

describe('a mark', () => {
  test('a dead ball keeps a known reason, whose, an option word; nothing else does', () => {
    expect(cleanMark({id: 'm', kind: 'ball', value: 'dead', half: 1, t: 1e9, time: 'x'.repeat(20), reason: 'penalty', to: 'opp', option: 'tap', ev: 'e1', how: 'throw', tv: 'no'}))
      .toEqual({id: 'm', kind: 'ball', value: 'dead', half: 1, t: 1e6, time: 'xxxxxxxx', reason: 'penalty', to: 'opp', option: 'tap', ev: 'e1', tv: 'no'});
    expect(cleanMark({id: 'm', kind: 'ball', value: 'dead', half: 1, t: 1, reason: 'eval', to: 'them', option: '<x>'})).toEqual({id: 'm', kind: 'ball', value: 'dead', half: 1, t: 1, time: ''});
    expect(cleanMark({id: 'm', kind: 'ball', value: 'live', half: 1, t: 1, how: 'throw', reason: 'penalty'})).toEqual({id: 'm', kind: 'ball', value: 'live', half: 1, t: 1, time: '', how: 'throw'});
    expect(cleanMark({id: 'm', kind: 'zone', value: 'opp22', half: 1, t: 1, poss: 'both', x: 1, y: 'y'})).toEqual({id: 'm', kind: 'zone', value: 'opp22', half: 1, t: 1, time: ''});
  });

  test('its value must be its kind\'s, its time a number, its period the sport\'s', () => {
    expect(cleanMark({id: 'm', kind: 'zone', value: 'theMoon', half: 1, t: 1})).toBeNull();
    expect(cleanMark({id: 'm', kind: 'clock', value: 'on', half: 1, t: '1'})).toBeNull();
    expect(cleanMark({id: 'm', kind: 'period', value: 'start', half: 3, t: 1})).toBeNull();
    expect(cleanMark({id: 'm', kind: 'kick', value: 'dead', half: 2, t: 4})).toMatchObject({kind: 'kick'});
    expect(cleanMark({id: 'm', kind: 'constructor', value: 'x', half: 1, t: 1})).toBeNull();
    expect(cleanMark(7)).toBeNull();
  });
});

describe('maps', () => {
  test('a marker, a line and a text, each with its own fields; colours and shapes defaulted', () => {
    expect(cleanItem({id: 'i', kind: 'marker', tool: 'tackle', shape: 'star', colour: 'red;background:url(x)', x: 1, y: 2}))
      .toEqual({id: 'i', kind: 'marker', tool: 'tackle', shape: 'circle', colour: '#E8452C', x: 1, y: 2});
    expect(cleanItem({id: 'i', kind: 'line', tool: 'kick', colour: '#00ff00', x1: 0, y1: 0, x2: 1, y2: 'a'})).toBeNull();
    expect(cleanItem({id: 'i', kind: 'line', tool: 'kick', colour: '#00ff00', x1: 0, y1: 0, x2: 1, y2: 3e4})).toMatchObject({colour: '#00ff00', y2: 2000});
    expect(cleanItem({id: 'i', kind: 'text', tool: 'note', x: 1, y: 1, text: 'x'.repeat(600)})).toMatchObject({text: 'x'.repeat(500)});
    expect(cleanItem({id: 'i', kind: 'text', tool: 'note', x: 1, y: 1, text: 5})).toBeNull();
    expect(cleanItem({id: 'i', kind: 'blob', tool: 'note'})).toBeNull();
    expect(cleanItem({id: 'i', kind: 'marker', tool: 'a b', x: 1, y: 1})).toBeNull();
    expect(cleanMap({id: 'm', name: 5, inDeck: 0, items: [{id: 'i', kind: 'marker', tool: 't', x: 1, y: 1}, {}]}))
      .toEqual({id: 'm', name: 'Map', inDeck: true, items: [{id: 'i', kind: 'marker', tool: 't', shape: 'circle', colour: '#E8452C', x: 1, y: 1}]});
    expect(cleanMap({id: 'm', name: 'Ours', inDeck: false})).toEqual({id: 'm', name: 'Ours', inDeck: false, items: []});
    expect(cleanMap({name: 'x'})).toBeNull();
  });
});

describe('the match\'s own fields', () => {
  test('the camera: a whole calibration or none, known points, an attack side', () => {
    expect(cleanCamera({cal: {halfX: 1, halfZ: 2, angle: 5, perMetre: 3, near: 4}, pts: {halfNear: {x: 1, z: 2}, nope: {x: 1, z: 1}, touch: {x: 'a'}}, attack: 'up'}))
      .toEqual({cal: {halfX: 1, halfZ: 2, angle: 1, perMetre: 3, near: 0}, pts: {halfNear: {x: 1, z: 2}}});
    expect(cleanCamera({cal: {halfX: 1, halfZ: 2, angle: 0, perMetre: 0}, attack: 'left'})).toEqual({attack: 'left'});
    expect(cleanCamera('x')).toEqual({});
  });

  test('the squad and the match card, bounded', () => {
    expect(cleanSquad([{num: 1, name: 'x'.repeat(50)}, {num: 1.5}, {num: 7}, 'x'])).toEqual([{num: 1, name: 'x'.repeat(40)}, {num: 7, name: ''}]);
    expect(cleanSquad(Array(80).fill({num: 2, name: 'a'}))).toHaveLength(60);
    expect(cleanSquad({})).toEqual([]);
    expect(cleanCard({date: 1, home: {name: 'H', pts: 1e5, tries: -2, players: [{num: 1, name: 'A', fr: true}, {num: 2.5}]}, away: null, ours: 'nope',
      scoring: [{min: 12.6, text: 'Try', score: '5-0'}, {text: 'no minute'}]}))
      .toEqual({date: '', home: {name: 'H', pts: 999, tries: 0, players: [{num: 1, name: 'A', fr: true}]}, away: {name: '', pts: null, tries: null, players: []},
        ours: 'home', scoring: [{min: 13, text: 'Try', score: '5-0'}]});
    expect(cleanCard(null)).toBeNull();
  });

  // A shirt number out of range is clamped (num(v, 1, 99)), not dropped as
  // an event's players' are: shirt 0 becomes a second number 1, 100 a 99.
  test.fails('a shirt number out of range is dropped, not made another player\'s', () => {
    expect(cleanSquad([{num: 1, name: 'A'}, {num: 0, name: 'B'}, {num: 100, name: 'C'}])).toEqual([{num: 1, name: 'A'}]);
  });

  test('ids, Veo\'s times, progress, lines, generated maps, types', () => {
    expect(cleanIds(['a', 'a', '<b>', 3, null])).toEqual(['a', '3']);
    expect(cleanIds('a')).toEqual([]);
    expect(cleanVeoTimes({'veo-half-600': 61.26, 'auto-x': 3, 'veo-lo-1': -1, 'veo-sc-1': 'x'})).toEqual({'veo-half-600': 61.3, 'veo-lo-1': 0});
    expect(cleanProgress({track: 10.6, tag: 'x', setup: 5, review: 2e6})).toEqual({track: 11, review: 1e6});
    expect(cleanTeamProgress({'a@b.c': {tag: 4}, 'nobody': {tag: 1}, 'c@d.e': {}})).toEqual({'a@b.c': {tag: 4}});
    expect(cleanLines(['a', 3, 'x'.repeat(2000)])).toEqual(['a', 'x'.repeat(1000)]);
    expect(cleanGenInDeck({'gen-kicks': false, 'gen-x1': true, 'other': true, 'gen-pens': 0})).toEqual({'gen-kicks': false, 'gen-pens': true});
    expect(cleanTypes(['tackle', 'a b', 4])).toEqual(['tackle']);
    expect(cleanTypes('tackle')).toBeNull();
  });

  test('the workflow, Custom\'s settings, the sport, names, dates and times', () => {
    expect(['reduced', 'full', 'custom', 'nope'].map(cleanWorkflow)).toEqual(['simple', 'full', 'custom', null]);
    expect(cleanCapture({passes: ['track', 'TRACK', 'track'], locate: ['kick', 'nope'], players: ['try'], off: ['lineout.zone', 'lineout.nope', 'nope.x', 5]}))
      .toEqual({passes: ['track'], locate: ['kick'], players: ['try'], off: ['lineout.zone']});
    expect(cleanCapture([])).toEqual({passes: [], locate: [], players: [], off: []});
    expect(cleanCapture(null)).toBeNull();
    expect([cleanSport('soccer'), cleanSport('cricket'), cleanSport(undefined)]).toEqual(['soccer', 'rugby', 'rugby']);
    expect([cleanName('x'.repeat(90)).length, cleanName(5), cleanSummary('y'.repeat(5000)).length]).toEqual([80, '', 4000]);
    expect([cleanDate('2026-11-08'), cleanDate('2026-11-8'), cleanTime('23:59'), cleanTime('24:00'), cleanTime('9:30')]).toEqual(['2026-11-08', '', '23:59', '', '']);
  });
});
