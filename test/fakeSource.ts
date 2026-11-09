/* A fake video source for the host's tests, as the harness has one
   (dev/harnessApp.tsx): a Player over a clock that moves only when the
   test says (`advance`), so a run repeats exactly, and a VideoSource round
   it with whichever capabilities the test gives. Mounted by the same host
   as Veo's (ext/host.ts mountRecording). */

import type { Player, SourceInfo, VideoSource } from '../src/ext/source';
import type { Bus } from '../src/session/bus';

export interface FakePlayer extends Player {
  /** Plays on `s` seconds (at its rate) if playing, as a time update would. */
  advance(s: number): void;
  /** Every seek, in order. */
  seeks: number[];
}

export function fakePlayer(duration = 5400, rates = [1, 1.5, 2, 3, 5]): FakePlayer {
  const v = {t: 0, paused: true, rate: 1, muted: false};
  const watchers = new Set<(what: 'time' | 'state' | 'meta') => void>();
  const tell = (what: 'time' | 'state' | 'meta') => { for(const fn of [...watchers]) fn(what); };
  const clamp = (t: number) => Math.min(duration, Math.max(0, t));
  const seeks: number[] = [];
  return {
    time: () => v.t, duration: () => duration, paused: () => v.paused, rate: () => v.rate, muted: () => v.muted,
    status: () => 'ready', rates, seeks,
    play: () => { v.paused = false; tell('state'); },
    pause: () => { v.paused = true; tell('state'); },
    seek: s => { seeks.push(s); v.t = clamp(s); tell('time'); },
    setRate: r => { v.rate = r; tell('state'); },
    setMuted: m => { v.muted = m; tell('state'); },
    watch: fn => { watchers.add(fn); return () => { watchers.delete(fn); }; },
    advance: s => { if(v.paused) return; v.t = clamp(v.t + s * v.rate); tell('time'); },
  };
}

/** A source with a player and what the test gives it (cues, info, camera…). */
export function fakeSource(player: Player | null, extra: Partial<VideoSource> = {}): VideoSource {
  return {
    id: 'veo', name: 'Fake',
    recording: () => 'fake',
    player: () => player,
    clubId: key => 'fake-'+key,
    storageKey: key => 'livetag:'+key,
    ...extra,
  };
}

export const info = (i: SourceInfo) => async () => i;

/** A bus that goes nowhere but records what was posted. */
export function nullBus(): Bus & {posted: unknown[]} {
  const posted: unknown[] = [];
  return {posted, post: m => { posted.push(m); }, onMessage: () => {}, close: () => {}};
}

export const memoryStorage = () => ({load: async () => null, save: () => {}, clear: () => {}});
