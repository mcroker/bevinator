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
import { contextAt, deadSpans, marksIn, zoneName, ZONES } from '../../track';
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

function Timeline(){
  const version = useStore();
  useVideo();
  const v = getVideo();
  const starts = v?.halfStarts ?? [];
  const evs = state.events.filter(e => e.videoTime != null);
  const lastSeen = Math.max(0, ...evs.map(e => e.videoTime!), ...state.marks.map(m => m.t));
  const duration = Math.max(v?.duration || 0, lastSeen + 60, 60);

  const bodyRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useLayoutEffect(() => {
    const el = bodyRef.current!;
    const ro = new ResizeObserver(() => setWidth(Math.max(200, el.clientWidth - LABEL_W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // How many seconds fit across (the zoom). null: the whole match.
  const [span, setSpanRaw] = useState<number | null>(null);
  const shown = Math.min(duration, span ?? duration);
  const pps = width / shown;
  const [follow, setFollowRaw] = useState(true);
  const followRef = useRef(true);
  const setFollow = (on: boolean) => { followRef.current = on; setFollowRaw(on); };

  // The left edge, in seconds: changed every frame, so kept out of React.
  const x0 = useRef(0);
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const durRef = useRef(duration);
  durRef.current = duration;
  const pans = useRef<(SVGGElement | null)[]>([]);
  const headRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);

  const clampX = (x: number) => Math.min(Math.max(0, durRef.current - shownRef.current), Math.max(0, x));
  const place = () => {
    const tf = 'translate('+(-x0.current * ppsRef.current).toFixed(1)+',0)';
    for(const g of pans.current) g?.setAttribute('transform', tf);
  };

  /* Zoom about a point on screen (px from the chart's left edge),
     keeping the time under it where it is. */
  const zoomTo = (next: number | null, aboutPx?: number) => {
    const s = Math.min(durRef.current, Math.max(20, next ?? durRef.current));
    const px = aboutPx ?? (videoNow() - x0.current) * ppsRef.current;
    const at = x0.current + px / ppsRef.current;
    shownRef.current = s;
    ppsRef.current = width / s;
    x0.current = clampX(at - px / ppsRef.current);
    setSpanRaw(s >= durRef.current ? null : s);
  };

  // Follow the video: playing, the playhead sits a third of the way in;
  // paused, the view only moves to bring it back into sight.
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const now = videoNow();
      const vs = getVideo();
      if(followRef.current){
        const s = shownRef.current;
        if(vs && !vs.paused) x0.current = clampX(now - s / 3);
        else if(now < x0.current || now > x0.current + s) x0.current = clampX(now - s / 3);
      }
      place();
      const px = (now - x0.current) * ppsRef.current;
      const head = headRef.current;
      if(head){
        head.style.transform = 'translateX('+px.toFixed(1)+'px)';
        head.hidden = px < 0 || px > width;
      }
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
    seekVideo(Math.max(0, x0.current + (e.clientX - box.left) / ppsRef.current));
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

  /* Drawn once per zoom or change, in seconds × pps. */
  const drawn = useMemo(() => {
    const x = (t: number) => t * pps;
    // The axis: match time from each half's kick-off, else video time.
    const step = stepFor(pps);
    const origins = starts.length ? starts : [0];
    const axis: React.ReactNode[] = [];
    const grid: React.ReactNode[] = [];
    origins.forEach((o, i) => {
      const end = origins[i + 1] ?? duration;
      for(let t = o; t < end; t += step){
        const k = 'a'+i+'-'+t;
        axis.push(<g key={k}><line className="tl-tick-major" x1={x(t)} x2={x(t)} y1={AXIS_H - 6} y2={AXIS_H}/>
          <text className={t === o && starts.length ? 'tl-half-label' : 'tl-axis-label'} x={x(t) + 3} y={AXIS_H - 9}>{t === o && starts.length ? 'H'+(i + 1) : fmtClock(t - o)}</text></g>);
        grid.push(<line key={k} className="tl-grid-v" x1={x(t)} x2={x(t)} y1={0} y2="100%"/>);
      }
    });
    const halves = starts.map((s, i) => <line key={'h'+i} className="tl-half" x1={x(s)} x2={x(s)} y1={0} y2="100%"/>);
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
  }, [version, pps, duration, starts.join(), (v?.markers ?? []).length]);

  const lanes = ZONES.map(z => zoneName(z.key));
  return <div className="tl">
    <div className="tl-bar">
      <span className="tl-title">Live Tag · Timeline</span>
      <span className="tl-time" ref={timeRef}/>
      <PlayBar/>
      <span className="tl-zoom">
        {ZOOMS.map(([name, s]) => <button key={name} className={s === span ? 'active' : ''} onClick={() => zoomTo(s)}>{name}</button>)}
      </span>
      <button className={'tl-follow'+(follow ? ' active' : '')} onClick={() => setFollow(!follow)}
        title="Keep the playhead in view as the video plays">Follow video</button>
      <Info left tip="Click to seek; a tick plays from just before its event; double-click a tick to open it in Review. Drag, Shift + wheel or a sideways swipe pans; Ctrl / ⌘ + wheel or a pinch zooms. Play: where the ball is (Opp 22 at the top) and whose, blue ours, red theirs, yellow nobody's; shaded spans are dead ball. Grey dashed ticks still want an outcome; faint ones are suggestions."/>
    </div>
    <div className="tl-body" ref={bodyRef}>
      <div className="tl-top">
        <div className="tl-labels" style={{width: LABEL_W}}>
          <div style={{height: AXIS_H}}/>
          <div className="tl-lab tl-lab-play" style={{height: PLAY_H}}>{lanes.map(n => <span key={n}>{n}</span>)}</div>
          <div className="tl-lab" style={{height: VEO_H}}><span className="tl-name">Veo</span></div>
        </div>
        <svg width={width} height={TOP_H} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
          <g ref={g => { pans.current[0] = g; }}>
            <rect className="tl-play-bg" x={0} width={W} y={AXIS_H} height={PLAY_H}/>
            {drawn.dead}{drawn.grid}{drawn.halves}{drawn.axis}{drawn.play}{drawn.veo}
          </g>
        </svg>
      </div>
      <div className="tl-rows">
        <div className="tl-labels" style={{width: LABEL_W}}>
          {rows.map(t => <div key={t} className="tl-lab" style={{height: ROW_H}}>
            <span className={'tl-bar-tone tl-'+SHORT[CATALOGUE[t].tone]}/>
            <span className="tl-name">{CATALOGUE[t].name}</span>
            <span className="tl-n">{evs.filter(e => e.type === t && !isSuggested(e)).length}</span>
          </div>)}
          {!rows.length && <div className="tl-empty">Nothing tagged against the video yet.</div>}
        </div>
        <svg width={width} height={rowsH} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onDoubleClick={onDouble}>
          <g ref={g => { pans.current[1] = g; }}>
            {drawn.dead}{drawn.grid}{drawn.halves}{drawn.lines}{drawn.ticks}
          </g>
        </svg>
      </div>
      <div className="tl-head" ref={headRef} style={{left: LABEL_W}}/>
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
