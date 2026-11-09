/* What each pass plays, as the video control's filter (ui/PlayBar.tsx):
   the whole video, game time (the halves), live time (ball in play, from
   Track) or the pass's queue (a window round each thing it still has to
   do). The choice is per pass and per session (`state.play`); the Veo tab
   (and the harness) plays it through one playlist. */

import { state, type PlayFilter, type View } from '../state';
import { changed } from '../store';
import { playFilter } from '../play-filter';
import { gameSpans, liveSpans } from '../track';
import { PASS_DEFS, followItem, nextToDo } from './passes';
import { pushProgress } from '../sync/sync';
import { createPlaylist, type Segment } from './playlist';

export { playFilter };

export const PLAY_FILTERS: [PlayFilter, string, string][] = [
  ['all', 'All', 'The whole recording'],
  ['game', 'Game', 'Each half from its start to its end: skips before kick-off, half-time and after full-time (needs a half start, Veo\'s or Track\'s)'],
  ['live', 'Live', 'Ball-in-play time only, from Track, jumping the stoppages'],
  ['queue', 'Queue', 'Only round what this pass still has to do'],
];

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
    case 'queue': { const q = PASS_DEFS[view].play?.queue?.(); return q?.length ? merge(q, duration) : null; }
  }
}

/** How long the spans play: seconds under a minute and a half, else minutes. */
export function spanLength(segs: Segment[]): string {
  const s = segs.reduce((n, x) => n + x.end - x.start, 0);
  return s < 90 ? Math.round(s)+' s' : Math.round(s / 60)+' m';
}

export function setPlayFilter(view: View, f: PlayFilter){
  state.play = {...state.play, [view]: f};
  // Queue chosen on a discrete pass: on to its first still to do, as ›› does.
  if(PASS_DEFS[view].kind === 'discrete' && f === 'queue') nextToDo(view);
  changed();
}

export interface Progress { t: number; share: number }
export interface PassProgress { mine: Progress | null; all: Progress | null; who: string }

/** How far a pass has played the video, as the furthest second reached
    and its share of game time (the halves, else the whole video): this
    person's (this device's, or their entry on the club match from another),
    and everyone's on the match, with whose that is. */
export function passProgress(view: View, duration: number): PassProgress | null {
  if(!isFinite(duration) || duration <= 0) return null;
  const spans = gameSpans(duration) ?? [{start: 0, end: duration}];
  const total = spans.reduce((n, s) => n + s.end - s.start, 0);
  const of = (t: number | undefined): Progress | null => t === undefined ? null
    : {t, share: total > 0 ? spans.reduce((n, s) => n + Math.max(0, Math.min(t, s.end) - s.start), 0) / total : 0};
  const me = state.account.email, team = state.teamProgress;
  const own = Math.max(state.progress[view] ?? -1, (me ? team[me]?.[view] : undefined) ?? -1);
  let best = own, who = me;
  for(const [email, p] of Object.entries(team)) if((p[view] ?? -1) > best){ best = p[view]!; who = email; }
  if(best < 0) return null;
  return {mine: of(own < 0 ? undefined : own), all: of(best), who: who === me ? 'you' : who.split('@')[0]};
}

/* Only playing counts, not a seek: a step forward of under 2 s from the
   last time seen on the same pass. Stored every 5 s of progress, which is
   plenty for a bar and keeps the autosave quiet. */
function createProgress(){
  let lastT = -1, lastView = '';
  return (t: number, playing: boolean) => {
    const view = state.view, step = t - lastT, same = view === lastView;
    lastT = t; lastView = view;
    if(!playing || !same || step <= 0 || step > 2 || PASS_DEFS[view].kind === 'special') return;
    if(t < (state.progress[view] ?? 0) + 5) return;
    state.progress = {...state.progress, [view]: Math.round(t)};
    pushProgress();
    changed();
  };
}

/** The Veo tab's (or the harness's) playlist, run on each time update.
    Two kinds of pass, two behaviours, the same for every pass of a kind:
    - discrete (Confirm, Check, Details, Timing, Players): each item opened
      plays its clip and pauses at its end for the answer; Play pressed
      between items plays on, and the item the video reaches opens in the
      box (`followItem`);
    - continuous (Trace, Tag): plays on through its filter's spans.
    Nothing here is one pass's own. */
/* The most a time update moves on by playing: updates come about four
   times a second, and the host's own each second, at up to 3× (the speed
   button's most; Trace's 5× scan isn't on a discrete pass). +5 is more. */
const RUN_STEP = 3.5;

export function createPlayFollower(seek: (s: number) => void, pause: () => void){
  const playlist = createPlaylist(seek, pause);
  const strict = createPlaylist(seek, pause, undefined, true);
  let sig = '', choice = '', clipPrev = NaN;
  const progress = createProgress();
  return (t: number, playing: boolean, duration: number) => {
    progress(t, playing);
    const view = state.view, f = playFilter(view), def = PASS_DEFS[view];
    /* The open item's clip (opened by a step, a tap, ▶) plays whole,
       whatever the filter. At its end it's over, and on a discrete pass
       playback pauses there for the answer; a seek out of it ends it
       where it is. */
    const clip = def.clip?.now();
    const prev = clipPrev;
    clipPrev = clip ? t : NaN;
    if(clip){
      // A clip running past the video's end ends with the video (which
      // stops there, so it would never be seen to run out, and the box
      // would stop following the video).
      const end = duration > 0 && Number.isFinite(duration) ? Math.min(clip.end, duration - 0.5) : clip.end;
      if(!playing){
        if(t >= end && end < clip.end){ def.clip!.end(); changed(); }
        return;
      }
      const inClip = (x: number) => x >= clip.start - 1 && x < end;
      if(inClip(t)) return;
      def.clip!.end();
      /* It ran out only if it played there from inside it: a small step
         from the last time seen in it. A seek past its end (+5, the
         timeline, or one made while paused) ends it where it is. */
      const ranOut = inClip(prev) && t >= end && t - prev <= RUN_STEP;
      if(ranOut && def.kind === 'discrete') pause();
      changed();
      return;
    }
    if(def.kind === 'discrete') followItem(view, t, playing);
    const spans = f === 'all' ? null : filterSpans(view, f, duration);
    // Game time is strict: playback is moved out of the gaps even when it starts there.
    const s = view+'|'+f+'|'+(spans ?? []).map(x => x.start.toFixed(1)+'-'+x.end.toFixed(1)).join(',');
    // A new pass or filter plays from its first span if it starts in a gap.
    if(view+'|'+f !== choice){ choice = view+'|'+f; playlist.fresh(); }
    if(s !== sig){
      sig = s;
      // Only the open item's clip stops for the answer (above): Play
      // pressed between items plays on, through Queue's windows too.
      playlist.set(f === 'game' ? null : spans);
      strict.set(f === 'game' ? spans : null);
    }
    (f === 'game' ? strict : playlist).tick(t, playing);
  };
}
