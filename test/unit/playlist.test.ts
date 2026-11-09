/* The playlist (ext/playlist.ts): playing only part of a recording. Fed
   time updates as a <video> sends them, it jumps on at a segment's end,
   leaves a seek by hand alone, and moves playback that starts in a gap on
   once (`fresh`); `strict` moves out of any gap. */

import { describe, expect, test, vi } from 'vitest';
import { createPlaylist, type Segment } from '../../src/ext/playlist';

const SEGS: Segment[] = [{start: 10, end: 20}, {start: 40, end: 50}];

function run(strict = false, hold?: (next: number | null) => boolean){
  const seek = vi.fn(), pause = vi.fn();
  const p = createPlaylist(seek, pause, hold, strict);
  p.set(SEGS);
  return {p, seek, pause};
}

describe('the playlist', () => {
  test('plays on from a segment\'s end to the next one\'s start', () => {
    const {p, seek, pause} = run();
    p.tick(11, true); p.tick(12, true);
    expect(seek).not.toHaveBeenCalled();
    p.tick(19.5, true); p.tick(20.2, true);
    expect(seek).toHaveBeenCalledWith(40);
    expect(pause).not.toHaveBeenCalled();
  });

  test('pauses after the last segment', () => {
    const {p, seek, pause} = run();
    p.tick(48, true); p.tick(49.5, true);
    p.tick(50.5, true);
    expect(pause).toHaveBeenCalledOnce();
    expect(seek).not.toHaveBeenCalled();
  });

  test('the first tick only sets where it is', () => {
    const {p, seek, pause} = run();
    p.tick(30, true);
    expect(seek).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
  });

  test('playback starting in a gap is moved on to the next segment, once', () => {
    const {p, seek} = run();
    p.tick(25, true); p.tick(25.5, true);
    expect(seek).toHaveBeenCalledWith(40);
    seek.mockClear();
    // Where the jump went counts as the last time, so a tick there is play.
    p.tick(40.5, true);
    expect(seek).not.toHaveBeenCalled();
  });

  test('a seek by hand into a gap is left alone', () => {
    const {p, seek, pause} = run();
    p.tick(11, true); p.tick(12, true);
    p.tick(30, true);           // the seek
    p.tick(30.5, true); p.tick(31, true);
    expect(seek).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
    // A seek back counts too.
    p.tick(5, true); p.tick(5.5, true);
    expect(seek).not.toHaveBeenCalled();
  });

  test('a seek cancels the fresh move, and fresh() asks for it again', () => {
    const {p, seek} = run();
    p.tick(1, true); p.tick(30, true); p.tick(30.4, true);
    expect(seek).not.toHaveBeenCalled();
    p.fresh();
    p.tick(30.8, true);
    expect(seek).toHaveBeenCalledWith(40);
  });

  test('fresh in a segment does nothing, and stays used up', () => {
    const {p, seek} = run();
    p.tick(12, true); p.tick(12.5, true);
    p.tick(25, true);          // a seek into the gap
    p.tick(25.5, true);
    expect(seek).not.toHaveBeenCalled();
  });

  test('nothing while paused, or with no segments', () => {
    const {p, seek, pause} = run();
    p.tick(19.5, false); p.tick(20.5, false);
    expect(seek).not.toHaveBeenCalled();
    p.set(null);
    p.tick(19.5, true); p.tick(20.5, true);
    p.set([]);
    p.tick(19.5, true); p.tick(20.5, true);
    expect(seek).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
  });

  test('set() starts afresh: the next tick only sets where it is', () => {
    const {p, seek} = run();
    p.tick(19.5, true);
    p.set(SEGS);
    p.tick(20.5, true);
    expect(seek).not.toHaveBeenCalled();
  });

  test('strict: moved out of a gap even after a seek into it', () => {
    const {p, seek} = run(true);
    p.tick(11, true); p.tick(12, true);
    p.tick(30, true);          // the seek: stands for this tick
    expect(seek).not.toHaveBeenCalled();
    p.tick(30.5, true);
    expect(seek).toHaveBeenCalledWith(40);
  });

  test('strict: past the last segment pauses', () => {
    const {p, pause, seek} = run(true);
    p.tick(48, true); p.tick(49, true);
    p.tick(60, true); p.tick(60.5, true);
    expect(pause).toHaveBeenCalled();
    expect(seek).not.toHaveBeenCalled();
  });

  test('hold: asked first, with where it would go, and stops the jump', () => {
    const hold = vi.fn(() => true);
    const {p, seek, pause} = run(false, hold);
    p.tick(18.5, true); p.tick(19.5, true); p.tick(20.5, true);
    expect(hold).toHaveBeenCalledWith(40);
    expect(seek).not.toHaveBeenCalled();
    p.tick(49.5, true); p.tick(50.5, true);
    expect(hold).toHaveBeenLastCalledWith(null);
    expect(pause).not.toHaveBeenCalled();
  });

  test('hold saying no lets the jump go', () => {
    const {p, seek} = run(false, () => false);
    p.tick(18.5, true); p.tick(19.5, true); p.tick(20.5, true);
    expect(seek).toHaveBeenCalledWith(40);
  });
});
