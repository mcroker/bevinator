/* What each pass plays, as the video control's filter (ui/PlayBar.tsx):
   the whole video, game time (the halves), live time (ball in play, from
   Track) or the pass's queue (a window round each thing it still has to
   do). The choice is per pass and per session (`state.play`); the Veo tab
   (and the harness) plays it through one playlist. */

import { state, type PlayFilter, type View } from '../state';
import { changed } from '../store';
import { playFilter } from '../play-filter';
import { needsInfo, playOnFor, typeForLabel } from '../catalogue';
import { gameSpans, liveSpans } from '../track';
import { LEAD, startReviewQueue, tailFor } from '../review';
import { pendingStep, locateList, ruckDone, ruckList } from '../measure';
import { playerList } from '../players';
import { getVideo } from '../session/video';
import { needsWhy, questionKey } from './passes';
import { delayFor } from './veo';
import { createPlaylist, type Segment } from './playlist';

export { playFilter };

export const PLAY_FILTERS: [PlayFilter, string, string][] = [
  ['all', 'All', 'The whole recording'],
  ['game', 'Game', 'Each half from its start to its end: skips before kick-off, half-time and after full-time (needs a half start, Veo\'s or Track\'s)'],
  ['live', 'Live', 'Ball-in-play time only, from Track, jumping the stoppages'],
  ['queue', 'Queue', 'Only round what this pass still has to do'],
];

/* Queue windows: [lead before, run after] each moment. The lead matches
   where the pass's own select seeks to. */
const around = (ts: number[], before: number, after: number): Segment[] => ts.map(t => ({start: Math.max(0, t - before), end: t + after}));
/* Events' windows, run on by their type's `playOn` (tailFor). */
const aroundEvents = (es: {type: string, videoTime?: number}[], before: number, after: number): Segment[] =>
  es.filter(e => e.videoTime != null).map(e => ({start: Math.max(0, e.videoTime! - before), end: e.videoTime! + tailFor(e, after)}));

function queueSpans(view: View): Segment[] | null {
  switch(view){
    case 'track': return (getVideo()?.markers ?? []).map(m => {
      const t = m.seconds + delayFor(m.label);
      const type = typeForLabel(m.label);
      return {start: Math.max(0, t - 3), end: t + 5 + (type ? playOnFor(type) : 0)};
    });
    case 'tag': return [...aroundEvents(state.events, 3, 3), ...around(state.marks.filter(needsWhy).map(m => m.t), 3, 3)];
    case 'review': return aroundEvents(state.events.filter(needsInfo), LEAD, 2.5);
    case 'measure': return aroundEvents(locateList().filter(e => pendingStep(e)), 2, 6);
    case 'rucks': return aroundEvents(ruckList().filter(e => !ruckDone(e)), 1, 8);
    case 'players': return aroundEvents(playerList().filter(e => !e.players?.length), 2, 4);
    default: return null;
  }
}

const merge = (segs: Segment[], duration: number): Segment[] => {
  const out: Segment[] = [];
  for(const s of segs.map(x => ({start: x.start, end: Math.min(duration, x.end)})).sort((a, b) => a.start - b.start)){
    const last = out[out.length - 1];
    if(last && s.start <= last.end) last.end = Math.max(last.end, s.end); else if(s.end > s.start) out.push(s);
  }
  return out;
};

/** The spans a filter plays on a pass; null when it can't yet (no half
    marked for Game, nothing queued) and so plays everything. */
export function filterSpans(view: View, f: PlayFilter, duration: number): Segment[] | null {
  if(!isFinite(duration) || duration <= 0) return null;
  switch(f){
    case 'all': return [{start: 0, end: duration}];
    case 'game': return gameSpans(duration);
    case 'live': return liveSpans(duration);
    case 'queue': { const q = queueSpans(view); return q?.length ? merge(q, duration) : null; }
  }
}

/** How long the spans play: seconds under a minute and a half, else minutes. */
export function spanLength(segs: Segment[]): string {
  const s = segs.reduce((n, x) => n + x.end - x.start, 0);
  return s < 90 ? Math.round(s)+' s' : Math.round(s / 60)+' m';
}

export function setPlayFilter(view: View, f: PlayFilter){
  state.play = {...state.play, [view]: f};
  if(view === 'review' && f === 'queue') startReviewQueue();
  changed();
}

/* The queue passes answer one thing at a time: at the end of each window
   playback stops for the answer (which plays the next) rather than
   running on to the next window. */
const STOP_EACH: View[] = ['review', 'measure', 'rucks', 'players'];

/** The Veo tab's (or the harness's) playlist, run on each time update. A
    question on screen when it would skip on: stop there instead, and make
    the jump once it's answered (passes.ts afterAnswer). */
export function createPlayFollower(seek: (s: number) => void, pause: () => void){
  let stopEach = false;
  const playlist = createPlaylist(seek, pause, next => {
    if(stopEach){ pause(); return true; }
    if(!questionKey() || !state.pauseAsk) return false;
    pause();
    state.pausedForAsk = true;
    state.heldJump = next;
    changed();
    return true;
  });
  const strict = createPlaylist(seek, pause, undefined, true);
  let sig = '', choice = '';
  return (t: number, playing: boolean, duration: number) => {
    const view = state.view, f = playFilter(view);
    const spans = f === 'all' ? null : filterSpans(view, f, duration);
    // Game time is strict: playback is moved out of the gaps even when it starts there.
    const s = view+'|'+f+'|'+(spans ?? []).map(x => x.start.toFixed(1)+'-'+x.end.toFixed(1)).join(',');
    // A new pass or filter plays from its first span if it starts in a gap.
    if(view+'|'+f !== choice){ choice = view+'|'+f; playlist.fresh(); }
    if(s !== sig){
      sig = s;
      stopEach = f === 'queue' && STOP_EACH.includes(view);
      playlist.set(f === 'game' ? null : spans);
      strict.set(f === 'game' ? spans : null);
    }
    (f === 'game' ? strict : playlist).tick(t, playing);
  };
}
