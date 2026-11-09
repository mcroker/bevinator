/* The recording as this session sees it. The host (the Veo tab), which
   has the video, fills it in on every media event and a few times a second while
   playing, and sends it to the other windows; each window reads it to draw
   the time, the playback bar and anything that follows the video. Kept
   apart from `state` because it changes all the time and isn't the match. */

import { fmtClock } from '../clock';
import type { PeriodNum } from '../types';

export interface VideoState {
  t: number;              // seconds into the recording when sent
  at: number;             // Date.now() when sent: playing, it has moved on since
  paused: boolean;
  rate: number;
  muted: boolean;
  duration: number;
  status?: 'loading' | 'ready' | 'buffering' | 'ended';
  periodStarts: number[];   // from the source's half starts (Veo's "Half start" markers), else Trace's
  markers: {label: string; seconds: number}[];  // the source's own events (Veo's markers)
  cam: CamState | null;   // the source's camera has loaded: map placing on the video
  noCam?: boolean;        // no camera for this recording (cam stays null)
  source?: SourceCaps;    // what the video source offers
}

/** What the windows are told the video source offers (ext/source.ts). */
export interface SourceCaps {
  name: string;           // 'Veo'
  cues: boolean;          // it marks moments (Veo's markers)
  camera: boolean;        // it can have camera data (placing on the video)
  rates: number[];        // the speeds its player can do
  score?: {us: number | null; them: number | null};  // its own record of the score
}

/** Placing on the video (ext/video-place.ts), for its buttons and Setup's checklist. */
export interface CamState { calibrated: boolean; attack: 'left' | 'right' | null; place: boolean; lines: boolean; zoneLines?: boolean; calibrating: boolean; points?: number }

let video: VideoState | null = null;
let version = 0;
const subs = new Set<() => void>();

export function setVideo(v: VideoState | null){
  video = v;
  version++;
  for(const fn of [...subs]) fn();
}

export const getVideo = () => video;
export const videoVersion = () => version;

export function subscribeVideo(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

/** Where the recording is now, allowing for play since it was sent. */
export function videoNow(): number {
  if(!video) return 0;
  if(video.paused) return video.t;
  return Math.min(video.duration || Infinity, video.t + (Date.now() - video.at) / 1000 * video.rate);
}

/* Tag times read as match time within the half (video time less that
   half's kick-off), the way analysts talk about a game. With no half
   markers it is plain video time. */
export function periodOf(t: number, starts: number[]): PeriodNum {
  // The last period started by then (any number of them: src/periods.ts).
  let n = 1;
  starts.forEach((s, i) => { if(t >= s) n = i + 1; });
  return n;
}

/* Both "Half start" markers are needed to tell the halves apart. With
   fewer, the H1/H2 buttons stay as the fallback. */
export const periodsKnown = (starts: number[]) => starts.length > 1;

export function videoLabelAt(t: number, starts: number[]): string {
  if(!starts.length) return fmtClock(t);
  return fmtClock(t - starts[periodOf(t, starts) - 1]);
}
