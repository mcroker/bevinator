/* The open item's clip (clip.ts): the one way a clip plays on every
   discrete pass, and its card's Start / End −3 / +3 and ▶ Kick, played
   on a fake player as the video. */

import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { state } from '../../src/state';
import { startApp } from '../../src/app';
import { setTimeSource } from '../../src/clock';
import { playerTime } from '../../src/ext/cues';
import { CLIP_STEP, clipShift, moveClip, playClip, playKick, shifted } from '../../src/clip';
import { fakePlayer, memoryStorage, type FakePlayer } from '../fakeSource';

const BASE = {start: 97, end: 105};
let p: FakePlayer;

beforeEach(async () => {
  p = fakePlayer();
  await startApp({timeSource: playerTime(() => p), storage: memoryStorage()});
});
afterEach(() => { setTimeSource(null); });

describe('shifted', () => {
  test("only the item whose clip was moved", () => {
    state.clipMore = {id: 'a', start: -3, end: 6};
    expect(shifted('a', BASE)).toEqual({start: 94, end: 111});
    expect(shifted('b', BASE)).toEqual(BASE);
  });

  test('never before 0, and always at least a second long', () => {
    state.clipMore = {id: 'a', start: -200, end: -50};
    expect(shifted('a', BASE)).toEqual({start: 0, end: 55});
    state.clipMore = {id: 'a', start: 6, end: -9};
    expect(shifted('a', BASE)).toEqual({start: 103, end: 104});
  });
});

describe('playClip', () => {
  test('makes it the clip on show and plays from its start', () => {
    playClip('a', BASE);
    expect(state.clip).toBe('a');
    expect(p.time()).toBe(97);
    expect(p.paused()).toBe(false);
  });

  test('or from inside it', () => {
    playClip('a', BASE, 100);
    expect(p.time()).toBe(100);
  });

  test('from its start as moved', () => {
    state.clipMore = {id: 'a', start: -3, end: 0};
    playClip('a', BASE);
    expect(p.time()).toBe(94);
  });

  test('nothing without a video (the web build, live)', () => {
    setTimeSource(null);
    playClip('a', BASE);
    expect(state.clip).toBeNull();
  });
});

describe('moveClip', () => {
  test('a new start plays it again from there', () => {
    moveClip('a', BASE, 'start', -CLIP_STEP);
    expect(clipShift('a', 'start')).toBe(-3);
    expect(p.time()).toBe(94);
    expect(state.clip).toBe('a');
    expect(p.paused()).toBe(false);
  });

  test('a later end plays on from where it paused, while still within it', () => {
    p.seek(104);
    moveClip('a', BASE, 'end', CLIP_STEP);
    expect(clipShift('a', 'end')).toBe(3);
    expect(p.time()).toBe(104);
    expect(state.clip).toBe('a');
    expect(p.paused()).toBe(false);
  });

  test('a later end with the video elsewhere only moves it', () => {
    p.seek(300);
    moveClip('a', BASE, 'end', CLIP_STEP);
    expect(clipShift('a', 'end')).toBe(3);
    expect(p.paused()).toBe(true);
    expect(state.clip).toBeNull();
  });

  test('moves add up for one item, and start again for another', () => {
    moveClip('a', BASE, 'end', 3);
    moveClip('a', BASE, 'end', 3);
    expect(clipShift('a', 'end')).toBe(6);
    moveClip('b', BASE, 'start', -3);
    expect(clipShift('b', 'start')).toBe(-3);
    expect(clipShift('a', 'end')).toBe(0);
  });
});

describe('playKick', () => {
  test('the clip runs on to 6 s after the kick, playing from 3 s before it', () => {
    playKick('a', BASE, 120);
    expect(shifted('a', BASE)).toEqual({start: 97, end: 126});
    expect(p.time()).toBe(117);
    expect(state.clip).toBe('a');
  });

  test('a kick inside the clip leaves its end, and never plays from before its start', () => {
    playKick('a', BASE, 98);
    expect(shifted('a', BASE)).toEqual(BASE);
    expect(p.time()).toBe(97);
  });
});
