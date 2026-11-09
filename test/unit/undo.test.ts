/* Undo (undo.ts) takes back this device's own last action, whatever it
   implied, as one step, and tells the other windows (and a shared match)
   through the same write helpers as the action did. */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { canUndo, lastUndo, noteUndo, onUndoChange, undo, undoGroup } from '../../src/undo';
import { resetState, state } from '../../src/state';
import { setTimeSource, fmtClock } from '../../src/clock';
import { log, markRejected, removeEvent, undoLast } from '../../src/tagging';
import { markDead, markZoneKey, moveEvent, moveMark, removeAllMarks, removeMark, setMarkPoss } from '../../src/track';
import { connect, disconnect } from '../../src/session/link';
import type { Op } from '../../src/session/ops';
import type { TagEvent } from '../../src/types';

/* The video, by hand: a recording paused at `now`. */
let now = 0;
const at = (t: number) => { now = t; };
/* What went to the other windows, as ops. */
let sent: Op[] = [];

beforeEach(() => {
  resetState();
  now = 0;
  sent = [];
  setTimeSource({seconds: () => now, label: () => fmtClock(now), labelAt: fmtClock, seek: t => { now = t; }});
  connect({post: m => { const x = m as {t: string; op?: Op}; if(x.t === 'op') sent.push(x.op!); }, onMessage: () => {}, close: () => {}}, 'host');
});
afterEach(() => { disconnect(); setTimeSource(null); });

const opsOf = (k: Op['k']) => sent.filter(o => o.k === k);

describe('a tag', () => {
  test('tagged, then undone: gone here and for the other windows', () => {
    at(70);
    const e = log('tackle', 'made')!;
    expect(lastUndo()).toEqual({t: 'event+', id: e.id});
    expect(undo()).toBe(true);
    expect(state.events).toEqual([]);
    expect(opsOf('eventDel')).toEqual([{k: 'eventDel', id: e.id}]);
    expect(canUndo()).toBe(false);
    expect(undo()).toBe(false);
  });

  test('a removal undone puts the event back as it was, and sends it again', () => {
    at(70);
    const e = log('tackle', 'made', {side: 'opp'})!;
    const copy = structuredClone(e);
    removeEvent(e.id);
    expect(state.events).toEqual([]);
    undo();
    expect(state.events).toEqual([copy]);
    expect(opsOf('event').at(-1)).toEqual({k: 'event', e: copy});
    // The removal is undone: the tag before it is still to undo.
    expect(state.undo).toEqual([{t: 'event+', id: e.id}]);
  });

  test("undoing doesn't add steps of its own", () => {
    at(70);
    log('tackle');
    log('carry');
    undo();
    expect(state.undo).toHaveLength(1);
  });

  test('a tag someone else already removed: the step is used up and nothing else goes', () => {
    at(70);
    const a = log('tackle')!, b = log('carry')!;
    state.events = state.events.filter(e => e.id !== b.id);
    expect(undo()).toBe(true);
    expect(state.events.map(e => e.id)).toEqual([a.id]);
    expect(opsOf('eventDel')).toEqual([]);
  });

  test('a rejected suggestion, undone, is open again', () => {
    at(70);
    const e = log('kick')!;
    e.auto = {from: 'x', rule: 'kick', outcome: 'touch'} as TagEvent['auto'];
    markRejected(e);
    expect(e.verdict).toBe('rejected');
    undo();
    expect(e.verdict).toBeUndefined();
    expect(opsOf('eventPatch').at(-1)).toEqual({k: 'eventPatch', id: e.id, f: {verdict: null}});
  });
});

describe("Trace's marks", () => {
  test('a click, with the half start it implied, is one step', () => {
    at(100);
    markZoneKey('oppHalf', 'us');
    expect(state.marks.map(m => m.kind).sort()).toEqual(['period', 'zone']);
    expect(state.undo).toHaveLength(1);
    expect(lastUndo()).toMatchObject({t: 'group', label: 'a tracked click'});
    undo();
    expect(state.marks).toEqual([]);
    expect(opsOf('markDel')).toHaveLength(2);
  });

  test('the next click is a step of its own', () => {
    at(100);
    markZoneKey('oppHalf', 'us');
    at(110);
    markZoneKey('opp22', 'us');
    undo();
    expect(state.marks.map(m => m.value).sort()).toEqual(['oppHalf', 'start']);
  });

  test('a dead ball, and a removed mark, undone', () => {
    at(100);
    markZoneKey('oppHalf', 'us');
    at(120);
    const dead = markDead()!;
    expect(dead).toMatchObject({kind: 'ball', value: 'dead'});
    removeMark(dead.id);
    expect(state.marks.some(m => m.id === dead.id)).toBe(false);
    undo();
    expect(state.marks.find(m => m.id === dead.id)).toEqual(dead);
    undo();
    expect(state.marks.some(m => m.id === dead.id)).toBe(false);
  });

  test('moved in time and given to the other side: back as it was', () => {
    at(100);
    markZoneKey('oppHalf', 'us');
    const m = state.marks.find(x => x.kind === 'zone')!;
    moveMark(m.id, 103.04);
    expect(m.t).toBe(103);
    setMarkPoss(m.id, 'opp');
    undo();
    expect(m.poss).toBe('us');
    undo();
    expect(m).toMatchObject({t: 100, time: '01:40'});
    expect(opsOf('mark').at(-1)).toEqual({k: 'mark', m});
  });

  test("a nobody's ball moved back to ours keeps no poss", () => {
    at(100);
    markZoneKey('oppHalf');
    const m = state.marks.find(x => x.kind === 'zone')!;
    expect(m).not.toHaveProperty('poss');
    setMarkPoss(m.id, 'us');
    undo();
    expect(m).not.toHaveProperty('poss');
  });

  test('Delete all comes back with one undo', () => {
    at(100);
    markZoneKey('oppHalf', 'us');
    at(120);
    markDead();
    const before = structuredClone(state.marks);
    expect(removeAllMarks()).toBe(3);
    expect(state.marks).toEqual([]);
    undo();
    const byId = (a: {id: string}, b: {id: string}) => a.id < b.id ? -1 : 1;
    expect(state.marks.slice().sort(byId)).toEqual(before.sort(byId));
  });
});

describe('an event moved in time', () => {
  test('back where it was', () => {
    at(70);
    const e = log('advantage')!;
    moveEvent(e.id, 75);
    expect(e).toMatchObject({videoTime: 75, time: '01:15'});
    undo();
    expect(e).toMatchObject({videoTime: 70, time: '01:10'});
  });

  test('a suggestion moved by hand follows its evidence again once undone', () => {
    at(70);
    const e = log('turnover')!;
    e.auto = {from: 'm1', rule: 'turnover'} as TagEvent['auto'];
    moveEvent(e.id, 72);
    expect(e.auto?.moved).toBe(true);
    undo();
    expect(e.auto).toEqual({from: 'm1', rule: 'turnover'});
    expect(opsOf('eventPatch').at(-1)).toEqual({k: 'eventPatch', id: e.id, f: {time: '01:10', videoTime: 70, auto: e.auto}});
  });
});

describe('groups', () => {
  test('nested groups are one step; a group of one is that step; an empty one is none', () => {
    const told = vi.fn();
    onUndoChange(told);
    undoGroup('outer', () => {
      noteUndo({t: 'event+', id: 'a'});
      undoGroup('inner', () => noteUndo({t: 'event+', id: 'b'}));
    });
    expect(state.undo).toEqual([{t: 'group', label: 'outer', items: [{t: 'event+', id: 'a'}, {t: 'event+', id: 'b'}]}]);
    undoGroup('one', () => noteUndo({t: 'mark+', id: 'c'}));
    expect(lastUndo()).toEqual({t: 'mark+', id: 'c'});
    expect(undoGroup('none', () => 5)).toBe(5);
    expect(state.undo).toHaveLength(2);
    expect(told).toHaveBeenCalledTimes(2);
  });

  test("a step that throws still closes its group", () => {
    expect(() => undoGroup('boom', () => { noteUndo({t: 'event+', id: 'a'}); throw new Error('x'); })).toThrow();
    noteUndo({t: 'event+', id: 'b'});
    expect(state.undo).toEqual([{t: 'event+', id: 'a'}, {t: 'event+', id: 'b'}]);
  });

  test('a group undoes newest first', () => {
    at(70);
    const order: string[] = [];
    undoGroup('two', () => { log('tackle'); log('carry'); });
    const ids = state.events.map(e => e.id);
    disconnect();
    connect({post: m => { const x = m as {op?: Op}; if(x.op?.k === 'eventDel') order.push(x.op.id); }, onMessage: () => {}, close: () => {}}, 'host');
    undo();
    expect(order).toEqual([ids[1], ids[0]]);
  });
});

describe('after a reload (nothing to undo here)', () => {
  test('the last tag goes', () => {
    state.events = [
      {id: 'a', type: 'tackle', half: 1, time: '01:00'},
      {id: 'b', type: 'carry', half: 1, time: '02:00'},
    ];
    undoLast();
    expect(state.events.map(e => e.id)).toEqual(['a']);
  });

  test("on a shared match only this person's own: never someone else's", () => {
    state.share.code = 'match1';
    state.events = [
      {id: 'mine', type: 'tackle', half: 1, time: '01:00'},
      {id: 'theirs', type: 'carry', half: 1, time: '02:00'},
    ];
    state.myEventIds = ['mine'];
    undoLast();
    expect(state.events.map(e => e.id)).toEqual(['theirs']);
    // Undo again is that removal's own step; past it, nothing of mine is left.
    undoLast();
    expect(state.events.map(e => e.id).sort()).toEqual(['mine', 'theirs']);
    state.undo = [];
    state.myEventIds = [];
    undoLast();
    expect(state.events).toHaveLength(2);
  });
});
