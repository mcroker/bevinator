/* A change made in another window arrives as an op (session/ops.ts) and is
   applied here through the sanitiser, as a match file would be: what
   doesn't fit is dropped, never half applied. */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { applyOp, applyMatchFields, type Op } from '../../src/session/ops';
import { resetState, state } from '../../src/state';
import { onOtherSport } from '../../src/sports';
import type { TagEvent, TrackMark } from '../../src/types';

const ev = (id: string, f: Partial<TagEvent> = {}): TagEvent => ({id, type: 'tackle', half: 1, time: '01:00', ...f});
const mk = (id: string, f: Partial<TrackMark> = {}): TrackMark => ({id, kind: 'ball', value: 'dead', half: 1, t: 30, time: '00:30', ...f});
// Ops off the wire are untrusted: anything may be in them.
const op = (o: unknown) => applyOp(o as Op);

beforeEach(() => { resetState(); });

describe('events', () => {
  test('a new event is added, the same id again replaces it', () => {
    expect(op({k: 'event', e: ev('e1')})).toBe(true);
    expect(op({k: 'event', e: ev('e1', {outcome: 'made'})})).toBe(true);
    expect(state.events).toEqual([ev('e1', {outcome: 'made'})]);
  });

  test('an event the sanitiser refuses is dropped', () => {
    expect(op({k: 'event', e: ev('bad id/../x')})).toBe(false);
    expect(op({k: 'event', e: {...ev('e2'), type: 'noSuchType'}})).toBe(false);
    expect(op({k: 'event', e: {...ev('e3'), half: 0}})).toBe(false);
    expect(op({k: 'event', e: null})).toBe(false);
    expect(state.events).toEqual([]);
  });

  test("an event is cleaned on the way in: what isn't the catalogue's goes", () => {
    op({k: 'event', e: {...ev('e1'), outcome: 'flattened', time: '01:00:00:00:00', attrs: {side: 'opp', evil: '<script>'}, junk: 1}});
    const e = state.events[0] as TagEvent & {junk?: number};
    expect(e.outcome).toBeUndefined();
    expect(e.time).toBe('01:00:00');
    expect(e.attrs).toEqual({side: 'opp'});
    expect(e.junk).toBeUndefined();
  });

  test('a patch merges into the event, a null field removes it', () => {
    state.events = [ev('e1', {outcome: 'made', attrs: {side: 'opp'}})];
    expect(op({k: 'eventPatch', id: 'e1', f: {outcome: null, attrs: {side: 'us'}}})).toBe(true);
    expect(state.events).toEqual([ev('e1', {attrs: {side: 'us'}})]);
  });

  test("a patch can't change an event's id, and one that would break it is dropped", () => {
    state.events = [ev('e1')];
    op({k: 'eventPatch', id: 'e1', f: {id: 'other'}});
    expect(state.events.map(e => e.id)).toEqual(['e1']);
    expect(op({k: 'eventPatch', id: 'e1', f: {type: 'noSuchType'}})).toBe(false);
    expect(state.events).toEqual([ev('e1')]);
  });

  test('a patch to an event this window lacks, or with a bad id or body, is dropped', () => {
    state.events = [ev('e1')];
    expect(op({k: 'eventPatch', id: 'nope', f: {outcome: 'made'}})).toBe(false);
    expect(op({k: 'eventPatch', id: '<e1>', f: {outcome: 'made'}})).toBe(false);
    expect(op({k: 'eventPatch', id: 'e1', f: null})).toBe(false);
    expect(op({k: 'eventPatch', id: 'e1', f: 'outcome'})).toBe(false);
    expect(state.events).toEqual([ev('e1')]);
  });

  test("deleting an event also closes its kick prompt, and isn't fussed by one already gone", () => {
    state.events = [ev('e1'), ev('e2')];
    state.pendingKickId = 'e1';
    expect(op({k: 'eventDel', id: 'e1'})).toBe(true);
    expect(op({k: 'eventDel', id: 'e1'})).toBe(true);
    expect(state.events.map(e => e.id)).toEqual(['e2']);
    expect(state.pendingKickId).toBeNull();
  });
});

describe('marks', () => {
  test('a mark is added or replaced, a bad one dropped, and removed by id', () => {
    expect(op({k: 'mark', m: mk('m1')})).toBe(true);
    expect(op({k: 'mark', m: mk('m1', {t: 31})})).toBe(true);
    expect(state.marks).toEqual([mk('m1', {t: 31})]);
    expect(op({k: 'mark', m: mk('m2', {value: 'sideways'})})).toBe(false);
    // Numbers out of range are brought into it; one that isn't a number drops the mark.
    expect(op({k: 'mark', m: mk('m3', {t: NaN})})).toBe(false);
    expect(op({k: 'mark', m: {...mk('m4'), kind: 'teleport'}})).toBe(false);
    expect(state.marks.map(m => m.id)).toEqual(['m1']);
    expect(op({k: 'markDel', id: 'm1'})).toBe(true);
    expect(state.marks).toEqual([]);
  });

  test("a dead ball keeps only the sport's reasons", () => {
    op({k: 'mark', m: mk('m1', {reason: 'teleported' as TrackMark['reason'], to: 'nobody' as 'us'})});
    expect(state.marks[0].reason).toBeUndefined();
    expect(state.marks[0].to).toBeUndefined();
  });
});

describe('maps and their items', () => {
  const item = {id: 'i1', kind: 'marker', tool: 'tackle', shape: 'circle', colour: '#ff0000', x: 10, y: 20};

  test('a new map, then renamed by the same op; an empty name keeps the old', () => {
    expect(op({k: 'map', id: 'mp1', name: 'Kicks', inDeck: true, isNew: true})).toBe(true);
    expect(state.maps).toEqual([{id: 'mp1', name: 'Kicks', inDeck: true, items: []}]);
    op({k: 'map', id: 'mp1', name: 'Our kicks', inDeck: false});
    expect(state.maps[0]).toMatchObject({name: 'Our kicks', inDeck: false});
    op({k: 'map', id: 'mp1', name: '', inDeck: true});
    expect(state.maps[0].name).toBe('Our kicks');
    expect(op({k: 'map', id: 'no good', name: 'x', inDeck: true})).toBe(false);
    expect(state.maps).toHaveLength(1);
  });

  test("an item goes on its map; one for a map this window lacks, or that isn't an item, is dropped", () => {
    op({k: 'map', id: 'mp1', name: 'Kicks', inDeck: true});
    expect(op({k: 'item', mapId: 'mp1', it: item})).toBe(true);
    expect(op({k: 'item', mapId: 'mp1', it: {...item, x: 15}})).toBe(true);
    expect(state.maps[0].items).toEqual([{...item, x: 15}]);
    expect(op({k: 'item', mapId: 'gone', it: {...item, id: 'i2'}})).toBe(false);
    expect(op({k: 'item', mapId: 'mp1', it: {...item, id: 'i3', x: 'left'}})).toBe(false);
    expect(op({k: 'item', mapId: 'mp1', it: {...item, id: 'i4', kind: 'iframe'}})).toBe(false);
    expect(state.maps[0].items.map(i => i.id)).toEqual(['i1']);
  });

  test('items are removed from whichever map holds them; bad ids are ignored', () => {
    op({k: 'map', id: 'mp1', name: 'A', inDeck: true});
    op({k: 'map', id: 'mp2', name: 'B', inDeck: true});
    op({k: 'item', mapId: 'mp1', it: item});
    op({k: 'item', mapId: 'mp2', it: {...item, id: 'i2'}});
    expect(op({k: 'itemsDel', ids: ['i1', 'i2', '../x', 7]})).toBe(true);
    expect(state.maps.flatMap(m => m.items)).toEqual([]);
    expect(op({k: 'itemsDel', ids: 'i1'})).toBe(true);
  });

  test('deleting the map in use moves this window to the first left, or none', () => {
    op({k: 'map', id: 'mp1', name: 'A', inDeck: true});
    op({k: 'map', id: 'mp2', name: 'B', inDeck: true});
    state.activeMapId = 'mp2';
    op({k: 'mapDel', id: 'mp1', items: []});
    expect(state.activeMapId).toBe('mp2');
    op({k: 'mapDel', id: 'mp2', items: []});
    expect(state.maps).toEqual([]);
    expect(state.activeMapId).toBeNull();
  });
});

describe('the match itself', () => {
  test('each field given is cleaned; fields not given are left as they are', () => {
    state.opp = 'Rivals';
    state.summary = 'kept';
    op({k: 'match', f: {team: 'Us', dismissed: ['a', 'a', 'bad id', 3], veoTimes: {'veo-try-100': 10.04, 'not-veo': 3, 'veo-x': -1, 'veo-y': 'soon'}, date: '2026-11-08', time: '25:99'}});
    expect(state.team).toBe('Us');
    expect(state.opp).toBe('Rivals');
    expect(state.summary).toBe('kept');
    expect(state.dismissed).toEqual(['a', '3']);
    expect(state.veoTimes).toEqual({'veo-try-100': 10, 'veo-x': 0});
    expect(state.date).toBe('2026-11-08');
    expect(state.time).toBe('');
  });

  test('a workflow the sport has not got is ignored; a good one is taken', () => {
    state.workflow = 'default';
    applyMatchFields({workflow: 'chaos' as 'full'});
    expect(state.workflow).toBe('default');
    applyMatchFields({workflow: 'full'});
    expect(state.workflow).toBe('full');
  });

  test('observations are cleaned to lines of text', () => {
    applyMatchFields({observations: {attack: ['Go forward', 3, null], defence: 'not a list'} as never, observationsTouched: 1 as never});
    expect(state.observations.attack).toEqual(['Go forward']);
    expect(state.observations.defence).toEqual([]);
    expect(state.observationsTouched).toBe(true);
  });

  test("the match clock from another window: running from the time it was sent", () => {
    applyMatchFields({clock: {running: true, seconds: 60, at: Date.now() - 5000}});
    expect(state.clockRunning).toBe(true);
    expect(state.clockSeconds).toBe(65);
    applyMatchFields({clock: {running: false, seconds: 90, at: Date.now()}});
    expect(state.clockRunning).toBe(false);
    expect(state.clockSeconds).toBe(90);
  });

  test('a match of another sport is not read: the page reloads into it', () => {
    const reload = vi.fn();
    onOtherSport(reload);
    try{
      state.team = 'Before';
      applyMatchFields({sport: 'soccer', team: 'After'});
      expect(state.team).toBe('Before');
      expect(reload).toHaveBeenCalledWith('soccer');
      applyMatchFields({sport: 'rugby', team: 'After'});
      expect(state.team).toBe('After');
    } finally { onOtherSport(null); }
  });

  test("rubbish for the match's fields does nothing", () => {
    expect(op({k: 'match', f: null})).toBe(true);
    expect(op({k: 'match', f: 'team'})).toBe(true);
    expect(state.team).toBe(resetStateTeam());
  });

  test("a replace is the caller's (a whole match, loaded as a file is)", () => {
    expect(op({k: 'replace', snap: {events: [ev('e1')]}})).toBe(false);
    expect(state.events).toEqual([]);
  });
});

function resetStateTeam(){ const t = state.team; resetState(); const fresh = state.team; state.team = t; return fresh; }

/* Observations' sections are the sport's (observationKeys): applyMatchFields
   once copied rugby's four by name, so football's Discipline, edited in one
   window, was lost in the others, which gained an empty Kicking. */
test("another sport's observations reach the other windows section by section", async () => {
  vi.resetModules();
  const sports = await import('../../src/sports');
  sports.useSport(sports.SPORTS.soccer);
  await sports.activateSport();
  const fresh = await import('../../src/session/ops');
  const {state: st} = await import('../../src/state');
  fresh.applyMatchFields({observations: {attack: ['A'], defence: [], setpiece: [], discipline: ['Two yellows']}});
  expect(st.observations).toEqual({attack: ['A'], defence: [], setpiece: [], discipline: ['Two yellows']});
});
