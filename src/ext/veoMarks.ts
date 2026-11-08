/* What the Veo tab makes of Veo's markers and video, apart from the page
   itself (veo.ts reads that), so the Veo tab (content.ts), the harness and
   the tests' simulated Veo all run the same code. */

import { state } from '../state';
import { fmtClock } from '../clock';
import { patchEvent, putMark } from '../sync/sync';
import { halfOf, halvesKnown, videoLabelAt } from '../session/video';
import { delayFor, findVideo, readMarkers, type VeoMarker } from './veo';
import type { TimeSource, TrackMark } from '../types';

/* A Veo marker's id, by its kind and Veo's own time (so an accepted,
   dismissed or corrected one stays so when Veo adds markers), and where
   it counts from: Veo's time plus its delay, unless Confirm corrected it
   (state.veoTimes). */
const VEO_KINDS: [RegExp, string][] = [[/^half (start|end)$/i, 'half'], [/^(try|conversion)$/i, 'score'], [/^lineout$/i, 'lo'], [/^scrum$/i, 'sc']];
export const veoIdOf = (m: VeoMarker) => { const k = VEO_KINDS.find(([re]) => re.test(m.label))?.[1]; return k ? 'veo-'+k+'-'+Math.round(m.seconds * 10) : null; };
export const veoOwn = (m: VeoMarker) => Math.max(0, m.seconds + delayFor(m.label));
export function veoAt(m: VeoMarker): number {
  const id = veoIdOf(m);
  const t = id ? state.veoTimes[id] : undefined;
  return t ?? veoOwn(m);
}

/* Veo's "Half start" markers, less any rejected (✕): a stray one would
   otherwise set the halves; at their corrected time. */
export const veoHalfStarts = (ms = readMarkers()) =>
  ms.filter(m => /^half start$/i.test(m.label) && !state.dismissed.includes(veoIdOf(m)!)).map(veoAt).sort((a, b) => a - b);

/** For the windows (queues, the timeline, jumps): at their corrected time,
    less the delay they add back. */
export const veoWindowMarkers = (ms: VeoMarker[]) => ms.map(m => ({label: m.label, seconds: veoAt(m) - delayFor(m.label)}));

/** Veo's "Half start" / "Half end" as Track's half marks, its tries and
    conversions as dead ball, its lineouts and scrums as the restart. Not
    yet less the dismissed (the caller filters, as it reapplies them). */
export function veoTrackMarks(ms: VeoMarker[]): TrackMark[] {
  const starts = veoHalfStarts(ms);
  const at = (m: VeoMarker) => {
    const s = veoAt(m), own = veoOwn(m);
    const h = halfOf(s, starts);
    return {half: h, t: s, time: fmtClock(starts.length ? s - (starts[h - 1] ?? 0) : s), ...(s !== own ? {veoT: own} : {})};
  };
  return ms.flatMap((m): TrackMark[] => {
    const id = veoIdOf(m);
    if(!id) return [];
    if(id.startsWith('veo-half-')) return [{id, kind: 'period', value: /start/i.test(m.label) ? 'start' : 'end', ...at(m)}];
    if(id.startsWith('veo-score-')) return [{id, kind: 'ball', value: 'dead', label: /^try$/i.test(m.label) ? 'Try' : 'Conversion', ...at(m)}];
    // Veo's lineouts and scrums are the restart: the ball goes live.
    return [{id, kind: 'ball', value: 'live', how: id.startsWith('veo-lo-') ? 'throw' : 'feed', ...at(m)}];
  });
}

/** Veo's <video> as the app's clock: tags read as match time in the half. */
export const veoTime: TimeSource = {
  seconds: () => findVideo()?.currentTime ?? 0,
  label: () => videoLabelAt(findVideo()?.currentTime ?? 0, veoHalfStarts()),
  labelAt: t => videoLabelAt(t, veoHalfStarts()),
  seek: s => { const v = findVideo(); if(v) v.currentTime = Math.max(0, s); },
  play: () => { findVideo()?.play().catch(() => {}); },
  pause: () => { findVideo()?.pause(); },
  playing: () => { const v = findVideo(); return !!v && !v.paused; },
  half: () => {
    const v = findVideo();
    const starts = veoHalfStarts();
    return v && halvesKnown(starts) ? halfOf(v.currentTime, starts) : null;
  },
};

/* Events tagged before Veo marked the halves, or on the wrong manual
   button, take their half from where they sit in the video. */
export function rehalveEvents(starts: number[]): boolean {
  let moved = false;
  for(const e of state.events){
    if(e.videoTime == null) continue;
    const h = halfOf(e.videoTime, starts);
    if(e.half !== h){ e.half = h; patchEvent(e.id, {half: h}); moved = true; }
  }
  for(const m of state.marks){
    const h = halfOf(m.t, starts);
    if(m.half !== h){ m.half = h; putMark(m); moved = true; }
  }
  return moved;
}
