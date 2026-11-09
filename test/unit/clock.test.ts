/* The match clock (clock.ts): worked out from when it last started, so it
   never drifts and every device on a shared match agrees; against a
   recording the video is the clock instead. And ids (ids.ts). */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  applySharedClock, canSeek, clockLabel, currentSeconds, currentTime, currentVideoSeconds, fmtClock, fmtDate, pauseVideo, playVideo,
  resetClock, seekVideo, setClockFrom, setTimeSource, sharedClock, timeLabelAt, toggleClock, videoHalf, videoPlaying, videoSeconds,
} from '../../src/clock';
import { resetState, state } from '../../src/state';
import { connect, disconnect } from '../../src/session/link';
import type { Op } from '../../src/session/ops';
import type { TimeSource } from '../../src/types';
import { newId, validId } from '../../src/ids';

const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
let sent: Op[] = [];

beforeEach(() => {
  resetState();
  sent = [];
  connect({post: m => { const x = m as {t: string; op?: Op}; if(x.t === 'op') sent.push(x.op!); }, onMessage: () => {}, close: () => {}}, 'host');
});
afterEach(() => {
  // Stop it, so its interval doesn't run on into the next test.
  if(state.clockRunning) toggleClock();
  disconnect();
  setTimeSource(null);
});

const clockOps = () => sent.flatMap(o => o.k === 'match' && o.f.clock ? [o.f.clock] : []);

test('fmtClock: mm:ss, rounded, never negative, minutes past an hour', () => {
  expect(fmtClock(0)).toBe('00:00');
  expect(fmtClock(65.4)).toBe('01:05');
  expect(fmtClock(59.6)).toBe('01:00');
  expect(fmtClock(-3)).toBe('00:00');
  expect(fmtClock(3725)).toBe('62:05');
});

describe('the match clock', () => {
  test('runs from when it was started, in whole seconds, and stops where it got to', () => {
    toggleClock();
    expect(state.clockRunning).toBe(true);
    later(61_900);
    expect(currentSeconds()).toBe(61);
    expect(currentTime()).toBe('01:01');
    toggleClock();
    expect(state.clockRunning).toBe(false);
    expect(state.clockSeconds).toBe(61);
    later(10_000);
    expect(currentSeconds()).toBe(61);
  });

  test('started again, it carries on from where it stopped', () => {
    state.clockSeconds = 100;
    toggleClock();
    later(5_000);
    expect(clockLabel()).toBe('01:45');
  });

  test('every start, stop, reset and time typed goes to the other devices', () => {
    toggleClock();
    later(3_000);
    toggleClock();
    resetClock();
    setClockFrom('12:30');
    expect(clockOps().map(c => [c.running, c.seconds])).toEqual([[true, 0], [false, 3], [false, 0], [false, 750]]);
  });

  test("reset while running: from 0, now", () => {
    toggleClock();
    later(30_000);
    state.clockSeconds = currentSeconds();
    resetClock();
    later(2_000);
    expect(currentSeconds()).toBe(2);
  });

  test('a time typed: mm:ss or minutes; anything else is ignored', () => {
    setClockFrom('40');
    expect(state.clockSeconds).toBe(2400);
    setClockFrom(' 3:07 ');
    expect(state.clockSeconds).toBe(187);
    for(const bad of ['3:75', 'ten', '1:2:3', '', '-5']){
      setClockFrom(bad);
      expect(state.clockSeconds).toBe(187);
    }
    expect(clockOps()).toHaveLength(2);
  });

  test('typed while running: runs on from the time typed', () => {
    toggleClock();
    later(9_000);
    setClockFrom('20:00');
    later(4_000);
    expect(currentSeconds()).toBe(1204);
  });
});

describe('the shared clock', () => {
  test("another device's running clock: from its time, as sent, so both agree", () => {
    applySharedClock({running: true, seconds: 600, at: Date.now() - 12_000});
    expect(state.clockRunning).toBe(true);
    expect(state.clockSeconds).toBe(612);
    later(3_000);
    expect(currentSeconds()).toBe(615);
    const s = sharedClock();
    expect(s.running).toBe(true);
    expect(s.at).toBe(Date.now());
  });

  test('stopped: its time exactly', () => {
    toggleClock();
    applySharedClock({running: false, seconds: 1234, at: 0});
    expect(state.clockRunning).toBe(false);
    expect(state.clockSeconds).toBe(1234);
    later(5_000);
    expect(currentSeconds()).toBe(1234);
  });

  test('rubbish from the wire: 0 seconds, from now', () => {
    applySharedClock({running: true, seconds: NaN, at: 'soon'} as unknown as Parameters<typeof applySharedClock>[0]);
    expect(state.clockSeconds).toBe(0);
    later(2_000);
    expect(currentSeconds()).toBe(2);
    applySharedClock({running: false, seconds: -50, at: Date.now()});
    expect(state.clockSeconds).toBe(0);
  });

  test("tagging against a video, the shared clock isn't used", () => {
    setTimeSource({seconds: () => 0, label: () => '', seek: () => {}});
    applySharedClock({running: true, seconds: 600, at: Date.now()});
    expect(state.clockRunning).toBe(false);
    expect(state.clockSeconds).toBe(0);
  });
});

describe('against a recording', () => {
  function source(over: Partial<TimeSource> = {}){
    const s = {t: 123.456, playing: false, seeks: [] as number[]};
    const ts: TimeSource = {
      seconds: () => s.t, label: () => 'H1 '+fmtClock(s.t), labelAt: t => 'at '+fmtClock(t),
      seek: t => { s.seeks.push(t); s.t = t; }, play: () => { s.playing = true; }, pause: () => { s.playing = false; },
      playing: () => s.playing, half: () => 2, ...over,
    };
    setTimeSource(ts);
    return s;
  }

  test("the video is the clock: its label, its seconds to a tenth, its half", () => {
    source();
    toggleClock(); // the match clock running makes no difference
    later(60_000);
    expect(currentTime()).toBe('H1 02:03');
    expect(currentSeconds()).toBe(123.5);
    expect(currentVideoSeconds()).toBe(123.5);
    expect(videoSeconds()).toBe(123.456);
    expect(timeLabelAt(70)).toBe('at 01:10');
    expect(videoHalf()).toBe(2);
    expect(canSeek()).toBe(true);
  });

  test('seek, play and pause drive it; a seek is never before the start', () => {
    const s = source();
    seekVideo(-4);
    seekVideo(30);
    expect(s.seeks).toEqual([0, 30]);
    playVideo();
    expect(videoPlaying()).toBe(true);
    pauseVideo();
    expect(videoPlaying()).toBe(false);
  });

  test('a source without the extras: a plain time label, no half, never playing', () => {
    source({labelAt: undefined, half: undefined, play: undefined, pause: undefined, playing: undefined});
    expect(timeLabelAt(70)).toBe('01:10');
    expect(videoHalf()).toBeNull();
    playVideo();
    expect(videoPlaying()).toBe(false);
  });

  test('live, with no recording: no video time, seeks do nothing', () => {
    state.clockSeconds = 300;
    expect(currentVideoSeconds()).toBeUndefined();
    expect(videoSeconds()).toBe(0);
    expect(canSeek()).toBe(false);
    expect(videoHalf()).toBeNull();
    expect(timeLabelAt(70)).toBe('01:10');
    seekVideo(10);
    expect(currentSeconds()).toBe(300);
  });
});

test('fmtDate: for people, or as given when it is not a date', () => {
  // The comma is the ICU version's.
  expect(fmtDate('2026-11-08')).toMatch(/^Sun,? 8 Nov 2026$/);
  expect(fmtDate('soon')).toBe('soon');
});

describe('ids', () => {
  test('valid: letters, digits, _ and -, up to 64; a finite number as its string', () => {
    expect(validId('auto-to-abc_1')).toBe('auto-to-abc_1');
    expect(validId(12)).toBe('12');
    expect(validId('x'.repeat(64))).toHaveLength(64);
  });

  test('anything that could break markup or a Firestore path is refused', () => {
    for(const bad of ['', 'x'.repeat(65), 'a/b', '../x', '<img>', 'a b', 'a"b', 'é', NaN, Infinity, null, undefined, {}, ['a'], true])
      expect(validId(bad)).toBeNull();
  });

  test("a real id is 20 of Firestore's characters, and always valid", async () => {
    const real = (await vi.importActual<typeof import('../../src/ids')>('../../src/ids')).newId;
    const ids = Array.from({length: 50}, real);
    for(const id of ids) expect(id).toMatch(/^[A-Za-z0-9]{20}$/);
    expect(new Set(ids).size).toBe(50);
    // The tests' own are counted (test/setup.ts).
    expect(newId()).toMatch(/^id\d{4}$/);
  });
});
