/* What the host makes of its source's cues (source.ts Cue: Veo's markers)
   and player, apart from the page itself (the source reads that), so the
   host (host.ts), the harness and the tests' simulated Veo all run the
   same code, whichever source it is. */

import { periodMax } from '../periods';
import { state } from '../state';
import { fmtClock } from '../clock';
import { patchEvent, putMark } from '../sync/sync';
import { periodOf, periodsKnown, videoLabelAt } from '../session/video';
import type { Cue, Player, SourceInfo } from './source';
import type { PeriodNum, TimeSource, TrackMark } from '../types';
import { def } from '../catalogue';
import { sport } from '../sports';

/* The source's cues as they are now: set by the host (setCues), read
   wherever the halves are wanted. */
let cuesNow: () => Cue[] = () => [];
export const setCues = (fn: () => Cue[]) => { cuesNow = fn; };
export const currentCues = () => cuesNow();

/** Where a cue counts from: the source's time plus its delay, unless
    Confirm corrected it (state.veoTimes, by the cue's id). */
export const cueOwn = (c: Cue) => Math.max(0, c.seconds + c.delay);
export function cueAt(c: Cue): number {
  const t = c.id ? state.veoTimes[c.id] : undefined;
  return t ?? cueOwn(c);
}

/* The source's half starts, less any rejected (✕): a stray one would
   otherwise set the halves; at their corrected time. */
export const cuePeriodStarts = (cs: Cue[]) =>
  cs.filter(c => c.kind === 'halfStart' && !!c.id && !state.dismissed.includes(c.id)).map(cueAt).sort((a, b) => a - b);
/** Trace's own start of a period (its button, or the period's first click). */
export const ownStart = (h: PeriodNum) => state.marks.filter(m => m.kind === 'period' && m.value === 'start' && m.half === h).map(m => m.t).sort((a, b) => a - b)[0];
/* Where the periods start: the source's starts (two or more), else Trace's
   own starts of the later periods with whichever first-period start there
   is (the source's before them, else Trace's, else the video's start).
   Without them, every cue counted as the first period's, so a
   second-half try was read with the first half's attack and given to the
   wrong side. */
export function periodStarts(cs = currentCues()): number[] {
  // No more than the sport's matches have: a stray start past them (a
  // marker still to reject) leaves the periods as they were.
  const src = cuePeriodStarts(cs).slice(0, periodMax());
  if(periodsKnown(src)) return src;
  // Trace's own starts of the periods after the first, in order, as far as they go.
  const later: number[] = [];
  for(let n = 2; n <= periodMax(); n++){ const t = ownStart(n); if(t == null) break; later.push(t); }
  if(!later.length) return src;
  return [src.find(t => t < later[0]) ?? ownStart(1) ?? 0, ...later];
}

/** For the windows (queues, the timeline, jumps): every cue, at its
    corrected time, less the delay they add back. */
export const cueWindowMarkers = (cs: Cue[]) => cs.map(c => ({label: c.label, seconds: cueAt(c) - c.delay}));

/** The half starts and ends as Track's half marks; each of the sport's
    cues by its event's type: one that restarts play (rugby's lineout,
    scrum) as the ball live by that restart, one that stops it or is a
    dead-ball kick (a try, a conversion) as the ball dead. Not yet less the
    dismissed (the caller filters, as it reapplies them). */
export function cueTrackMarks(cs: Cue[]): TrackMark[] {
  const starts = periodStarts(cs);
  const at = (c: Cue) => {
    const s = cueAt(c), own = cueOwn(c);
    const h = periodOf(s, starts);
    return {half: h, t: s, time: fmtClock(starts.length ? s - (starts[h - 1] ?? 0) : s), cue: c.kind!, ...(s !== own ? {veoT: own} : {})};
  };
  return cs.flatMap((c): TrackMark[] => {
    const id = c.id;
    if(!id || !c.kind) return [];
    if(c.kind === 'halfStart' || c.kind === 'halfEnd') return [{id, kind: 'period', value: c.kind === 'halfStart' ? 'start' : 'end', ...at(c)}];
    const d = sport().cues?.[c.kind], t = d && def(d.type);
    if(t?.restarts) return [{id, kind: 'ball', value: 'live', how: t.restarts, ...at(c)}];
    if(t?.stops || t?.deadKick) return [{id, kind: 'ball', value: 'dead', label: d!.label, ...at(c)}];
    return [];
  });
}

/** A time to seek to, kept within the video: setting it to the very end
    ends the video, and Veo's player with it, so a little short of that. */
export function withinVideo(p: Player, s: number): number {
  const d = p.duration();
  return Math.max(0, Math.min(Number.isFinite(d) && d > 0 ? d - END_GAP : Infinity, s));
}
const END_GAP = 0.25;

/** A player as the app's clock: tags read as match time in the half. */
export function playerTime(player: () => Player | null): TimeSource {
  return {
    seconds: () => player()?.time() ?? 0,
    label: () => videoLabelAt(player()?.time() ?? 0, periodStarts()),
    labelAt: t => videoLabelAt(t, periodStarts()),
    seek: s => { const p = player(); p?.seek(withinVideo(p, s)); },
    play: () => player()?.play(),
    pause: () => player()?.pause(),
    playing: () => { const p = player(); return !!p && !p.paused(); },
    half: () => {
      const p = player();
      const starts = periodStarts();
      return p && periodsKnown(starts) ? periodOf(p.time(), starts) : null;
    },
  };
}

/* Events tagged before the source marked the halves, or on the wrong
   manual button, take their half from where they sit in the video. */
export function rehalveEvents(starts: number[]): boolean {
  let moved = false;
  for(const e of state.events){
    if(e.videoTime == null) continue;
    const h = periodOf(e.videoTime, starts);
    if(e.half !== h){ e.half = h; patchEvent(e.id, {half: h}); moved = true; }
  }
  for(const m of state.marks){
    const h = periodOf(m.t, starts);
    if(m.half !== h){ m.half = h; putMark(m); moved = true; }
  }
  return moved;
}

/* The match's date and kick-off time in this browser's time zone. */
const pad2 = (n: number) => String(n).padStart(2, '0');
const dayOf = (ms: number) => { const d = new Date(ms); return d.getFullYear()+'-'+pad2(d.getMonth() + 1)+'-'+pad2(d.getDate()); };
const timeOf = (ms: number) => { const d = new Date(ms); return pad2(d.getHours())+':'+pad2(d.getMinutes()); };

/** The date and kick-off time the source's records give: the recording's
    start plus the first half's start, else the recording's start (date
    only), else the source's own date. */
export function whenFrom(info: SourceInfo, h1: number | undefined): {date: string; time: string} {
  if(info.recordedFrom == null) return {date: info.date ?? '', time: ''};
  const at = info.recordedFrom + (h1 ?? 0) * 1000;
  return {date: dayOf(at), time: h1 == null ? '' : timeOf(at)};
}
