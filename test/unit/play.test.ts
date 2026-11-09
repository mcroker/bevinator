/* What each pass plays (ext/play.ts), through the one play follower the
   Veo tab and the harness run on each time update. Two kinds of pass, two
   behaviours: a continuous pass plays on through its filter's spans
   (Trace Game, strict; Tag Live, skipping dead spans; Queue's windows),
   a discrete pass plays the open item's clip and pauses at its end. */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { state, type View } from '../../src/state';
import { startApp } from '../../src/app';
import { createPlayFollower, filterSpans, passProgress, setPlayFilter, spanLength, playFilter, PLAY_FILTERS } from '../../src/ext/play';
import { setPlayDefaults } from '../../src/play-filter';
import type { TagEvent, TrackMark } from '../../src/types';
import { memoryStorage } from '../fakeSource';

const DUR = 5400;
let n = 0;
const mark = (kind: TrackMark['kind'], value: string, t: number, half: 1 | 2 = 1, more: Partial<TrackMark> = {}): TrackMark =>
  ({id: 'm'+(++n), kind, value, t, half, time: '', ...more});
const event = (type: string, videoTime: number, more: Partial<TagEvent> = {}): TagEvent =>
  ({id: 'e'+(++n), type, half: 1, time: '', videoTime, ...more});

/* The halves: kick-off at 60, half-time at 2460, H2 from 2700 to 5100. */
const HALVES = () => [mark('period', 'start', 60), mark('period', 'end', 2460), mark('period', 'start', 2700, 2), mark('period', 'end', 5100, 2)];

function follower(view: View){
  state.view = view;
  const seek = vi.fn(), pause = vi.fn();
  const f = createPlayFollower(seek, pause);
  /** Plays from `a` to `b` a second at a time, as time updates come. */
  const play = (a: number, b: number, step = 0.5) => { for(let t = a; t <= b + 1e-9; t += step) f(t, true, DUR); };
  return {f, seek, pause, play};
}

beforeEach(async () => {
  n = 0;
  await startApp({storage: memoryStorage()});
  state.storageArmed = true;
});

describe('filterSpans', () => {
  test('All is the whole video; nothing before the duration is known', () => {
    expect(filterSpans('tag', 'all', DUR)).toEqual([{start: 0, end: DUR}]);
    expect(filterSpans('tag', 'all', 0)).toBeNull();
    expect(filterSpans('tag', 'all', NaN)).toBeNull();
  });

  test('Game is the halves, 2 s either side; none until a half is marked', () => {
    expect(filterSpans('track', 'game', DUR)).toBeNull();
    state.marks = HALVES();
    expect(filterSpans('track', 'game', DUR)).toEqual([{start: 58, end: 2462}, {start: 2698, end: 5102}]);
  });

  test('until H2 starts, H1 runs on to the end of the video', () => {
    state.marks = [mark('period', 'start', 60)];
    expect(filterSpans('track', 'game', DUR)).toEqual([{start: 58, end: DUR}]);
  });

  test('Live is the ball in play, from Trace', () => {
    state.marks = [mark('zone', 'ourHalf', 100, 1, {poss: 'us'}), mark('ball', 'dead', 200), mark('zone', 'oppHalf', 300, 1, {poss: 'us'})];
    expect(filterSpans('tag', 'live', DUR)).toEqual([{start: 98, end: 201}, {start: 298, end: DUR}]);
  });

  test("Queue is the pass's windows, merged; none with nothing queued", () => {
    expect(filterSpans('tag', 'queue', DUR)).toBeNull();
    state.events = [event('tackle', 100), event('pass', 102), event('tackle', 500)];
    expect(filterSpans('tag', 'queue', DUR)).toEqual([{start: 97, end: 105}, {start: 497, end: 503}]);
  });

  test('a window past the end is cut at it', () => {
    state.events = [event('tackle', DUR - 1)];
    expect(filterSpans('tag', 'queue', DUR)).toEqual([{start: DUR - 4, end: DUR}]);
  });
});

test('spanLength: seconds under a minute and a half, else minutes', () => {
  expect(spanLength([{start: 0, end: 30}, {start: 100, end: 140}])).toBe('70 s');
  expect(spanLength([{start: 0, end: 600}])).toBe('10 m');
  expect(spanLength([])).toBe('0 s');
});

describe('the filter chosen', () => {
  test("each pass's own default, else All", () => {
    expect(PLAY_FILTERS.map(f => f[0])).toEqual(['all', 'game', 'live', 'queue']);
    expect(playFilter('track')).toBe('game');
    expect(playFilter('tag')).toBe('live');
    expect(playFilter('confirm')).toBe('all');
  });

  test('one chosen is kept per pass', () => {
    setPlayFilter('tag', 'queue');
    expect(playFilter('tag')).toBe('queue');
    expect(playFilter('track')).toBe('game');
  });

  test('with no defaults set (the web), All', () => {
    setPlayDefaults({});
    try { expect(playFilter('track')).toBe('all'); }
    finally { setPlayDefaults({track: 'game', tag: 'live'}); }
  });

  test('Queue chosen on a discrete pass goes on to its first still to do, as ›› does', () => {
    state.events = [event('lineout', 300, {by: 'veo', auto: {from: 'veo-lineout-3000'}})];
    state.view = 'confirm';
    setPlayFilter('confirm', 'queue');
    expect(state.confirmId).toBe(state.events[0].id);
  });
});

describe('a continuous pass', () => {
  test('Game is strict: on from before kick-off to the half\'s start', () => {
    state.marks = HALVES();
    const {f, seek} = follower('track');
    f(0, true, DUR); f(0.5, true, DUR);
    expect(seek).toHaveBeenCalledWith(58);
  });

  test('Game: on over half-time, even after a seek into it', () => {
    state.marks = HALVES();
    const {f, seek, play} = follower('track');
    play(100, 102);
    seek.mockClear();
    f(2550, true, DUR);         // a seek into half-time
    f(2550.5, true, DUR);
    expect(seek).toHaveBeenCalledWith(2698);
  });

  test('Game: run off a half\'s end, on to the next', () => {
    state.marks = HALVES();
    const {seek, play} = follower('track');
    play(2460, 2463);
    expect(seek).toHaveBeenCalledWith(2698);
  });

  test('Game: past full-time it pauses', () => {
    state.marks = HALVES();
    const {pause, play} = follower('track');
    play(5100, 5104);
    expect(pause).toHaveBeenCalled();
  });

  test('Live skips the dead spans', () => {
    state.marks = [mark('zone', 'ourHalf', 100, 1, {poss: 'us'}), mark('ball', 'dead', 200), mark('zone', 'oppHalf', 300, 1, {poss: 'us'})];
    const {seek, pause, play} = follower('tag');
    play(150, 205);
    expect(seek).toHaveBeenCalledWith(298);
    expect(seek).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
  });

  test('Live: a seek by hand into a dead span is left alone', () => {
    state.marks = [mark('zone', 'ourHalf', 100, 1, {poss: 'us'}), mark('ball', 'dead', 200), mark('zone', 'oppHalf', 300, 1, {poss: 'us'})];
    const {f, seek, play} = follower('tag');
    play(150, 152);
    f(250, true, DUR);
    play(250.5, 260);
    expect(seek).not.toHaveBeenCalled();
  });

  test('fresh: playback starting in a gap is moved on once', () => {
    state.marks = [mark('zone', 'ourHalf', 100, 1, {poss: 'us'}), mark('ball', 'dead', 200), mark('zone', 'oppHalf', 300, 1, {poss: 'us'})];
    const {seek, play} = follower('tag');
    play(0, 1);
    expect(seek).toHaveBeenCalledWith(98);
  });

  test('a change of pass or filter moves on from a gap again', () => {
    state.marks = [mark('zone', 'ourHalf', 100, 1, {poss: 'us'}), mark('ball', 'dead', 200), mark('zone', 'oppHalf', 300, 1, {poss: 'us'})];
    const {f, seek, play} = follower('tag');
    play(150, 151);
    f(250, true, DUR);          // a seek into the dead span: it stands
    play(250.5, 251);
    expect(seek).not.toHaveBeenCalled();
    state.view = 'track';       // no halves marked: Game plays everything
    play(251.5, 252);
    state.view = 'tag';
    play(252.5, 253);
    expect(seek).toHaveBeenCalledWith(298);
  });

  test("Queue: on between windows, and never stops at one's end but the last", () => {
    state.events = [event('tackle', 100), event('tackle', 500)];
    state.play = {tag: 'queue'};
    const {seek, pause, play} = follower('tag');
    play(98, 104);
    expect(seek).toHaveBeenCalledWith(497);
    play(500, 504);
    expect(pause).toHaveBeenCalledOnce();
  });

  test('All plays on, whatever is marked', () => {
    state.marks = HALVES();
    state.play = {track: 'all'};
    const {seek, pause, play} = follower('track');
    play(0, 10);
    play(2455, 2470);
    expect(seek).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
  });

  test('nothing while paused', () => {
    state.marks = HALVES();
    const {f, seek} = follower('track');
    f(0, false, DUR); f(0.5, false, DUR);
    expect(seek).not.toHaveBeenCalled();
  });
});

describe('a discrete pass', () => {
  /* Details' clip: from 3 s before to 2.5 s after, plus the type's playOn
     (a lineout's 3 s). */
  test("the open item's clip plays whole, then pauses at its end for the answer", () => {
    const lo = event('lineout', 300);
    state.events = [lo];
    state.clip = lo.id;
    const {seek, pause, play} = follower('review');
    play(297, 305);
    expect(pause).not.toHaveBeenCalled();
    expect(state.clip).toBe(lo.id);
    play(305.5, 305.5);
    expect(pause).toHaveBeenCalledOnce();
    expect(state.clip).toBeNull();
    expect(seek).not.toHaveBeenCalled();
  });

  test('a clip moved by its card ends where it was moved to', () => {
    const lo = event('lineout', 300);
    state.events = [lo];
    state.clip = lo.id;
    state.clipMore = {id: lo.id, start: 0, end: 3};
    const {pause, play} = follower('review');
    play(297, 308);
    expect(pause).not.toHaveBeenCalled();
    play(308.5, 308.5);
    expect(pause).toHaveBeenCalledOnce();
  });

  /* Confirm opens an event it asks about with confirmClip (3 s before to
     5 s after plus playOn: 297-308 for a lineout at 300), and the follower
     ends it by the same clip (itemClip, Confirm's clipAll). It once ended
     it by the plain clip, 2 s short, as the event isn't Confirm's own row. */
  test("Confirm: a set piece's clip runs to 5 s after plus its playOn (confirmClip)", () => {
    const lo = event('lineout', 300);
    state.events = [lo];
    state.clip = lo.id;
    const {pause, play} = follower('confirm');
    play(297, 307.5);
    expect(pause).not.toHaveBeenCalled();
    play(308.5, 308.5);
    expect(pause).toHaveBeenCalledOnce();
  });

  test('a seek out of the clip ends it where it is, without a pause', () => {
    const lo = event('lineout', 300);
    state.events = [lo];
    state.clip = lo.id;
    const {f, pause} = follower('review');
    f(298, true, DUR);
    f(1000, true, DUR);
    expect(state.clip).toBeNull();
    expect(pause).not.toHaveBeenCalled();
  });

  // A seek just past the end (+5 two seconds before it) once paused there,
  // as anything up to 5 s after the end counted as the clip running out.
  test('+5 past its end ends it without a pause; so does Play after a seek there while paused', () => {
    const lo = event('lineout', 300);
    state.events = [lo];
    state.clip = lo.id;
    const {f, pause} = follower('review');
    f(303.5, true, DUR);
    f(308.5, true, DUR);
    expect(state.clip).toBeNull();
    expect(pause).not.toHaveBeenCalled();
    state.clip = lo.id;
    f(300, false, DUR);
    f(307, false, DUR);
    f(307, true, DUR);
    expect(state.clip).toBeNull();
    expect(pause).not.toHaveBeenCalled();
  });

  // A clip past the video's end: the video stops there, paused, so the
  // clip was never seen to end and stayed open for good.
  test("a clip running past the video's end ends with it", () => {
    const lo = event('lineout', DUR - 2);
    state.events = [lo];
    state.clip = lo.id;
    const {f} = follower('review');
    f(DUR - 3, true, DUR);
    expect(state.clip).toBe(lo.id);
    f(DUR, false, DUR);
    expect(state.clip).toBeNull();
  });

  test('the clip waits while paused', () => {
    const lo = event('lineout', 300);
    state.events = [lo];
    state.clip = lo.id;
    const {f, pause} = follower('review');
    f(400, false, DUR);
    expect(state.clip).toBe(lo.id);
    expect(pause).not.toHaveBeenCalled();
  });

  test('a continuous pass has no clip: playback carries on', () => {
    const t = event('tackle', 300);
    state.events = [t];
    state.clip = t.id;
    state.play = {track: 'all'};
    const {pause, play} = follower('track');
    play(299, 320);
    expect(pause).not.toHaveBeenCalled();
  });

  test('Play between items plays on, and the item it passes opens in the box', () => {
    const a = event('lineout', 300), b = event('scrum', 420);
    state.events = [a, b];
    state.listFollow = true;
    const {seek, pause, play} = follower('confirm');
    play(290, 305);
    expect(state.confirmId).toBe(a.id);
    // Opened without its clip: nothing stops.
    expect(state.clip).toBeNull();
    play(305.5, 425);
    expect(state.confirmId).toBe(b.id);
    expect(seek).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
  });

  test('with Follow video off, nothing opens as it plays', () => {
    const a = event('lineout', 300);
    state.events = [a];
    state.listFollow = false;
    const {play} = follower('confirm');
    play(290, 305);
    expect(state.confirmId ?? null).toBeNull();
  });
});

describe('how far each pass has got', () => {
  test('only playing counts, stored every 5 s', () => {
    const {f, play} = follower('tag');
    play(0, 4);
    expect(state.progress.tag).toBeUndefined();
    play(4.5, 12);
    expect(state.progress.tag).toBe(10);
    // A seek on is no progress.
    f(3000, true, DUR);
    expect(state.progress.tag).toBe(10);
  });

  test('not on Setup or Report', () => {
    const {play} = follower('setup');
    play(0, 20);
    expect(state.progress.setup).toBeUndefined();
  });

  test('passProgress: a share of game time, mine and the furthest anyone has got', () => {
    expect(passProgress('tag', DUR)).toBeNull();
    state.marks = HALVES();
    state.progress = {tag: 1260};
    const p = passProgress('tag', DUR)!;
    expect(p.mine!.t).toBe(1260);
    // 1202 s of the halves' 4808 played.
    expect(p.mine!.share).toBeCloseTo(1202 / 4808, 6);
    expect(p.who).toBe('you');
    state.teamProgress = {'coach@club.org': {tag: 3000}};
    const q = passProgress('tag', DUR)!;
    expect(q.all!.t).toBe(3000);
    expect(q.who).toBe('coach');
    expect(q.mine!.t).toBe(1260);
    expect(passProgress('tag', 0)).toBeNull();
  });
});
