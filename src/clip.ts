/* The open item's clip on a pass worked one item at a time (Details,
   Confirm, Timing, Players): its card's Start / End −3 s / +3 s move the
   clip's ends. Kept for that item (`state.clipMore`, session) until
   another item's clip is moved; each pass's clip goes through `shifted`. */

import { state } from './state';
import { changed } from './store';
import { canSeek, currentVideoSeconds, playVideo, seekVideo } from './clock';

export type Span = {start: number; end: number};
export const CLIP_STEP = 3;

/** An item's clip, its ends moved as its card says. */
export function shifted(id: string, s: Span): Span {
  const m = state.clipMore?.id === id ? state.clipMore : null;
  if(!m) return s;
  const start = Math.max(0, s.start + m.start);
  return {start, end: Math.max(start + 1, s.end + m.end)};
}

/** How far one end has been moved, for the card ("−3 s"). */
export const clipShift = (id: string, which: 'start' | 'end') => state.clipMore?.id === id ? state.clipMore[which] : 0;

/** Move one end of an item's clip. A new start plays it again from
    there; a later end plays on to it (from where it paused, while still
    within it). The play follower stops it at its end (ext/play.ts). */
export function moveClip(id: string, base: Span, which: 'start' | 'end', by: number){
  if(!canSeek()) return;
  const m = state.clipMore?.id === id ? state.clipMore : {id, start: 0, end: 0};
  state.clipMore = {...m, [which]: m[which] + by};
  const c = shifted(id, base);
  const t = currentVideoSeconds();
  if(which === 'start'){ state.clip = id; seekVideo(c.start); playVideo(); }
  else if(by > 0 && t !== undefined && t >= c.start && t < c.end){ state.clip = id; playVideo(); }
  changed();
}

/** ▶ Kick: the clip runs on to KICK_AFTER past a dead-ball kick after its
    item (track.ts kickAfter), as the End button would, and plays from 3 s
    before the kick. */
const KICK_AFTER = 6;
export function playKick(id: string, base: Span, kick: number){
  if(!canSeek()) return;
  const c = shifted(id, base);
  if(kick + KICK_AFTER > c.end){
    const m = state.clipMore?.id === id ? state.clipMore : {id, start: 0, end: 0};
    state.clipMore = {...m, end: m.end + kick + KICK_AFTER - c.end};
  }
  state.clip = id;
  seekVideo(Math.max(shifted(id, base).start, kick - 3));
  playVideo();
  changed();
}
