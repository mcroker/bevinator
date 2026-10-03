/* Our tags as extra rows on Veo's multidimensional timeline, under Veo's
   own rows. They are our own elements laid over Veo's timeline, not Veo
   events: Veo never sees them. Veo's SVG is left untouched, because D3
   and React redraw it constantly and would wipe or fight anything added. */

import { state } from '../state';
import { EVENT_NAMES, eventLabel } from '../render';
import { escapeXml } from '../maps/tools';
import type { EventType, TagEvent } from '../types';
import { readTimeline } from './veo';

type Tone = 'pos' | 'neg' | 'neu';

/* The panel's order (Defence, Attack, Set piece & kicking, Scoring) and
   the tone of each button. */
const ROWS: [EventType, Tone][] = [
  ['tackleMade','pos'], ['tackleMissed','neg'], ['gainlineConceded','neg'], ['oppNoGainline','pos'],
  ['oppLineBreak','neg'], ['oppEntry22','neg'], ['oppPass','neu'], ['turnoverWon','pos'],
  ['turnoverLost','neg'], ['penaltyConceded','neg'],
  ['carryGainlineMade','pos'], ['carryGainlineNo','neg'], ['lineBreak','pos'], ['handlingError','neg'],
  ['entry22Carry','neu'], ['ourPass','neu'], ['oppTackleAttempt','neu'],
  ['lineoutWon','pos'], ['lineoutLost','neg'], ['scrumWon','pos'], ['scrumLost','neg'],
  ['scrumAgainstHead','pos'], ['kick','neu'],
  ['ourTry','pos'], ['ourConv','pos'], ['ourPen','pos'], ['oppTry','neg'], ['oppConv','neg'], ['oppPen','neg'],
];

const HEAD = 18; // the "Live Tag" strip above our first row

/* Older files' entry22 is a carried 22m entry. */
const rowType = (e: TagEvent): EventType => e.type === 'entry22' ? 'entry22Carry' : e.type;

export function createTimelineRows(seek: (seconds: number) => void): { destroy(): void } {
  const chartBox = document.createElement('div');
  chartBox.className = 'livetag-tl-chart';
  const sideBox = document.createElement('div');
  sideBox.className = 'livetag-tl-side';

  // Tagged against the video only; web-build tags have no place on it.
  const placed = () => state.events.filter(e => e.videoTime != null);

  let built = '';
  let pan: SVGGElement | null = null;
  const build = (pxPerSec: number, rowH: number, width: number) => {
    const evs = placed();
    const rows = ROWS.filter(([t]) => evs.some(e => rowType(e) === t));
    const h = HEAD + rows.length * rowH;
    let grid = '', ticks = '', labels = '';
    rows.forEach(([t, tone], i) => {
      const y = HEAD + i * rowH;
      const mine = evs.filter(e => rowType(e) === t);
      grid += '<line class="lt-grid" x1="0" x2="'+width+'" y1="'+(y+rowH)+'" y2="'+(y+rowH)+'"/>';
      for(const e of mine){
        const x = (e.videoTime! * pxPerSec).toFixed(1);
        ticks += '<g class="lt-ev lt-'+tone+'" data-id="'+e.id+'"><title>'+escapeXml('H'+e.half+' '+e.time+' · '+eventLabel(e))+'</title>'+
          '<line class="lt-hit" x1="'+x+'" x2="'+x+'" y1="'+(y+4)+'" y2="'+(y+rowH-4)+'"/>'+
          '<line class="lt-tick" x1="'+x+'" x2="'+x+'" y1="'+(y+10)+'" y2="'+(y+rowH-10)+'"/></g>';
      }
      labels += '<div class="lt-row" style="height:'+rowH+'px"><span class="lt-bar lt-'+tone+'"></span>'+
        '<span class="lt-name">'+escapeXml(EVENT_NAMES[t])+'</span><span class="lt-n">'+mine.length+'</span></div>';
    });
    chartBox.innerHTML = '<svg width="'+width+'" height="'+h+'">'+grid+'<g class="lt-pan">'+ticks+'</g></svg>';
    sideBox.innerHTML = '<div class="lt-cap" style="height:'+HEAD+'px">Live Tag</div>'+labels;
    pan = chartBox.querySelector('g.lt-pan');
    chartBox.hidden = sideBox.hidden = !rows.length;
  };

  chartBox.addEventListener('click', e => {
    const id = (e.target as Element).closest<SVGGElement>('.lt-ev')?.dataset.id;
    const ev = id ? state.events.find(x => String(x.id) === id) : null;
    if(ev && ev.videoTime != null) seek(Math.max(0, ev.videoTime - 3));
  });
  // Our rows scroll together when they run past the bottom of the timeline.
  const follow = (from: HTMLElement, to: HTMLElement) => from.addEventListener('scroll', () => {
    if(to.scrollTop !== from.scrollTop) to.scrollTop = from.scrollTop;
  });
  follow(chartBox, sideBox);
  follow(sideBox, chartBox);

  /* Veo pans the timeline every frame while playing, so follow it every
     frame. Only the pan and the offset change per frame; the ticks are
     redrawn when the zoom, Veo's rows or our events change. */
  let raf = 0;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const tl = readTimeline();
    if(!tl){ chartBox.hidden = sideBox.hidden = true; return; }
    // Veo rebuilds the timeline when it is closed and reopened.
    if(chartBox.parentElement !== tl.chart) tl.chart.insertBefore(chartBox, tl.chart.querySelector('svg.scrubber'));
    if(sideBox.parentElement !== tl.sidebar) tl.sidebar.appendChild(sideBox);
    // Cheap enough per frame, and catches undo, a kick's outcome and
    // events moved to the other half once Veo marks the halves.
    let hash = 0;
    for(const e of state.events) hash = (hash * 31 + e.id * 4 + e.half + (e.detail ? e.detail.length : 0) + (e.videoTime != null ? 2 : 0)) | 0;
    const width = tl.chart.clientWidth;
    const sig = [tl.pxPerSec.toFixed(4), tl.rowH, width, state.events.length, hash].join('|');
    if(sig !== built){ built = sig; build(tl.pxPerSec, tl.rowH, width); }
    const top = (tl.axisH + tl.veoRows * tl.rowH) + 'px';
    if(chartBox.style.top !== top){ chartBox.style.top = sideBox.style.top = top; }
    pan?.setAttribute('transform', 'translate('+tl.originX.toFixed(1)+',0)');
    // Only take the pointer for scrolling when there is something to scroll.
    const over = chartBox.scrollHeight > chartBox.clientHeight + 1;
    chartBox.classList.toggle('lt-over', over);
  };
  raf = requestAnimationFrame(frame);

  return {
    destroy(){
      cancelAnimationFrame(raf);
      chartBox.remove();
      sideBox.remove();
    },
  };
}
