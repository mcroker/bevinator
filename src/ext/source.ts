/* A video source: where the recording plays and what it knows about the
   match. The extension's host (host.ts) runs on any source the same way,
   reading only this interface; Veo (veo.ts VEO) is the one in the
   extension so far, the harness has a fake one (dev/harness.tsx).

   What every source has: a recording key on its page and a Player. The
   rest are capabilities, each optional: a source without one has none of
   what it feeds, the same way the extension already copes with a Veo
   recording that lacks it (no camera data, no markers yet). A YouTube
   source would have a player and little else. */

import type { CameraModel } from './projection';

/** The video, whatever plays it: a <video> (Veo), an iframe player, a fake clock. */
export interface Player {
  time(): number;
  duration(): number;                      // 0 until known
  paused(): boolean;
  rate(): number;
  muted(): boolean;
  status(): 'loading' | 'ready' | 'buffering' | 'ended';
  /** The speeds it can play at, slowest first: the speed button and Scan keep to them. */
  rates: number[];
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  setRate(r: number): void;
  setMuted(m: boolean): void;
  /** Called on every change: 'time' as it plays or seeks, 'state' on play,
      pause, rate or sound, 'meta' when a (new) recording's length is known.
      Returns the unsubscribe. */
  watch(fn: (what: 'time' | 'state' | 'meta') => void): () => void;
  /** The <video> on the page, for what's drawn over its picture (placing,
      lines, pins). A player without one has nothing drawn over it. */
  element?(): HTMLVideoElement | null;
}

import type { CueKind } from '../types';
import { sport } from '../sports';
export type { CueKind };

/** A kind the app reads: a half's start or end, or one the sport names. */
export const isCueKind = (k: unknown): k is CueKind =>
  k === 'halfStart' || k === 'halfEnd' || (typeof k === 'string' && Object.hasOwn(sport().cues ?? {}, k));

/** A moment the source marked. `kind` is what it is to the app (its half
    starts and ends set the halves, the rest are the evidence for suggested
    events), null for one the app doesn't use but still shows (the
    timeline, ⇧← ⇧→). `id` is the source's own, fixed by its kind and its
    time, null with no kind (decisions on it are kept by id:
    state.veoTimes, state.dismissed, state.accepted); `seconds` its own
    time; `delay` how much later the moment itself is. */
export interface Cue { id: string | null; kind: CueKind | null; label: string; seconds: number; delay: number; }

/** What a source knows about the match, from its own records. */
export interface SourceInfo {
  teams?: [string, string];                // ours, theirs
  recordedFrom?: number;                   // ms since 1970 at the video's 0 s
  date?: string;                           // YYYY-MM-DD, a fallback for recordedFrom
  score?: {us: number | null; them: number | null};
  colours?: {us?: string; them?: string};
}

export interface VideoSource {
  id: string;                              // 'veo'; the engine that suggests from its cues
  name: string;                            // 'Veo', for messages
  /** The recording on this page, or null: the host mounts and unmounts as it changes. */
  recording(): string | null;
  /** The recording's player, once its video is there. */
  player(): Player | null;
  /** The club's match for a recording, and this browser's save of it. */
  clubId(key: string): string;
  storageKey(key: string): string;
  /** The page restyled round the panel, and fonts the panel needs loaded outside its shadow root. */
  layout?: {css: string; fonts?: string};
  // Capabilities
  cues?(): Cue[];
  info?(key: string): Promise<SourceInfo>;
  camera?(key: string): Promise<CameraModel | null>;
  /** Run once before mounting (tidying what older builds left). */
  prepare?(): void;
}


/** A Player over a <video> on the page, looked up afresh each time (the
    page may swap it, as Veo does while a recording loads). Its media events
    are caught on the way down (capture), so they keep coming from a new
    element. The speed chosen sticks across a swap. */
export function htmlVideoPlayer(find: () => HTMLVideoElement | null, rates: number[]): Player {
  let rate = 1;
  return {
    time: () => find()?.currentTime ?? 0,
    duration: () => { const d = find()?.duration; return d && Number.isFinite(d) ? d : 0; },
    paused: () => find()?.paused ?? true,
    rate: () => rate,
    muted: () => !!find()?.muted,
    status: () => {
      const v = find();
      if(!v || v.readyState < 1) return 'loading';
      if(v.ended) return 'ended';
      return v.readyState < 3 && !v.paused ? 'buffering' : 'ready';
    },
    rates,
    play: () => { find()?.play().catch(() => {}); },
    pause: () => { find()?.pause(); },
    seek: s => { const v = find(); if(v) v.currentTime = Math.max(0, s); },
    setRate: r => { rate = r; const v = find(); if(v) v.playbackRate = r; },
    setMuted: m => { const v = find(); if(v) v.muted = m; },
    watch: fn => {
      const own = (what: 'time' | 'state' | 'meta') => (e: Event) => { if(e.target === find()) fn(what); };
      const time = own('time'), st = own('state');
      const meta = (e: Event) => {
        const v = find();
        if(e.target !== v) return;
        // A new <video> starts at normal speed.
        if(v && v.playbackRate !== rate) v.playbackRate = rate;
        fn('meta');
      };
      // 'seeking' already carries the target time, so the half is right even
      // while a long jump is still buffering.
      const TIME = ['timeupdate', 'seeked', 'seeking'], STATE = ['play', 'pause', 'ratechange', 'volumechange', 'waiting', 'playing', 'ended'];
      for(const t of TIME) document.addEventListener(t, time, true);
      for(const t of STATE) document.addEventListener(t, st, true);
      document.addEventListener('loadedmetadata', meta, true);
      return () => {
        for(const t of TIME) document.removeEventListener(t, time, true);
        for(const t of STATE) document.removeEventListener(t, st, true);
        document.removeEventListener('loadedmetadata', meta, true);
      };
    },
    element: find,
  };
}
