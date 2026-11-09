/* The session tier (session/session.ts): after each change only what moved
   of this person's place in the work goes to their other windows, never
   the match (that's ops) or a window's own settings. */

import { beforeEach, describe, expect, test } from 'vitest';
import { applySession, sessionAll, sessionBaseline, sessionChanges, SESSION_KEYS, type SessionPatch } from '../../src/session/session';
import { resetState, state } from '../../src/state';
import type { UndoEntry } from '../../src/undo';

beforeEach(() => { resetState(); sessionBaseline(); });

describe('what moved', () => {
  test('nothing changed, nothing to send', () => {
    expect(sessionChanges()).toBeNull();
  });

  test('only the session keys that changed, once', () => {
    state.view = 'check';
    state.confirmId = 'e1';
    expect(sessionChanges()).toEqual({view: 'check', confirmId: 'e1'});
    expect(sessionChanges()).toBeNull();
  });

  test('a change inside an object or list is seen (compared by content)', () => {
    state.myEventIds.push('e1');
    state.play.track = 'live';
    expect(sessionChanges()).toEqual({myEventIds: ['e1'], play: {track: 'live'}});
  });

  test('a key set back to what was last sent is still a change; the same content again is not', () => {
    state.view = 'check';
    sessionChanges();
    state.view = 'tag';
    expect(sessionChanges()).toEqual({view: 'tag'});
    state.listAt = {...state.listAt};
    expect(sessionChanges()).toBeNull();
  });

  test("the match tier and the window tier are never sent", () => {
    state.events.push({id: 'e1', type: 'tackle', half: 1, time: '00:10'});
    state.team = 'Us';
    state.tab = 'attack';
    state.keysOpen = true;
    state.listTodo.tag = true;
    state.viewOpen = true;
    state.storageArmed = true;
    expect(sessionChanges()).toBeNull();
    for(const k of ['events', 'team', 'tab', 'keysOpen', 'listTodo', 'viewOpen', 'storageArmed', 'activeMapId', 'mapTool'])
      expect(SESSION_KEYS as readonly string[]).not.toContain(k);
  });

  test('sessionAll is every session key and the whole undo', () => {
    state.undo.push({t: 'event+', id: 'e1'});
    const all = sessionAll();
    expect(Object.keys(all).sort()).toEqual([...SESSION_KEYS, 'undo'].sort());
    expect(all.undo).toEqual([{t: 'event+', id: 'e1'}]);
    expect(all).not.toHaveProperty('tab');
  });
});

describe('undo', () => {
  const a: UndoEntry = {t: 'event+', id: 'a'}, b: UndoEntry = {t: 'mark+', id: 'b'};

  test('a step added is sent alone', () => {
    state.undo.push(a);
    expect(sessionChanges()).toEqual({undoPush: a});
    state.undo.push(b);
    expect(sessionChanges()).toEqual({undoPush: b});
    expect(sessionChanges()).toBeNull();
  });

  test('a step taken back, or the list replaced, sends the whole list', () => {
    state.undo.push(a, b);
    sessionChanges();
    state.undo.pop();
    expect(sessionChanges()).toEqual({undo: [a]});
    state.undo = [b];
    expect(sessionChanges()).toEqual({undo: [b]});
  });
});

describe("another window's changes", () => {
  test('taken in, and not sent back as changes of this window', () => {
    applySession({view: 'review', reviewId: 'e9', undoPush: {t: 'event+', id: 'x'}});
    expect(state.view).toBe('review');
    expect(state.reviewId).toBe('e9');
    expect(state.undo).toEqual([{t: 'event+', id: 'x'}]);
    expect(sessionChanges()).toBeNull();
  });

  test('a whole undo list replaces this one', () => {
    state.undo.push({t: 'event+', id: 'old'});
    applySession({undo: [{t: 'mark+', id: 'm'}]});
    expect(state.undo).toEqual([{t: 'mark+', id: 'm'}]);
  });

  test('a value of the wrong shape is ignored; null is allowed either way', () => {
    applySession({view: 7, myEventIds: 'e1', overlay: 'yes', listAt: [1]} as unknown as SessionPatch);
    expect(state.view).toBe('tag');
    expect(state.myEventIds).toEqual([]);
    expect(state.overlay).toBe(true);
    expect(state.listAt).toEqual({discrete: 'off', continuous: 'below'});
    state.confirmId = 'e1';
    applySession({confirmId: null});
    expect(state.confirmId).toBeNull();
  });

  test("keys that aren't the session's are never taken", () => {
    applySession({team: 'Hijacked', events: [{id: 'x'}], storageArmed: true} as unknown as SessionPatch);
    expect(state.team).toBe('');
    expect(state.events).toEqual([]);
    expect(state.storageArmed).toBe(false);
  });

  test("the source's cues are cleaned as marks, keeping their label, Veo's time and kind", () => {
    applySession({external: [
      {id: 'veo-try-5000', kind: 'ball', value: 'dead', half: 1, t: 503, time: '08:23', label: 'Try'.repeat(20), veoT: 500, cue: 'try'},
      {id: 'veo-x', kind: 'ball', value: 'dead', half: 1, t: 1, time: '', cue: 'teleport', veoT: Infinity},
      {id: 'bad id', kind: 'ball', value: 'dead', half: 1, t: 1, time: ''},
      'not a mark',
    ]} as unknown as SessionPatch);
    expect(state.external).toHaveLength(2);
    expect(state.external[0]).toMatchObject({id: 'veo-try-5000', t: 503, veoT: 500, cue: 'try'});
    expect((state.external[0] as {label?: string}).label).toHaveLength(40);
    expect(state.external[1]).not.toHaveProperty('cue');
    expect(state.external[1]).not.toHaveProperty('veoT');
  });

  test('rubbish is ignored', () => {
    applySession(null as unknown as SessionPatch);
    applySession('view' as unknown as SessionPatch);
    expect(state.view).toBe('tag');
  });
});

test('a baseline starts counting from what holds now (a window taking over)', () => {
  state.view = 'stats';
  state.undo.push({t: 'event+', id: 'a'});
  sessionBaseline();
  expect(sessionChanges()).toBeNull();
});
