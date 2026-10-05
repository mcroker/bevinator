/* Playing only part of the recording: the segments a pass needs (live
   time for Tag; a window round each event for the queue passes). Called
   on every time update; when playback runs off the end of a segment it
   jumps to the next one, or stops after the last. A seek by hand into a
   gap is left alone, so anything can still be watched on purpose. */

export interface Segment { start: number; end: number }

export interface Playlist {
  set(segs: Segment[] | null): void;
  tick(t: number, playing: boolean): void;
}

/** `hold`: asked before jumping on; true when it has stopped playback
    instead (a question on screen), with where the jump would have gone. */
export function createPlaylist(seek: (s: number) => void, pause: () => void, hold?: (next: number | null) => boolean): Playlist {
  let segs: Segment[] | null = null;
  let last = -1;
  return {
    set(next){ segs = next && next.length ? next : null; last = -1; },
    tick(t, playing){
      const prev = last;
      last = t;
      if(!segs || !playing || prev < 0) return;
      // Only a natural run past a segment's end: a jump of more than a
      // couple of seconds is a seek, and is left to stand.
      if(t - prev < 0 || t - prev > 2) return;
      const i = segs.findIndex(s => prev < s.end && t >= s.end);
      if(i < 0) return;
      const next = segs[i + 1];
      if(hold?.(next?.start ?? null)) return;
      if(next){ seek(next.start); last = next.start; }
      else pause();
    },
  };
}
