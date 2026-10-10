/* Time layout for an event list: rows spaced by when they happen, the
   gap between two in proportion to the time between them. Where rows are
   closer than their own height allows, the list stretches there rather
   than overlap, so a gap only ever reads longer than it was where it's
   crowded. Each row says its time in data-t (seconds); a row without one
   sits straight after the row above. Done on the DOM after each render
   (margins only), so the lists' own markup and scrolling are unchanged.
   Against a video, a line marks the video's time on the same scale, and
   with Follow video on the list scrolls to keep it a third of the way down, padded
   at both ends so it can from the first row to the last. Dragging the list
   (or swiping it, on a touch screen) scrubs the video: the line stays put
   and the video follows the time under it. */

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { state } from '../state';
import { changed } from '../store';
import { canSeek, seekVideo, videoPlaying } from '../clock';
import { videoNow } from '../session/video';
import { Info } from './common';
import type { TimedList } from '../types';

/** Longest gap drawn to scale, in seconds; a longer one (half-time, a
    long stoppage) is cut short and drawn dashed. */
export const MAX_GAP = 90;

/** px per second; 0 is the plain stacked list. */
export const TIME_SCALES: [number, string][] = [[0, 'Stacked'], [1, 'Time · compact'], [3, 'Time'], [10, 'Time · wide']];

const LINE = 'time-now', ROOM = 'time-room';

/** Where the line is kept when following, as a share of the list's height
    from the top: more of what's coming shows below it than went before. */
const LINE_AT = 1 / 3;

/** Scrubbing: the most often the video is sought while dragging, and how
    long a touch-scrolled list has to be still before the swipe is over. */
const SEEK_MS = 80, TOUCH_IDLE = 150;

/** Where each timed row starts: [seconds, offsetTop], in list order. */
const points = new WeakMap<HTMLElement, [number, number][]>();

const rowsOf = (list: HTMLElement) => ([...list.children] as HTMLElement[]).filter(r => !r.classList.contains(LINE) && !r.classList.contains(ROOM));
const timeOf = (r: HTMLElement) => r.dataset.t != null && r.dataset.t !== '' ? Number(r.dataset.t) : NaN;

/** Room above the first row, a third of the list's height, so the list
    can scroll the line to its place from the first row on: the line stays put
    and the rows go up past it. Only against a video (no line otherwise).
    The room below is `room`'s. */
function pad(list: HTMLElement, on: boolean){
  const want = on ? Math.round(list.clientHeight * LINE_AT) : 0;
  if(String(want) === (list.dataset.pad ?? '0')) return false;
  list.dataset.pad = String(want);
  list.style.paddingTop = want ? want+'px' : '';
  return true;
}

function lay(list: HTMLElement, scale: number){
  const rows = rowsOf(list);
  pad(list, !!scale && canSeek());
  if(!scale){
    delete list.dataset.timed;
    for(const r of rows){ r.style.marginTop = ''; delete r.dataset.cut; }
    points.delete(list);
    return;
  }
  list.dataset.timed = '';
  // Read every height, then write every margin: no layout thrash.
  const hs = rows.map(r => r.offsetHeight);
  let y = 0, anchorY = 0, anchorT: number | null = null;
  rows.forEach((r, i) => {
    const t = timeOf(r);
    let m = 0, cut = false;
    if(!isNaN(t) && anchorT !== null){
      // A new half, or the match clock starting again, goes back in time.
      const dt = Math.max(0, t - anchorT);
      cut = dt > MAX_GAP;
      m = Math.max(0, anchorY + Math.min(dt, MAX_GAP) * scale - y);
    }
    r.style.marginTop = m ? m+'px' : '';
    if(cut) r.dataset.cut = ''; else delete r.dataset.cut;
    y += m;
    if(!isNaN(t)){ anchorY = y; anchorT = t; }
    y += hs[i];
  });
  points.set(list, rows.filter(r => !isNaN(timeOf(r))).map(r => [timeOf(r), r.offsetTop]));
}

/** Where `t` falls in the list: between two rows, in proportion to where
    it falls between their times, so it agrees with the stretch. Past the
    last row it runs on at the scale, uncut, so the list keeps moving
    while tagging (the video is always past the newest row then). */
function yAt(ps: [number, number][], t: number, scale: number): number | null {
  if(!ps.length) return null;
  let i = -1;
  while(i + 1 < ps.length && ps[i + 1][0] <= t) i++;
  if(i < 0) return Math.max(0, ps[0][1] - (ps[0][0] - t) * scale);
  const [t0, y0] = ps[i];
  if(i + 1 < ps.length){
    const [t1, y1] = ps[i + 1];
    return t1 > t0 ? y0 + (t - t0) / (t1 - t0) * (y1 - y0) : y0;
  }
  return y0 + (t - t0) * scale;
}

/** The time at `y` in the list: `yAt` the other way round. */
function tAt(ps: [number, number][], y: number, scale: number): number | null {
  if(!ps.length) return null;
  let i = -1;
  while(i + 1 < ps.length && ps[i + 1][1] <= y) i++;
  if(i < 0) return ps[0][0] - (ps[0][1] - y) / scale;
  const [t0, y0] = ps[i];
  if(i + 1 < ps.length){
    const [t1, y1] = ps[i + 1];
    return y1 > y0 ? t0 + (y - y0) / (y1 - y0) * (t1 - t0) : t0;
  }
  return t0 + (y - y0) / scale;
}

/** Enough room below the rows to scroll the line at `y` to its place,
    past the last row too, as the video runs on. An empty element placed
    that far down rather than padding: padding would make the list itself
    taller (it's border-box), and with it the room wanted, without end. */
function room(list: HTMLElement, el: HTMLElement, y: number){
  const rows = rowsOf(list), last = rows[rows.length - 1];
  const end = last ? last.offsetTop + last.offsetHeight : 0;
  const top = Math.ceil(Math.max(end, y) + list.clientHeight * (1 - LINE_AT));
  if(el.parentElement !== list) list.appendChild(el);
  if(el.style.top !== top+'px') el.style.top = top+'px';
}

/** Lays out the list's rows by time at `scale` px per second (0: stacked),
    with the video's time as a line. `follow()` says whether to keep the
    line in its place just now (Follow video on, not held by a scroll). */
export function useTimeLayout(ref: RefObject<HTMLElement | null>, scale: number, follow: () => boolean){
  const followNow = useRef(follow);
  followNow.current = follow;
  // Every render: a row opening, a chip, a filter can change the heights.
  useLayoutEffect(() => { if(ref.current) lay(ref.current, scale); });
  // A narrower list wraps rows, which changes them too.
  useEffect(() => {
    const list = ref.current;
    if(!list || !scale) return;
    const ro = new ResizeObserver(() => lay(list, scale));
    ro.observe(list);
    return () => ro.disconnect();
  }, [ref, scale]);
  // The line, each frame. With Follow video on, the list is scrolled to
  // keep it a third of the way down, so it stays put and the rows go up past it as
  // the video plays. That's only when the line has moved (playing, or a
  // seek), or when the follow comes back while playing, so a paused list
  // can be scrolled and edited in peace.
  // Dragging the list scrubs the video. While the drag lasts, the line
  // stays at its place and the video is sought to the time under it (no
  // more than every SEEK_MS, the Veo tab's video has to keep up); after
  // it, the follow waits for the video to get there, so the list doesn't
  // jump back to where the video was meanwhile.
  useEffect(() => {
    if(!scale) return;
    const scrub = {on: false, settle: 0, lastSeek: 0, touch: false, lastTouchScroll: 0};
    let drag: {id: number; y: number; top: number; moved: boolean} | null = null;
    let bound: HTMLElement | null = null;
    let setTop = NaN; // where the follow last scrolled the list to
    const lineAt = (list: HTMLElement) => list.scrollTop + list.clientHeight * LINE_AT;
    const seekTo = (list: HTMLElement, now: boolean) => {
      if(!now && Date.now() - scrub.lastSeek < SEEK_MS) return;
      scrub.lastSeek = Date.now();
      const t = tAt(points.get(list) ?? [], lineAt(list), scale);
      if(t !== null) seekVideo(t);
    };
    const endScrub = (list: HTMLElement) => {
      seekTo(list, true);
      scrub.on = false;
      scrub.settle = Date.now() + 1500;
      delete list.dataset.scrub;
    };
    const down = (e: PointerEvent) => {
      if(!bound || e.pointerType === 'touch' || e.button !== 0 || !canSeek()) return;
      if((e.target as Element).closest?.('input, select, textarea, [contenteditable]')) return;
      drag = {id: e.pointerId, y: e.clientY, top: bound.scrollTop, moved: false};
    };
    const move = (e: PointerEvent) => {
      if(!bound || !drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.y;
      if(!drag.moved){
        // A few pixels first, so a tap on a row is still a tap.
        if(Math.abs(dy) < 4) return;
        drag.moved = true;
        scrub.on = true;
        bound.setPointerCapture(e.pointerId);
        bound.dataset.scrub = '';
        getSelection()?.removeAllRanges();
      }
      e.preventDefault();
      bound.scrollTop = drag.top - dy;
      seekTo(bound, false);
    };
    const up = (e: PointerEvent) => {
      if(!bound || !drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      if(!moved) return;
      endScrub(bound);
      // The click that ends a drag isn't a tap on the row under it.
      const list = bound;
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
      list.addEventListener('click', eat, {capture: true, once: true});
      setTimeout(() => list.removeEventListener('click', eat, {capture: true}), 0);
    };
    // A touch screen scrolls the list itself; a swipe scrubs all the same,
    // its fling included.
    const touchStart = () => { scrub.touch = true; };
    const touchEnd = () => { scrub.touch = false; };
    const scrolled = () => {
      if(!bound || !canSeek() || drag) return;
      // The follow's own scroll, under a finger resting on the list, isn't a swipe.
      if(Math.abs(bound.scrollTop - setTop) < 1) return;
      const now = Date.now();
      if(!scrub.touch && now - scrub.lastTouchScroll > TOUCH_IDLE) return;
      scrub.lastTouchScroll = now;
      scrub.on = true;
      seekTo(bound, false);
    };
    const bind = (list: HTMLElement | null) => {
      if(list === bound) return;
      if(bound){
        bound.removeEventListener('pointerdown', down);
        bound.removeEventListener('pointermove', move);
        bound.removeEventListener('pointerup', up);
        bound.removeEventListener('pointercancel', up);
        bound.removeEventListener('touchstart', touchStart);
        bound.removeEventListener('touchend', touchEnd);
        bound.removeEventListener('touchcancel', touchEnd);
        bound.removeEventListener('scroll', scrolled);
        delete bound.dataset.scrub;
      }
      bound = list;
      drag = null;
      if(!list) return;
      list.addEventListener('pointerdown', down);
      list.addEventListener('pointermove', move);
      list.addEventListener('pointerup', up);
      list.addEventListener('pointercancel', up);
      list.addEventListener('touchstart', touchStart, {passive: true});
      list.addEventListener('touchend', touchEnd, {passive: true});
      list.addEventListener('touchcancel', touchEnd, {passive: true});
      list.addEventListener('scroll', scrolled, {passive: true});
    };
    const line = document.createElement('div');
    line.className = LINE;
    const spacer = document.createElement('div');
    spacer.className = ROOM;
    spacer.style.cssText = 'position:absolute; left:0; width:1px; height:1px; visibility:hidden; pointer-events:none;';
    let raf = 0, lastY = NaN, wasFollowing = false;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const list = ref.current;
      // Review swaps its list for an empty one and back.
      bind(list);
      // The padding comes and goes with the video; the rows move with it.
      if(list && pad(list, canSeek())) lay(list, scale);
      const y = list && canSeek() ? yAt(points.get(list) ?? [], videoNow(), scale) : null;
      if(!list || y === null){ line.remove(); spacer.remove(); lastY = NaN; return; }
      if(line.parentElement !== list) list.appendChild(line);
      // Scrubbing: the line stays at its place, marking the time sought.
      if(scrub.on && !drag && !scrub.touch && Date.now() - scrub.lastTouchScroll > TOUCH_IDLE) endScrub(list);
      if(scrub.on || (scrub.settle && Date.now() < scrub.settle && Math.abs(y - lineAt(list)) > 2)){
        room(list, spacer, Math.max(y, lineAt(list)));
        line.style.top = lineAt(list)+'px';
        lastY = NaN;
        return;
      }
      scrub.settle = 0;
      room(list, spacer, y);
      // Any move at all: at 1 px/s a half-pixel step would read as a jerk.
      const moved = y !== lastY;
      if(moved) line.style.top = y+'px';
      lastY = y;
      const f = followNow.current();
      if(f && (moved || (!wasFollowing && videoPlaying()))){
        list.scrollTop = Math.max(0, y - list.clientHeight * LINE_AT);
        setTop = list.scrollTop;
      }
      wasFollowing = f;
    };
    frame();
    return () => { cancelAnimationFrame(raf); line.remove(); spacer.remove(); bind(null); };
  }, [ref, scale]);
}

export function TimeLayoutSelect({list}: {list: TimedList}){
  return <span className="time-layout">
    <select value={state.listTime[list]} onChange={e => { state.listTime[list] = Number(e.target.value) || 0; changed(); }}>
      {TIME_SCALES.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
    </select>
    <Info tip={`Time spaces the rows by when they happen. Where they're too close together, the list stretches to fit. Gaps over ${MAX_GAP} s are cut short and drawn dashed. The line is the video's time; with Follow video on, it stays a third of the way down and the rows scroll past it. Drag the list to scrub the video.`}/>
  </span>;
}
