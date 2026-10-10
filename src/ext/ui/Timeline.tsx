/* The match as a timeline, in a window of its own (panel.tsx with
   ?kind=timeline), wide enough for a second screen: Track's play (where
   the ball is and whose), Veo's markers, and a row per type tagged
   against the video, under a playhead that follows the Veo tab's video.
   A click seeks, a tick plays from just before its event, a double click
   opens it in Review.

   Everything is drawn in seconds × pixels per second; the pan (which
   moves every frame while following) is a transform set straight on the
   SVG, outside React, and only the zoom or the match re-renders. */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { state } from '../../state';
import { fmtClock, seekVideo } from '../../clock';
import { CATALOGUE, EVENT_TYPES, eventLabel, isSuggested, needsReview, toneOf, type Tone } from '../../catalogue';
import { contextAt, deadSpans, gameSpans, marksIn, zoneName, ZONES } from '../../track';
import { LEAD, openReview } from '../../review';
import { getVideo, halfOf, videoLabelAt, videoNow } from '../../session/video';
import { useStore, useVideo } from '../../ui/hooks';
import { Info } from '../../ui/common';
import { setView } from '../passes';
import { PlayBar } from './PlayBar';
import { PANEL_CSS } from './Panel';
import tlCss from '../timeline.css?inline';

const LABEL_W = 150;
const AXIS_H = 22, LANE_H = 12, PLAY_H = LANE_H * 4 + 4, VEO_H = 22, ROW_H = 24;
const TOP_H = AXIS_H + PLAY_H + VEO_H;
const SHORT: Record<Tone, string> = {positive: 'pos', negative: 'neg', neutral: 'neu'};
const POSS = {us: '#2F80ED', opp: '#E8452C', loose: '#F5D000'};
// Labels on the axis at least this far apart.
const STEPS = [5, 10, 15, 30, 60, 120, 300, 600, 900];
const ZOOMS: [string, number | null][] = [['Match', null], ['20 min', 1200], ['5 min', 300], ['1 min', 60]];

/** Ball-in-play spans from Track, each with what held: zone and whose. */
function playSpans(duration: number){
  const out: {start: number; end: number; lane: number | null; colour: string}[] = [];
  const all = marksIn('all');
  for(const half of [1, 2] as const){
    const ms = all.filter(m => m.half === half);
    if(!ms.some(m => m.kind === 'zone' || m.kind === 'ball' || m.kind === 'period')) continue;
    const next = all.find(m => m.half > half);
    ms.forEach((m, i) => {
      const end = ms[i + 1]?.t ?? next?.t ?? duration;
      if(end <= m.t) return;
      const c = contextAt(m.t, half);
      if(c.ball === 'dead' || c.clock === 'off') return;
      const lane = c.zone ? ZONES.findIndex(z => z.key === c.zone) : null;
      out.push({start: m.t, end, lane, colour: c.poss ? POSS[c.poss] : POSS.loose});
    });
  }
  return out;
}

function stepFor(pps: number){
  return STEPS.find(s => s * pps >= 70) ?? 1800;
}

/** Where each half kicks off: Veo's "Half start" markers, else Track's.
    null while the second half's start isn't known. */
function halfStartsOf(starts: number[]): [number, number] | null {
  const periodStart = (h: 1 | 2) => marksIn(h).find(m => m.kind === 'period' && m.value === 'start')?.t;
  const h2 = starts[1] ?? periodStart(2);
  if(h2 == null) return null;
  const h1 = starts[0] ?? periodStart(1) ?? 0;
  return [h1 < h2 ? h1 : 0, h2];
}

/* A strip of the timeline: the whole video, or (stacked) one half. It
   shows one or more stretches of the video (`lo` to `hi`), each with its
   time measured from `origin`: stacked, so both halves line up at
   kick-off; game time only, so the halves sit end to end, half-time
   left out. */
type Seg = {origin: number; lo: number; hi: number};
type Band = {segs: Seg[]; half?: 1 | 2};

const STACK_KEY = 'livetag-tl-stacked', GAME_KEY = 'livetag-tl-game';
function readFlag(key: string, dflt: boolean){
  try { const v = localStorage.getItem(key); return v == null ? dflt : v === '1'; } catch { return dflt; }
}
function writeFlag(key: string, on: boolean){
  try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* per window, not needed */ }
}

/** The strips to draw. `game`: the halves' game time, to show only that. */
function bandsFor(duration: number, hs: [number, number] | null, game: {start: number; end: number}[] | null): Band[] {
  if(hs){
    return ([[0, hs[1]], [hs[1], duration]] as const).map(([lo, hi], i) => {
      // The half's own game time (by its middle: the padding overlaps).
      const g = game?.filter(x => (x.start + x.end) / 2 >= lo && (x.start + x.end) / 2 < hi) ?? [];
      return {half: (i + 1) as 1 | 2, segs: [{origin: hs[i],
        lo: g.length ? Math.max(lo, g[0].start) : lo, hi: g.length ? Math.min(hi, g[g.length - 1].end) : hi}]};
    });
  }
  if(!game) return [{segs: [{origin: 0, lo: 0, hi: duration}]}];
  // End to end: each half starts where the last left off.
  let at = game[0].start;
  return [{segs: game.map(x => { const seg = {origin: x.start - at, lo: x.start, hi: x.end}; at += x.end - x.start; return seg; })}];
}

function Timeline(){
  const version = useStore();
  useVideo();
  const v = getVideo();
  const starts = v?.halfStarts ?? [];
  const evs = state.events.filter(e => e.videoTime != null);
  const lastSeen = Math.max(0, ...evs.map(e => e.videoTime!), ...state.marks.map(m => m.t));
  const duration = Math.max(v?.duration || 0, lastSeen + 60, 60);

  // Stacked: the halves one above the other, both from their kick-off.
  const [stackedOn, setStackedRaw] = useState(() => readFlag(STACK_KEY, false));
  const setStacked = (on: boolean) => { setStackedRaw(on); writeFlag(STACK_KEY, on); };
  // Game time only: before kick-off, half-time and after full-time left out.
  const [gameOn, setGameRaw] = useState(() => readFlag(GAME_KEY, true));
  const setGame = (on: boolean) => { setGameRaw(on); writeFlag(GAME_KEY, on); };
  const hs = halfStartsOf(starts);
  const stacked = stackedOn && !!hs;
  const game = gameSpans(duration);
  const gameOnly = gameOn && !!game;
  const bands = bandsFor(duration, stacked ? hs : null, gameOnly ? game : null);
  const segs = bands.flatMap(b => b.segs);
  // The span of time a band can pan over, measured from its origin.
  const lo = Math.min(...segs.map(g => g.lo - g.origin));
  const hi = Math.max(...segs.map(g => g.hi - g.origin));
  const range = hi - lo;

  const bodyRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useLayoutEffect(() => {
    const el = bodyRef.current!;
    const ro = new ResizeObserver(() => setWidth(Math.max(200, el.clientWidth - LABEL_W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // How many seconds fit across (the zoom). null: the whole match (or half).
  const [span, setSpanRaw] = useState<number | null>(null);
  const shown = Math.min(range, span ?? range);
  const pps = width / shown;
  const [follow, setFollowRaw] = useState(true);
  const followRef = useRef(true);
  const setFollow = (on: boolean) => { followRef.current = on; setFollowRaw(on); };

  // The left edge, in seconds from each band's origin: changed every
  // frame, so kept out of React.
  const x0 = useRef(0);
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const rangeRef = useRef({lo, hi});
  rangeRef.current = {lo, hi};
  const bandsRef = useRef(bands);
  bandsRef.current = bands;
  const pans = useRef(new Map<string, SVGGElement>());
  const heads = useRef<(HTMLDivElement | null)[]>([]);
  const timeRef = useRef<HTMLSpanElement>(null);

  const clampX = (x: number) => {
    const r = rangeRef.current;
    return Math.min(Math.max(r.lo, r.hi - shownRef.current), Math.max(r.lo, x));
  };
  const segIn = (b: Band, t: number) => b.segs.find(g => t >= g.lo && t < g.hi);
  // Where video time t is drawn, in its band's time; outside every
  // stretch shown, where the next one starts (or the last one ends).
  const localAt = (t: number) => {
    const all = bandsRef.current.flatMap(b => b.segs);
    const g = all.find(x => t >= x.lo && t < x.hi);
    if(g) return t - g.origin;
    const next = all.filter(x => x.lo > t).sort((a, b) => a.lo - b.lo)[0];
    if(next) return next.lo - next.origin;
    const last = all[all.length - 1];
    return last.hi - last.origin;
  };
  const localNow = () => localAt(videoNow());
  const place = () => {
    for(const g of pans.current.values()){
      const o = Number(g.dataset.origin) || 0;
      g.setAttribute('transform', 'translate('+(-(x0.current + o) * ppsRef.current).toFixed(1)+',0)');
    }
  };

  /* Zoom about a point on screen (px from the chart's left edge),
     keeping the time under it where it is. */
  const zoomTo = (next: number | null, aboutPx?: number) => {
    const r = rangeRef.current;
    const s = Math.min(r.hi - r.lo, Math.max(20, next ?? r.hi - r.lo));
    const px = aboutPx ?? (localNow() - x0.current) * ppsRef.current;
    const at = x0.current + px / ppsRef.current;
    shownRef.current = s;
    ppsRef.current = width / s;
    x0.current = clampX(at - px / ppsRef.current);
    setSpanRaw(s >= r.hi - r.lo ? null : s);
  };

  // Changing between one strip and two, or what's left out: bring the
  // video back into view.
  useLayoutEffect(() => {
    x0.current = clampX(localNow() - shownRef.current / 3);
    place();
  }, [stacked, gameOnly]);

  // Follow the video: playing, the playhead sits a third of the way in;
  // paused, the view only moves to bring it back into sight.
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const now = videoNow();
      const local = localAt(now);
      const vs = getVideo();
      if(followRef.current){
        const s = shownRef.current;
        if(vs && !vs.paused) x0.current = clampX(local - s / 3);
        else if(local < x0.current || local > x0.current + s) x0.current = clampX(local - s / 3);
      }
      place();
      bandsRef.current.forEach((b, i) => {
        const head = heads.current[i];
        if(!head) return;
        const g = segIn(b, now);
        const px = g ? (now - g.origin - x0.current) * ppsRef.current : -1;
        head.style.transform = 'translateX('+px.toFixed(1)+'px)';
        head.hidden = px < 0 || px > width;
      });
      const st = vs?.halfStarts ?? [];
      if(timeRef.current) timeRef.current.textContent = (st.length > 1 ? 'H'+halfOf(now, st)+' ' : '')+videoLabelAt(now, st);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [width]);
  useLayoutEffect(place);

  /* Dragging pans (and stops following); a click without a drag seeks,
     to the tick's event or to the time clicked. */
  const drag = useRef<{x: number; x0: number; moved: boolean; id?: string} | null>(null);
  // The pointer capture makes the svg the target of the click and double
  // click, so the tick is taken from the press.
  const pressed = useRef<string | undefined>(undefined);
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if(e.button !== 0) return;
    const id = (e.target as Element).closest<SVGGElement>('.tl-ev')?.dataset.id;
    pressed.current = id;
    drag.current = {x: e.clientX, x0: x0.current, moved: false, id};
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if(!d) return;
    const dx = e.clientX - d.x;
    if(!d.moved && Math.abs(dx) < 4) return;
    if(!d.moved){ d.moved = true; setFollow(false); }
    x0.current = clampX(d.x0 - dx / ppsRef.current);
    place();
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    if(!d || d.moved) return;
    const ev = d.id ? state.events.find(x => x.id === d.id) : null;
    if(ev?.videoTime != null){ seekVideo(Math.max(0, ev.videoTime - LEAD)); return; }
    const box = e.currentTarget.getBoundingClientRect();
    const b = bandsRef.current[Number(e.currentTarget.dataset.band) || 0];
    if(!b) return;
    // The stretch clicked, else the nearest.
    const local = x0.current + (e.clientX - box.left) / ppsRef.current;
    const dist = (g: Seg) => Math.max(0, g.lo - g.origin - local, local - (g.hi - g.origin));
    const g = b.segs.reduce((best, x) => dist(x) < dist(best) ? x : best);
    seekVideo(Math.max(0, Math.min(g.hi, Math.max(g.lo, g.origin + local))));
  };
  const onDouble = () => {
    const id = pressed.current;
    if(!id) return;
    openReview(id);
    setView('review');
  };

  // Ctrl / ⌘ + wheel, or a pinch, zooms; sideways (or Shift) pans.
  useEffect(() => {
    const el = bodyRef.current!;
    const onWheel = (e: WheelEvent) => {
      const box = el.getBoundingClientRect();
      const px = e.clientX - box.left - LABEL_W;
      if(px < 0) return;
      if(e.ctrlKey || e.metaKey){
        e.preventDefault();
        zoomTo(shownRef.current * Math.exp(e.deltaY * 0.01), px);
        return;
      }
      const dx = e.shiftKey ? e.deltaX || e.deltaY : e.deltaX;
      if(Math.abs(dx) < Math.abs(e.deltaY) && !e.shiftKey) return; // scrolls the rows
      e.preventDefault();
      setFollow(false);
      x0.current = clampX(x0.current + dx / ppsRef.current);
      place();
    };
    el.addEventListener('wheel', onWheel, {passive: false});
    return () => el.removeEventListener('wheel', onWheel);
  }, [width]);

  const rows = EVENT_TYPES.filter(t => evs.some(e => e.type === t));
  const rowsH = Math.max(rows.length * ROW_H, 1);
  const W = duration * pps;

  /* Drawn once per zoom or change, in seconds × pps from the video's
     start; each band shifts it by its origin and clips it to its half. */
  const drawn = useMemo(() => {
    const x = (t: number) => t * pps;
    // The axis: match time from each half's kick-off, else video time.
    const step = stepFor(pps);
    const halved = stacked || starts.length > 0;
    const origins = stacked ? hs : starts.length ? starts : [0];
    const axis: React.ReactNode[] = [];
    const grid: React.ReactNode[] = [];
    origins.forEach((o, i) => {
      const end = origins[i + 1] ?? duration;
      for(let t = o; t < end; t += step){
        const k = 'a'+i+'-'+t;
        axis.push(<g key={k}><line className="tl-tick-major" x1={x(t)} x2={x(t)} y1={AXIS_H - 6} y2={AXIS_H}/>
          <text className={t === o && halved ? 'tl-half-label' : 'tl-axis-label'} x={x(t) + 3} y={AXIS_H - 9}>{t === o && halved ? 'H'+(i + 1) : fmtClock(t - o)}</text></g>);
        grid.push(<line key={k} className="tl-grid-v" x1={x(t)} x2={x(t)} y1={0} y2="100%"/>);
      }
    });
    const halves = halved ? origins.map((s, i) => <line key={'h'+i} className="tl-half" x1={x(s)} x2={x(s)} y1={0} y2="100%"/>) : [];
    const dead = deadSpans('all').map(d => <rect key={d.id} className="tl-dead" x={x(d.start)} width={Math.max(0, x(d.end ?? duration) - x(d.start))} y={0} height="100%"/>);
    const play = playSpans(duration).map((p, i) => p.lane == null
      ? <rect key={i} x={x(p.start)} width={x(p.end) - x(p.start)} y={AXIS_H + PLAY_H / 2 - 1} height={2} fill={p.colour}/>
      : <rect key={i} x={x(p.start)} width={Math.max(1, x(p.end) - x(p.start))} y={AXIS_H + 2 + p.lane * LANE_H} height={LANE_H - 1} fill={p.colour} rx={1}/>);
    const veo = (getVideo()?.markers ?? []).map((m, i) => <g key={'v'+i} className="tl-veo">
      <title>{m.label+' · '+videoLabelAt(m.seconds, starts)}</title>
      <line x1={x(m.seconds)} x2={x(m.seconds)} y1={AXIS_H + PLAY_H + 4} y2={TOP_H - 4}/>
      {pps > 0.5 && <text x={x(m.seconds) + 3} y={TOP_H - 7}>{m.label}</text>}
    </g>);
    const ticks = rows.map((t, r) => evs.filter(e => e.type === t).map(e => {
      const tone = needsReview(e) ? 'todo' : SHORT[toneOf(e)];
      const y = r * ROW_H;
      const tx = x(e.videoTime!);
      return <g key={e.id} className={'tl-ev tl-'+tone+(isSuggested(e) ? ' tl-sugg' : '')+(e.id === state.reviewId ? ' tl-open' : '')} data-id={e.id}>
        <title>{'H'+e.half+' '+e.time+' · '+eventLabel(e)+(isSuggested(e) ? ' (suggested)' : '')}</title>
        <line className="tl-hit" x1={tx} x2={tx} y1={y + 2} y2={y + ROW_H - 2}/>
        <line className="tl-mark" x1={tx} x2={tx} y1={y + 6} y2={y + ROW_H - 6}/>
      </g>;
    }));
    const lines = rows.map((_, r) => <line key={r} className="tl-grid-h" x1={0} x2={W} y1={(r + 1) * ROW_H - 0.5} y2={(r + 1) * ROW_H - 0.5}/>);
    return {axis, grid, halves, dead, play, veo, ticks, lines};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, pps, duration, starts.join(), (v?.markers ?? []).length, stacked, hs?.join()]);

  const lanes = ZONES.map(z => zoneName(z.key));

  /* One strip: its labels, and the drawing shifted to its origin and
     clipped to its stretch of video. k: 0 the top, 1 the rows. */
  const band = (b: Band, i: number) => {
    const pan = (k: number, kids: React.ReactNode) => b.segs.map((s, j) => {
      const key = i+'-'+j+'-'+k, clip = 'tl-clip-'+key;
      return <g key={key} ref={g => { if(g) pans.current.set(key, g); else pans.current.delete(key); }} data-origin={s.origin}>
        <clipPath id={clip}><rect x={s.lo * pps} width={Math.max(0, (s.hi - s.lo) * pps)} y={0} height={100000}/></clipPath>
        <g clipPath={'url(#'+clip+')'}>{kids}</g>
      </g>;
    });
    const inBand = (e: typeof evs[number]) => !!segIn(b, e.videoTime!);
    return <div key={i} className="tl-band">
      <div className="tl-top">
        <div className="tl-labels" style={{width: LABEL_W}}>
          <div className="tl-lab" style={{height: AXIS_H}}>{b.half && <span className="tl-band-name">{'H'+b.half}</span>}</div>
          <div className="tl-lab tl-lab-play" style={{height: PLAY_H}}>{lanes.map(n => <span key={n}>{n}</span>)}</div>
          <div className="tl-lab" style={{height: VEO_H}}><span className="tl-name">Veo</span></div>
        </div>
        <svg width={width} height={TOP_H} data-band={i} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
          {pan(0, <>
            <rect className="tl-play-bg" x={0} width={W} y={AXIS_H} height={PLAY_H}/>
            {drawn.dead}{drawn.grid}{drawn.halves}{drawn.axis}{drawn.play}{drawn.veo}
          </>)}
        </svg>
      </div>
      <div className="tl-rows">
        <div className="tl-labels" style={{width: LABEL_W}}>
          {rows.map(t => <div key={t} className="tl-lab" style={{height: ROW_H}}>
            <span className={'tl-bar-tone tl-'+SHORT[CATALOGUE[t].tone]}/>
            <span className="tl-name">{CATALOGUE[t].name}</span>
            <span className="tl-n">{evs.filter(e => e.type === t && !isSuggested(e) && inBand(e)).length}</span>
          </div>)}
          {!rows.length && <div className="tl-empty">Nothing tagged against the video yet.</div>}
        </div>
        <svg width={width} height={rowsH} data-band={i} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onDoubleClick={onDouble}>
          {pan(1, <>{drawn.dead}{drawn.grid}{drawn.halves}{drawn.lines}{drawn.ticks}</>)}
        </svg>
      </div>
      <div className="tl-head" ref={h => { heads.current[i] = h; }} style={{left: LABEL_W}}/>
    </div>;
  };

  return <div className="tl">
    <div className="tl-bar">
      <span className="tl-title">Live Tag · Timeline</span>
      <span className="tl-time" ref={timeRef}/>
      <PlayBar/>
      <span className="tl-zoom">
        {ZOOMS.map(([name, s]) => <button key={name} className={(s == null ? span == null || span >= range : s === span && s < range) ? 'active' : ''} onClick={() => zoomTo(s)}>{name}</button>)}
      </span>
      <button className={'tl-follow'+(stacked ? ' active' : '')} disabled={!hs} onClick={() => setStacked(!stackedOn)}
        title={hs ? 'Show the halves one above the other, each from its kick-off' : 'Needs the second half\'s start: Veo\'s Half start marker or Track\'s'}>Stack halves</button>
      <button className={'tl-follow'+(gameOnly ? ' active' : '')} disabled={!game} onClick={() => setGame(!gameOn)}
        title={game ? 'Leave out the time before kick-off, at half-time and after full-time' : 'Needs a half\'s start: Veo\'s Half start marker or Track\'s'}>Game time only</button>
      <button className={'tl-follow'+(follow ? ' active' : '')} onClick={() => setFollow(!follow)}
        title="Keep the playhead in view as the video plays">Follow video</button>
      <Info left tip="Click to seek; a tick plays from just before its event; double-click a tick to open it in Review. Drag, Shift + wheel or a sideways swipe pans; Ctrl / ⌘ + wheel or a pinch zooms. Stack halves puts the second half under the first, lined up at kick-off, panning and zooming together. Game time only leaves out the time before kick-off, at half-time and after full-time. Play: where the ball is (Opp 22 at the top) and whose, blue ours, red theirs, yellow nobody's; shaded spans are dead ball. Grey dashed ticks still want an outcome; faint ones are suggestions."/>
    </div>
    <div className="tl-body" ref={bodyRef}>
      {bands.map(band)}
    </div>
  </div>;
}

/** The timeline in a shadow root on `host`, filling the window. */
export function mountTimeline(host: HTMLElement){
  host.style.setProperty('--livetag-w', '100vw');
  const root = host.attachShadow({mode: 'open'});
  const style = document.createElement('style');
  style.textContent = PANEL_CSS + tlCss;
  root.appendChild(style);
  const box = document.createElement('div');
  box.style.display = 'contents';
  root.appendChild(box);
  createRoot(box).render(<Timeline/>);
}
