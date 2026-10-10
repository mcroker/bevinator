/* Playing only part of the recording: the segments a pass needs (live
   time for Tag; game time for Track; a window round each event for the
   queue passes). Called on every time update; when playback runs off the
   end of a segment it jumps to the next one, or stops after the last. A
   seek by hand into a gap is left alone, so anything can still be watched
   on purpose; `strict` instead moves on as soon as it plays in a gap.
   Playback that starts in a gap without a seek (the page loading at 0,
   before kick-off; a change of pass or filter) is moved on to the next
   segment once. */

export interface Segment { start: number; end: number }

export interface Playlist {
  set(segs: Segment[] | null): void;
  tick(t: number, playing: boolean): void;
  /** Play from the next segment if playback starts in a gap. */
  fresh(): void;
}

/** `hold`: asked before jumping on; true when it has stopped playback
    instead (a question on screen), with where the jump would have gone. */
export function createPlaylist(seek: (s: number) => void, pause: () => void, hold?: (next: number | null) => boolean, strict = false): Playlist {
  let segs: Segment[] | null = null;
  let last = -1, fresh = true;
  return {
    set(next){ segs = next && next.length ? next : null; last = -1; },
    fresh(){ fresh = true; },
    tick(t, playing){
      const prev = last;
      last = t;
      // Only a natural run past a segment's end: a jump of more than a
      // couple of seconds is a seek, and is left to stand.
      const sought = prev >= 0 && (t - prev < 0 || t - prev > 2);
      if(sought) fresh = false;
      if(!segs || !playing || prev < 0 || sought) return;
      if(fresh){
        fresh = false;
        if(!segs.some(s => t >= s.start && t < s.end)){
          const first = segs.find(s => s.start > t);
          if(first){ seek(first.start); last = first.start; }
          return;
        }
      }
      const i = segs.findIndex(s => prev < s.end && t >= s.end);
      let next: Segment | undefined;
      if(i >= 0) next = segs[i + 1];
      else if(strict && !segs.some(s => t >= s.start && t < s.end)) next = segs.find(s => s.start > t);
      else return;
      if(hold?.(next?.start ?? null)) return;
      if(next){ seek(next.start); last = next.start; }
      else pause();
    },
  };
}
