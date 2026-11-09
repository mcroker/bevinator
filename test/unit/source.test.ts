/* A video source's Player over a <video> on the page (ext/source.ts
   htmlVideoPlayer, Veo's), and which cue kinds the app reads. The page
   may swap its <video> (Veo does while a recording loads), so the player
   looks it up afresh, hears its events on the way down, and keeps the
   speed chosen. */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { htmlVideoPlayer, isCueKind } from '../../src/ext/source';

let video: HTMLVideoElement | null;
function makeVideo(o: {duration?: number; readyState?: number; ended?: boolean} = {}){
  const v = document.createElement('video');
  let t = 0, paused = true;
  Object.defineProperties(v, {
    duration: {get: () => o.duration ?? NaN},
    readyState: {get: () => o.readyState ?? 4},
    ended: {get: () => !!o.ended},
    currentTime: {get: () => t, set: (x: number) => { t = x; }},
    paused: {get: () => paused},
    play: {value: () => { paused = false; return Promise.resolve(); }},
    pause: {value: () => { paused = true; }},
  });
  document.body.appendChild(v);
  return v;
}
const player = () => htmlVideoPlayer(() => video, [1, 2]);

beforeEach(() => { video = makeVideo({duration: 5400}); });
afterEach(() => { document.body.innerHTML = ''; });

describe('htmlVideoPlayer', () => {
  test('reads and drives the <video>', () => {
    const p = player();
    expect(p.duration()).toBe(5400);
    p.seek(120);
    expect(p.time()).toBe(120);
    p.seek(-4);
    expect(p.time()).toBe(0);
    p.play();
    expect(p.paused()).toBe(false);
    p.pause();
    expect(p.paused()).toBe(true);
    p.setMuted(true);
    expect(p.muted()).toBe(true);
    p.setRate(2);
    expect(p.rate()).toBe(2);
    expect(video!.playbackRate).toBe(2);
    expect(p.element!()).toBe(video);
    expect(p.rates).toEqual([1, 2]);
  });

  test('with no <video> yet: nothing, and nothing breaks', () => {
    video = null;
    const p = player();
    expect([p.time(), p.duration(), p.paused(), p.muted(), p.status()]).toEqual([0, 0, true, false, 'loading']);
    expect(() => { p.play(); p.pause(); p.seek(3); p.setMuted(true); p.setRate(2); }).not.toThrow();
    expect(p.rate()).toBe(2);
  });

  test('a duration not yet known is 0', () => {
    video = makeVideo();
    expect(player().duration()).toBe(0);
    video = makeVideo({duration: Infinity});
    expect(player().duration()).toBe(0);
  });

  test('status: loading, ready, buffering while playing, ended', () => {
    video = makeVideo({readyState: 0});
    expect(player().status()).toBe('loading');
    video = makeVideo({readyState: 2});
    const p = player();
    expect(p.status()).toBe('ready');
    p.play();
    expect(p.status()).toBe('buffering');
    video = makeVideo({readyState: 4, ended: true});
    expect(player().status()).toBe('ended');
  });

  test("hears its own <video>'s events, and only its own", () => {
    const p = player(), fn = vi.fn();
    const off = p.watch(fn);
    video!.dispatchEvent(new Event('timeupdate'));
    video!.dispatchEvent(new Event('seeking'));
    video!.dispatchEvent(new Event('pause'));
    video!.dispatchEvent(new Event('ratechange'));
    expect(fn.mock.calls.map(c => c[0])).toEqual(['time', 'time', 'state', 'state']);
    makeVideo().dispatchEvent(new Event('timeupdate'));
    expect(fn).toHaveBeenCalledTimes(4);
    off();
    video!.dispatchEvent(new Event('timeupdate'));
    expect(fn).toHaveBeenCalledTimes(4);
  });

  test('a new <video> takes the speed chosen as its metadata loads', () => {
    const p = player(), fn = vi.fn();
    p.setRate(2);
    p.watch(fn);
    video = makeVideo({duration: 600});
    expect(video.playbackRate).toBe(1);
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(video.playbackRate).toBe(2);
    expect(fn).toHaveBeenCalledWith('meta');
  });
});

test("the cue kinds the app reads: the halves', and the sport's", () => {
  expect(['halfStart', 'halfEnd', 'lineout', 'scrum', 'try', 'conversion'].every(isCueKind)).toBe(true);
  expect(['goal', 'toString', '', null, 3].some(isCueKind)).toBe(false);
});
