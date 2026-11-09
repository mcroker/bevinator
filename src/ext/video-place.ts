/* Placing map items by clicking Veo's video, and drawing the pitch lines
   over it so you can see the mapping is right.

   A layer sits over the picture, outside Live Tag's shadow root (it has to
   cover Veo's player). It only takes clicks while placing or calibrating,
   which also keeps them from reaching Veo's click-to-play. */

import { endsWord, firstAttack, usualWords } from '../periods';
import { addMapItem, type PitchPoint } from '../maps/interaction';
import { activeMap } from '../maps/pitch';
import { PITCH_H, PITCH_W } from '../maps/tools';
import { sport } from '../sports';
import {
  calibrationFromPoints, contentRect, defaultCalibration, groundToPitch,
  lookAlong, pitchToGround, type CalPoint, type CalPoints, type Calibration, type CameraModel, type Ground,
} from './projection';
import type { Player } from './source';
import { say as sayIn } from '../flash';
import type { CamState } from '../session/video';
import { KEY, keyFor } from '../keys';
import { state } from '../state';
import { changed, subscribe } from '../store';
import { pushCamera } from '../sync/sync';
import { cleanCamera } from '../sanitize';
import { attacksLeft } from '../track';
import type { CameraSetup, PeriodNum } from '../types';

// A phrase with its first letter in capitals, as a tip's sentence starts.
const cap = (s: string) => s[0].toUpperCase()+s.slice(1);

type Mode = 'off' | 'place' | 'cal' | 'track';

/* Setup video, the calibration wizard: one step per spot to click, then
   which way we attack. Each step with a `target` (map units in the camera's
   frame: x = 0 the near touchline, y = 0 the camera-left dead-ball line)
   seeks the video to a moment the camera looked at it (`viewsFor`). */
interface CalStep { key: CalPoint | 'attack'; name: string; short: string; tip: string; target?: PitchPoint[]; optional?: boolean }
/* The sport's landmark either side of halfway (rugby's 22s; sports/<sport>/pitch.ts).
   Its points keep the keys left22 / right22 whatever the sport, as saves hold them. */
const LM = sport().pitch.landmark;
const STEPS: CalStep[] = [
  {key: 'halfNear', name: 'Halfway, near side', short: '½ near', tip: 'Click on the halfway line on the near side of the pitch.', target: [{x: 80, y: PITCH_H / 2}]},
  {key: 'halfFar', name: 'Halfway, far side', short: '½ far', tip: 'Click on the halfway line on the far side of the pitch.', target: [{x: 620, y: PITCH_H / 2}]},
  {key: 'left22', name: 'Left '+LM.name, short: LM.name+' ←', tip: 'Click anywhere on the '+LM.name+' on the camera\'s left.', target: [{x: 350, y: LM.y[0]}]},
  {key: 'right22', name: 'Right '+LM.name, short: LM.name+' →', tip: 'Click anywhere on the '+LM.name+' on the camera\'s right. One '+LM.name+' will do; both are more accurate.', target: [{x: 350, y: LM.y[1]}], optional: true},
  {key: 'touch', name: 'Near touchline', short: 'Touch', tip: 'Click on the near touchline, where the camera has panned to one side. Optional: it places across the pitch exactly.', target: [{x: 0, y: 250}, {x: 0, y: 950}], optional: true},
  {key: 'attack', name: 'Direction of play', short: 'Attack', tip: 'Which way do we attack in the first '+usualWords(1).noun+'? '+cap(endsWord())+'.'},
];

export interface VideoPlace {
  togglePlace(): void;
  toggleLines(): void;
  /** Zone lines: the boundaries of Trace's zones, every frame (Show lines' full grid apart). */
  toggleZoneLines(): void;
  calibrate(): void;
  toggleAttack(): void;
  /** Passes 1 and 4: clicks on the video go to `fn` as map points (attack
      up), with Shift, and the video keeps playing. null hands them back. */
  setClicks(fn: ClickFn | null): void;
  /** Pass 1: a faint band over the pitch, redrawn every frame while set. */
  setOverlay(fn: OverlayFn | null): void;
  /** Located events as pins on the grass, redrawn every frame while set;
      an open one's can be dragged, and letting go calls `move`. */
  setPins(fn: PinsFn | null, move?: PinMove): void;
  /** Pass 4: Locate's prompt and choices over the video's top-right
      corner. `fn` says what to show (and which are lit) each frame. */
  setControls(fn: ControlsFn | null, press?: (key: string) => void): void;
  /** For the Setup checklist and the map bar's buttons. */
  status(): CamState;
  /** Where along the pitch the camera looked at `seconds`, 0 at its left
      dead-ball line, 1 at its right (projection.ts lookAlong). */
  lookAt(seconds: number): number | null;
  destroy(): void;
}

/* The map's markings, in portrait units (the sport's, as drawn in its pitch.ts):
   halfway pink, the calibration's landmark lines yellow, the rest white. */
const ACROSS_Y = sport().pitch.lines.across;
const ALONG_X = sport().pitch.lines.along;
/* Zone lines: each boundary between Trace's zones (rugby's 22s and halfway; football's thirds). */
const ZONE_LINES = sport().zones.slice(0, -1).map(z => z.to);
const lineColour = (y: number) => y === PITCH_H / 2 ? '#FF4FD8' : LM.y.includes(y) ? '#FFD400' : '#FFFFFF';

/* Maps are drawn with our attack going up, so a spot on the video is turned
   round when we attack towards the camera's right. Projection works in the
   camera's frame: y = 0 the camera-left dead-ball line, x = 0 the near
   touchline. Attacking camera-left, facing the far end has the near
   touchline on our left, so that frame is already attack-up; attacking
   camera-right it is the same frame turned through 180°. */
const turnRound = (p: PitchPoint): PitchPoint => ({x: PITCH_W - p.x, y: PITCH_H - p.y});

/** Gets the map point clicked, with Shift, and says what it recorded
    (null: nothing changed). */
/** Track's click: Shift is their ball, Ctrl is a position with nobody's ball (null). */
export type ClickFn = (p: PitchPoint, side: 'us' | 'opp' | null) => string | null;

/** A band across the pitch to shade, in map units with our attack up
    (y0 < y1), or null for none. */
/** A band, a word over the picture (BALL DEAD, an event's name), or both. */
/** Words over the picture, each in its own box, side by side in one row
    centred as a whole; `tone` colours a box: ours blue, theirs red. */
export type OverlayWord = {text: string; tone?: 'us' | 'opp'};
export type OverlayFn = () => {y0?: number; y1?: number; colour?: string; words?: OverlayWord[]} | null;

/** A located event: where it was (and, a kick, where it landed), in map
    units with our attack up, as stored; its half says which end that is.
    `open`: the item open on a discrete pass, ringed and draggable. */
export type VideoPin = {id: string; half: PeriodNum; pos?: PitchPoint; end?: PitchPoint; label: string; tone?: 'us' | 'opp'; open?: boolean};
export type PinsFn = () => VideoPin[];
export type PinMove = (id: string, which: 'pos' | 'end', p: PitchPoint) => void;

/** Buttons for the video's top-right corner, in rows; tone colours one as
    ours (blue) or theirs (red). */
export type ControlsFn = () => {key: string; label: string; on: boolean; title?: string; row?: number; tone?: 'us' | 'opp'; info?: boolean}[];

/** `kickOff`: the first half's start in video seconds, if Veo has it, so the
    direction step can show it. */
export function createVideoPlace(camera: CameraModel, player: Player, slug: string, halfNow: () => PeriodNum, onChange: () => void,
  kickOff: () => number | null = () => null): VideoPlace {
  // What's drawn over the picture needs the <video> itself.
  const findVideo = () => player.element?.() ?? null;
  let onClick: ClickFn | null = null;
  let overlay: OverlayFn | null = null;
  let pins: PinsFn | null = null;
  let movePin: PinMove = () => {};
  let controls: ControlsFn | null = null;
  let pressControl: (key: string) => void = () => {};
  let controlsSig = '';

  /* Our own buttons on the video. Their presses stop here, so they
     never count as a click on the pitch or reach Veo's player. */
  const ctl = document.createElement('div');
  ctl.style.cssText = 'position:absolute;top:10px;right:10px;display:none;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:auto;';
  for(const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick']) ctl.addEventListener(t, e => e.stopPropagation());
  ctl.addEventListener('click', e => {
    e.stopPropagation();
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key;
    if(key) pressControl(key);
  });
  /* A banner over the picture's top-left corner (the buttons have the
     right): while calibrating, which line to click next; while clicks place
     the ball (Track, Locate) with no calibration, a warning, since along the
     pitch it can be a few metres out. Its clicks stop here. */
  const banner = document.createElement('div');
  banner.style.cssText = 'position:absolute;top:10px;left:10px;display:none;align-items:center;gap:10px;max-width:60%;'+
    'padding:8px 14px;border-radius:8px;pointer-events:auto;font:700 16px Barlow,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.4);';
  for(const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick']) banner.addEventListener(t, e => e.stopPropagation());
  banner.addEventListener('click', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cal],[data-wiz],[data-step]');
    if(!el) return;
    if(el.dataset.cal !== undefined) startCalibrating();
    else if(el.dataset.step !== undefined) showStep(Number(el.dataset.step));
    else wizard(el.dataset.wiz!);
  });
  let bannerSig = '';
  function paintBanner(){
    if(mode === 'cal') return paintWizard();
    const text = mode === 'track' && !cal ? 'Video Calibration Required' : '';
    const warn = mode === 'track';
    const sig = text+'|'+warn;
    if(sig === bannerSig) return;
    bannerSig = sig;
    banner.style.display = text ? 'flex' : 'none';
    Object.assign(banner.style, {flexDirection: 'row', alignItems: 'center', maxWidth: '60%'});
    banner.style.background = warn ? 'rgba(232,69,44,.92)' : 'rgba(15,19,26,.85)';
    banner.style.border = '1px solid '+(warn ? '#E8452C' : '#F5A623');
    banner.style.color = warn ? '#FFFFFF' : '#F5A623';
    banner.innerHTML = '';
    if(!text) return;
    const span = document.createElement('span');
    span.textContent = (warn ? '⚠ ' : '')+text;
    banner.appendChild(span);
    if(warn){
      const b = document.createElement('button');
      b.dataset.cal = '';
      b.textContent = 'Calibrate';
      b.style.cssText = 'font:600 13px Barlow,sans-serif;padding:4px 10px;border-radius:6px;cursor:pointer;background:#FFFFFF;color:#0F131A;border:none;';
      banner.appendChild(b);
    }
  }

  /* The wizard's box: the steps (done ✓, the one on show lit, any can be
     picked), what to click, and its buttons. */
  const btnCss = (on: boolean) => 'font:600 13px Barlow,sans-serif;padding:5px 11px;border-radius:6px;cursor:pointer;'+
    (on ? 'background:#F5A623;color:#0F131A;border:1px solid #F5A623;' : 'background:rgba(15,19,26,.6);color:#E6E8EC;border:1px solid rgba(230,232,236,.35);');
  function paintWizard(){
    const s = STEPS[step], c = calibrationFromPoints(pts), ko = kickOff();
    const sig = JSON.stringify([step, Object.keys(pts).sort(), typeof c === 'string' ? c : 'ok', firstHalfLeft, viewIx, views.length, ko !== null]);
    if(sig === bannerSig) return;
    bannerSig = sig;
    Object.assign(banner.style, {display: 'flex', flexDirection: 'column', alignItems: 'stretch', maxWidth: 'min(560px, 70%)',
      background: 'rgba(15,19,26,.88)', border: '1px solid #F5A623', color: '#E6E8EC'});
    const done = (st: CalStep) => st.key === 'attack' ? firstHalfLeft !== null : !!pts[st.key];
    const el = (tag: string, css: string, text = '') => { const e = document.createElement(tag); e.style.cssText = css; e.textContent = text; return e; };
    const btn = (label: string, attrs: Record<string, string>, on = false, title = '') => {
      const b = el('button', btnCss(on), label);
      Object.assign(b.dataset, attrs);
      if(title) b.title = title;
      return b;
    };
    banner.innerHTML = '';
    const head = el('div', 'display:flex;align-items:center;gap:8px;');
    head.append(el('span', 'color:#F5A623;flex:1;', 'Setup video · '+(step + 1)+'/'+STEPS.length+' '+s.name+(s.optional ? ' (optional)' : '')),
      btn('✕', {wiz: 'close'}, false, 'Close ('+keyFor('reject')+')'));
    const chips = el('div', 'display:flex;flex-wrap:wrap;gap:4px;');
    STEPS.forEach((st, i) => chips.appendChild(btn((done(st) ? '✓ ' : '')+st.short, {step: String(i)}, i === step, st.name)));
    const tip = el('div', 'font:500 14px Barlow,sans-serif;', s.tip+(s.key !== 'attack' && pts[s.key] ? ' Drag its marker to adjust, or click again to move it.' : ''));
    const row = el('div', 'display:flex;flex-wrap:wrap;gap:6px;');
    if(step > 0) row.appendChild(btn('‹ Back', {wiz: 'back'}));
    if(s.key === 'attack'){
      row.appendChild(btn('← We attack left', {wiz: 'left'}, firstHalfLeft === true));
      row.appendChild(btn('We attack right →', {wiz: 'right'}, firstHalfLeft === false));
      if(ko !== null) row.appendChild(btn('▶ Kick-off', {wiz: 'kickoff'}, false, 'Play from the first '+usualWords(1).noun+'\'s kick-off'));
    } else {
      if(views.length > 1) row.appendChild(btn('Another view ('+(viewIx + 1)+'/'+views.length+')', {wiz: 'view'}, false, 'Another moment the camera looked there'));
      if(pts[s.key]) row.appendChild(btn('Clear', {wiz: 'clear'}, false, 'Take this point off'));
    }
    const last = step === STEPS.length - 1;
    row.appendChild(btn(last ? 'Done ✓' : (done(s) ? 'Next ›' : s.optional ? 'Skip ›' : 'Next ›'), {wiz: last ? 'close' : 'next'}, done(s)));
    const ok = typeof c !== 'string';
    const status = el('div', 'font:600 12.5px Barlow,sans-serif;color:'+(ok ? '#6FCF97' : '#F5A623')+';',
      ok ? '✓ Calibrated: the lines drawn should sit on the painted ones.' : c);
    banner.append(head, chips, tip, row, status);
  }

  function paintControls(){
    const list = controls?.() ?? [];
    const sig = JSON.stringify(list);
    if(sig === controlsSig) return;
    controlsSig = sig;
    ctl.style.display = list.length ? 'flex' : 'none';
    ctl.innerHTML = '';
    const rows = new Map<number, HTMLDivElement>();
    for(const c of list){
      const r = c.row ?? 0;
      if(!rows.has(r)){
        const div = document.createElement('div');
        div.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px;max-width:560px;';
        rows.set(r, div);
        ctl.appendChild(div);
      }
      if(c.info){
        // A prompt, not a button: what to click on the video next.
        const p = document.createElement('span');
        p.textContent = c.label;
        p.style.cssText = 'font:700 13px Barlow,sans-serif;padding:6px 10px;border-radius:7px;background:rgba(15,19,26,.78);color:#F5A623;border:1px solid #F5A623;';
        rows.get(r)!.appendChild(p);
        continue;
      }
      const b = document.createElement('button');
      b.dataset.key = c.key;
      b.textContent = c.label;
      if(c.title) b.title = c.title;
      const edge = c.tone === 'us' ? '#2F80ED' : c.tone === 'opp' ? '#E8452C' : 'rgba(230,232,236,.35)';
      b.style.cssText = 'font:600 12.5px Barlow,sans-serif;padding:6px 10px;border-radius:7px;cursor:pointer;backdrop-filter:blur(4px);'+
        (c.on ? 'background:rgba(245,166,35,.92);color:#0F131A;border:1px solid #F5A623;'
              : 'background:rgba(15,19,26,.62);color:#E6E8EC;border:1px solid '+edge+';');
      rows.get(r)!.appendChild(b);
    }
  }
  let raf = 0;
  /* The band and the buttons follow the video, so while either is set the
     layer shows (Tag takes no clicks, but has both) and redraws each frame. */
  function refresh(){
    layer.style.display = (mode !== 'off' || lines || zoneLines || overlay || controls || pins) ? 'block' : 'none';
    cancelAnimationFrame(raf);
    if(overlay || controls || pins || zoneLines){ const loop = () => { raf = requestAnimationFrame(loop); layout(); }; raf = requestAnimationFrame(loop); }
    else layout();
  }
  /* The calibration and which end we attack depend on the camera, so they
     go with the recording: on the match (state.camera), shared with
     everyone tagging it. Older builds kept them in this browser's
     extension storage, under these keys: moved onto the match below. */
  const calKey = 'livetag-cal:' + slug;
  const attackKey = 'livetag-attack:' + slug;
  let cal: Calibration | null = null;
  let firstHalfLeft: boolean | null = null;
  let mode: Mode = 'off';
  let lines = false;
  // Zone lines: the zones' boundaries alone, followed every frame like the band.
  let zoneLines = false;
  // The calibration's clicks (on the match), marked on the video while
  // setting up or with the lines on.
  let pts: CalPoints = {};
  // The wizard's step on show, the moments found to show it and which.
  let step = 0, views: number[] = [], viewIx = 0;
  // A marker being dragged.
  let dragging: CalPoint | null = null;
  let resumeMode: Mode = 'off';
  let down: {u: number; v: number} | null = null;

  const layer = document.createElement('div');
  layer.id = 'livetag-vidlayer';
  layer.style.cssText = 'position:fixed;z-index:2147482999;display:none;cursor:crosshair;touch-action:none;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
  layer.appendChild(canvas);
  // The open pin's handles, over the canvas, taking presses while the
  // rest of the layer lets them through to Veo.
  const grips = document.createElement('div');
  grips.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  layer.appendChild(grips);
  layer.appendChild(ctl);
  layer.appendChild(banner);
  document.body.appendChild(layer);

  // Calibrating can start from Maps or from Setup; say it in both.
  const say = (text: string) => { for(const k of ['vid', 'setup', 'track', 'confirm', 'review'] as const) sayIn(k, text); };
  const calibration = () => cal || defaultCalibration(camera);
  const calibrating = () => mode === 'cal';

  const fromMatch = () => {
    if(dragging) return;
    cal = state.camera.cal ? {...state.camera.cal} : null;
    pts = {...state.camera.pts};
    firstHalfLeft = state.camera.attack ? state.camera.attack === 'left' : null;
  };
  const setCamera = (patch: CameraSetup) => {
    state.camera = {...state.camera, ...patch};
    pushCamera();
    changed();
  };
  fromMatch();
  // From an older build's storage, where the match has none of its own.
  chrome.storage.local.get([calKey, attackKey]).then(r => {
    const old = cleanCamera({cal: r[calKey], attack: r[attackKey]});
    const patch: CameraSetup = {};
    if(old.cal && !state.camera.cal) patch.cal = old.cal;
    if(old.attack && !state.camera.attack) patch.attack = old.attack;
    if(patch.cal || patch.attack) setCamera(patch);
    fromMatch();
    paint();
  }).catch(() => {});
  // Someone else calibrated, or the club's match arrived.
  let cameraSig = JSON.stringify(state.camera);
  const offCamera = subscribe(() => {
    const sig = JSON.stringify(state.camera);
    if(sig === cameraSig) return;
    cameraSig = sig;
    fromMatch();
    paint();
  });

  /* The buttons (ext/ui/Cards.tsx VideoMapBar) draw from status(). */
  function paint(){
    const taking = mode !== 'off';
    layer.style.pointerEvents = taking ? 'auto' : 'none';
    layer.style.display = (taking || lines || zoneLines || overlay || controls || pins) ? 'block' : 'none';
    paintBanner();
    layout();
    onChange();
  }

  /* Veo resizes and swaps its player, so the layer follows it. */
  let lastRect = '';
  function layout(){
    if(layer.style.display === 'none') return;
    const v = findVideo();
    if(!v){ layer.style.width = '0'; return; }
    const r = contentRect(v, camera.aspect);
    const key = [r.left, r.top, r.width, r.height].map(Math.round).join(',');
    if(key !== lastRect){
      lastRect = key;
      Object.assign(layer.style, {left: r.left+'px', top: r.top+'px', width: r.width+'px', height: r.height+'px'});
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
    }
    drawLines();
  }

  /* The zone the ball is in, shaded faintly on the grass. It's drawn every
     frame, playing or not: a band that lags a frame doesn't matter the way
     a line would. */
  function drawBand(g: CanvasRenderingContext2D, v: HTMLVideoElement){
    const band = overlay?.();
    if(!band) return;
    // A word over the picture (BALL DEAD, CLOCK OFF, an event's name).
    if(band.words?.length){
      const W = canvas.width, H = canvas.height, dpr = window.devicePixelRatio || 1;
      g.font = '700 '+Math.round(30 * dpr)+'px Barlow, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const gap = 10 * dpr, h = 50 * dpr, y = H * 0.25;
      const widths = band.words.map(wd => g.measureText(wd.text).width + 36 * dpr);
      // Laid out afresh each frame, so the row re-centres as words come and go.
      let x = W / 2 - (widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1)) / 2;
      band.words.forEach((wd, i) => {
        const w = widths[i];
        g.globalAlpha = 0.6;
        g.fillStyle = wd.tone === 'us' ? '#2F80ED' : wd.tone === 'opp' ? '#E8452C' : '#0F131A';
        g.fillRect(x, y - h / 2, w, h);
        g.globalAlpha = 0.95;
        g.fillStyle = '#FFFFFF';
        g.fillText(wd.text, x + w / 2, y);
        x += w + gap;
      });
      g.globalAlpha = 1;
    }
    if(band.y0 === undefined || band.y1 === undefined || !band.colour) return;
    if(firstHalfLeft === null) return;
    const left = attacksLeft(firstHalfLeft, halfNow());
    const t = v.currentTime, c = calibration();
    const W = canvas.width, H = canvas.height;
    const edge = (a: PitchPoint, b: PitchPoint) => Array.from({length: 25}, (_, i) => ({x: a.x + (b.x - a.x) * i / 24, y: a.y + (b.y - a.y) * i / 24}));
    const {y0, y1, colour} = band;
    const ring = [...edge({x: 0, y: y0}, {x: PITCH_W, y: y0}), ...edge({x: PITCH_W, y: y0}, {x: PITCH_W, y: y1}),
      ...edge({x: PITCH_W, y: y1}, {x: 0, y: y1}), ...edge({x: 0, y: y1}, {x: 0, y: y0})];
    const pts = ring.map(p => camera.toVideo(t, pitchToGround(camera, c, left ? p : turnRound(p))))
      .filter((q): q is {u: number; v: number} => !!q && q.u > -2 && q.u < 3 && q.v > -2 && q.v < 3);
    if(pts.length < 3) return;
    g.beginPath();
    pts.forEach((q, i) => i ? g.lineTo(q.u * W, q.v * H) : g.moveTo(q.u * W, q.v * H));
    g.closePath();
    g.fillStyle = colour;
    g.globalAlpha = 0.16;
    g.fill();
    g.globalAlpha = 0.45;
    g.strokeStyle = colour;
    g.lineWidth = 1.5 * (window.devicePixelRatio || 1);
    g.stroke();
    g.globalAlpha = 1;
  }

  /* Pins: where each located event was, kept on the grass as the camera
     pans. A dot in its side's colour (blue ours, red theirs) with its
     name; a kick's landing a ring, joined to it along the ground. The
     open one is ringed amber and has a grip per place to drag. */
  let drag: {id: string; which: 'pos' | 'end'; p: PitchPoint | null} | null = null;
  const gripEls: HTMLDivElement[] = [];
  function drawPins(g: CanvasRenderingContext2D, v: HTMLVideoElement){
    const list = pins && firstHalfLeft !== null ? pins() : [];
    const dpr = window.devicePixelRatio || 1, W = canvas.width, H = canvas.height, t = v.currentTime, c = calibration();
    const toVideo = (pin: VideoPin, p: PitchPoint) => {
      const q = camera.toVideo(t, pitchToGround(camera, c, attacksLeft(firstHalfLeft!, pin.half) ? p : turnRound(p)));
      return q && q.u > -0.1 && q.u < 1.1 && q.v > -0.1 && q.v < 1.1 ? q : null;
    };
    const grip: {id: string; which: 'pos' | 'end'; u: number; v: number}[] = [];
    for(const pin of list){
      const at = (which: 'pos' | 'end') => drag && drag.id === pin.id && drag.which === which && drag.p ? drag.p : pin[which];
      const pos = at('pos'), end = at('end');
      const colour = pin.tone === 'us' ? '#2F80ED' : pin.tone === 'opp' ? '#E8452C' : '#8A93A3';
      if(pos && end){
        g.beginPath();
        let pen = false;
        for(let i = 0; i <= 24; i++){
          const q = toVideo(pin, {x: pos.x + (end.x - pos.x) * i / 24, y: pos.y + (end.y - pos.y) * i / 24});
          if(!q){ pen = false; continue; }
          if(pen) g.lineTo(q.u * W, q.v * H); else g.moveTo(q.u * W, q.v * H);
          pen = true;
        }
        g.setLineDash([6 * dpr, 4 * dpr]);
        g.strokeStyle = colour;
        g.lineWidth = 2.5 * dpr;
        g.stroke();
        g.setLineDash([]);
      }
      for(const which of ['pos', 'end'] as const){
        const p = which === 'pos' ? pos : end;
        const q = p && toVideo(pin, p);
        if(!q) continue;
        const x = q.u * W, y = q.v * H, r = (which === 'pos' ? 8 : 7) * dpr;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        if(which === 'pos'){ g.fillStyle = colour; g.fill(); }
        g.strokeStyle = which === 'pos' ? '#FFFFFF' : colour;
        g.lineWidth = (which === 'pos' ? 2 : 3) * dpr;
        g.stroke();
        if(pin.open){
          g.beginPath();
          g.arc(x, y, r + 4 * dpr, 0, Math.PI * 2);
          g.strokeStyle = '#F5A623';
          g.lineWidth = 2.5 * dpr;
          g.stroke();
          grip.push({id: pin.id, which, u: q.u, v: q.v});
        }
        if(which === 'pos' || !pos){
          g.font = '700 '+Math.round(14 * dpr)+'px Barlow, sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'bottom';
          g.lineWidth = 3 * dpr;
          g.strokeStyle = '#0F131A';
          g.strokeText(pin.label, x, y - r - 5 * dpr);
          g.fillStyle = pin.open ? '#F5A623' : '#FFFFFF';
          g.fillText(pin.label, x, y - r - 5 * dpr);
        }
      }
    }
    // One grip per open place, laid where its pin is drawn.
    while(gripEls.length < grip.length){
      const el = document.createElement('div');
      el.style.cssText = 'position:absolute;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;pointer-events:auto;cursor:grab;touch-action:none;';
      el.title = 'Drag to move where it was';
      el.addEventListener('pointerdown', onGripDown);
      el.addEventListener('pointermove', onGripMove);
      el.addEventListener('pointerup', onGripUp);
      el.addEventListener('pointercancel', () => { drag = null; });
      for(const ty of ['click', 'dblclick', 'mousedown', 'mouseup']) el.addEventListener(ty, e => e.stopPropagation());
      grips.appendChild(el);
      gripEls.push(el);
    }
    gripEls.forEach((el, i) => {
      const gp = grip[i];
      el.style.display = gp ? 'block' : 'none';
      if(!gp) return;
      el.dataset.id = gp.id;
      el.dataset.which = gp.which;
      el.style.left = (gp.u * 100)+'%';
      el.style.top = (gp.v * 100)+'%';
    });
  }

  /* Map point (attack up) under a spot on the video, for the pin's half. */
  function mapAt(uv: {u: number; v: number}, half: PeriodNum): PitchPoint | null {
    const v = findVideo();
    const g = v && firstHalfLeft !== null ? camera.toGround(v.currentTime, uv.u, uv.v) : null;
    if(!g) return null;
    const p = groundToPitch(camera, calibration(), g);
    return attacksLeft(firstHalfLeft!, half) ? p : turnRound(p);
  }
  const pinHalf = (id: string) => pins?.().find(p => p.id === id)?.half ?? halfNow();
  function onGripDown(e: PointerEvent){
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLDivElement;
    const which = el.dataset.which === 'end' ? 'end' : 'pos';
    drag = {id: el.dataset.id!, which, p: null};
    player.pause();
    el.style.cursor = 'grabbing';
    el.setPointerCapture(e.pointerId);
  }
  function onGripMove(e: PointerEvent){
    if(!drag) return;
    e.stopPropagation();
    drag.p = mapAt(uvOf(e), pinHalf(drag.id)) ?? drag.p;
    drawLines();
  }
  function onGripUp(e: PointerEvent){
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLDivElement).style.cursor = 'grab';
    const d = drag;
    drag = null;
    if(d?.p) movePin(d.id, d.which, d.p);
  }

  function drawLines(){
    const g = canvas.getContext('2d');
    if(!g) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const v = findVideo();
    if(!v || camera.usable(v)) return;
    drawBand(g, v);
    drawPins(g, v);
    paintControls();
    drawCalMarks(g, v);
    const t = v.currentTime, c = calibration();
    const W = canvas.width, H = canvas.height;
    const stroke = (from: PitchPoint, to: PitchPoint, colour: string, dash: number[] = []) => {
      g.strokeStyle = colour;
      g.lineWidth = 2 * (window.devicePixelRatio || 1);
      g.setLineDash(dash.map(d => d * (window.devicePixelRatio || 1)));
      g.beginPath();
      let pen = false;
      for(let i = 0; i <= 48; i++){
        const p = {x: from.x + (to.x - from.x) * i / 48, y: from.y + (to.y - from.y) * i / 48};
        const q = camera.toVideo(t, pitchToGround(camera, c, p));
        if(!q || q.u < -2 || q.u > 3 || q.v < -2 || q.v > 3){ pen = false; continue; }
        if(pen) g.lineTo(q.u * W, q.v * H); else g.moveTo(q.u * W, q.v * H);
        pen = true;
      }
      g.stroke();
    };
    // Zone lines: where one zone ends and the next begins, amber and dashed, playing or not.
    if(zoneLines){
      g.globalAlpha = 0.9;
      ZONE_LINES.forEach(y => stroke({x: 0, y}, {x: PITCH_W, y}, '#F5A623', [14, 10]));
      g.setLineDash([]);
    }
    // While playing the picture runs ahead of the last drawn frame.
    if(!lines || !v.paused){ g.globalAlpha = 1; return; }
    g.globalAlpha = 0.85;
    ACROSS_Y.forEach(y => stroke({x: 0, y}, {x: PITCH_W, y}, lineColour(y)));
    ALONG_X.forEach(x => stroke({x, y: 0}, {x, y: PITCH_H}, '#FFFFFF'));
    g.globalAlpha = 1;
  }

  /* Where calibration was clicked, as the targets on engineering drawings
     and test rigs: a circle in quarters, two black and two white, with a
     cross hair through it and its name beside it (the step on show ringed
     amber). They're kept on the
     ground, so they stay on the spot clicked as the camera pans. */
  function drawCalMarks(g: CanvasRenderingContext2D, v: HTMLVideoElement){
    if(mode !== 'cal' && !lines) return;
    const dpr = window.devicePixelRatio || 1, W = canvas.width, H = canvas.height;
    const r = 11 * dpr, arm = 20 * dpr;
    const shown = STEPS.flatMap((s, i) => s.key !== 'attack' && pts[s.key] ? [{p: pts[s.key]!, label: s.short, on: mode === 'cal' && i === step}] : []);
    shown.forEach(({p, label, on}) => {
      const q = camera.toVideo(v.currentTime, p);
      if(!q || q.u < -0.1 || q.u > 1.1 || q.v < -0.1 || q.v > 1.1) return;
      const x = q.u * W, y = q.v * H;
      g.globalAlpha = 1;
      g.lineWidth = 1.5 * dpr;
      g.strokeStyle = '#0F131A';
      g.beginPath();
      g.moveTo(x - arm, y); g.lineTo(x + arm, y);
      g.moveTo(x, y - arm); g.lineTo(x, y + arm);
      g.stroke();
      for(let k = 0; k < 4; k++){
        g.beginPath();
        g.moveTo(x, y);
        g.arc(x, y, r, k * Math.PI / 2, (k + 1) * Math.PI / 2);
        g.closePath();
        g.fillStyle = k % 2 ? '#FFFFFF' : '#0F131A';
        g.fill();
      }
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.strokeStyle = on ? '#F5A623' : '#FFFFFF';
      g.lineWidth = (on ? 3 : 2) * dpr;
      g.stroke();
      g.font = '700 '+Math.round(14 * dpr)+'px Barlow, sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'bottom';
      g.lineWidth = 3 * dpr;
      g.strokeStyle = '#0F131A';
      g.strokeText(label, x + r + 3 * dpr, y - r * 0.4);
      g.fillStyle = on ? '#F5A623' : '#FFFFFF';
      g.fillText(label, x + r + 3 * dpr, y - r * 0.4);
    });
  }

  const uvOf = (e: PointerEvent) => {
    const r = layer.getBoundingClientRect();
    return {u: (e.clientX - r.left) / r.width, v: (e.clientY - r.top) / r.height};
  };

  function groundAt(uv: {u: number; v: number}): Ground | null {
    const v = findVideo();
    if(!v) return null;
    const why = camera.usable(v);
    if(why){ say(why); return null; }
    const g = camera.toGround(v.currentTime, uv.u, uv.v);
    if(!g) say('That spot is above the horizon. Click on the grass.');
    return g;
  }

  /* The marker under a spot on the video, within a finger's reach. */
  function markerAt(uv: {u: number; v: number}): CalPoint | null {
    const v = findVideo(), r = layer.getBoundingClientRect();
    if(!v) return null;
    let best: CalPoint | null = null, bestD = 18;
    for(const s of STEPS){
      if(s.key === 'attack' || !pts[s.key]) continue;
      const q = camera.toVideo(v.currentTime, pts[s.key]!);
      if(!q) continue;
      const d = Math.hypot((q.u - uv.u) * r.width, (q.v - uv.v) * r.height);
      if(d < bestD){ best = s.key; bestD = d; }
    }
    return best;
  }

  function onDown(e: PointerEvent){
    e.preventDefault();
    e.stopPropagation();
    // Tracking keeps the video playing: that's what makes it quick.
    if(mode !== 'track') player.pause();
    down = uvOf(e);
    if(mode === 'cal'){
      dragging = markerAt(down);
      if(dragging){
        const i = STEPS.findIndex(s => s.key === dragging);
        if(i !== step){ step = i; views = []; viewIx = 0; paint(); }
      }
    }
    layer.setPointerCapture(e.pointerId);
  }

  /* Dragging a marker moves its point, and the lines follow as it goes;
     it's saved on letting go. Otherwise the cursor says what's draggable. */
  function onMove(e: PointerEvent){
    if(mode !== 'cal') return;
    const uv = uvOf(e);
    if(!dragging){ layer.style.cursor = markerAt(uv) ? 'grab' : 'crosshair'; return; }
    layer.style.cursor = 'grabbing';
    const v = findVideo();
    const g = v && camera.toGround(v.currentTime, uv.u, uv.v);
    if(!g) return;
    pts = {...pts, [dragging]: g};
    const c = calibrationFromPoints(pts);
    if(typeof c !== 'string') cal = c;
    drawLines();
  }

  /* The points to the match, with the calibration they make (else the one
     there was stays). */
  function savePoints(){
    const c = calibrationFromPoints(pts);
    if(typeof c !== 'string'){ cal = c; lines = true; }
    setCamera(typeof c !== 'string' ? {pts, cal: c} : {pts});
    bannerSig = '';
    paint();
  }

  function onUp(e: PointerEvent){
    e.preventDefault();
    e.stopPropagation();
    const start = down;
    down = null;
    if(!start) return;
    if(dragging){
      dragging = null;
      layer.style.cursor = 'grab';
      savePoints();
      return;
    }
    const g1 = groundAt(start);
    if(!g1) return;

    if(mode === 'cal'){
      const key = STEPS[step].key;
      if(key === 'attack') return;
      pts = {...pts, [key]: g1};
      savePoints();
      return;
    }

    if(mode !== 'track' && !activeMap()){ say('Pick or add a map first.'); return; }
    if(firstHalfLeft === null){ say('Set the '+firstAttack()+' direction first (Setup), so a click lands at the right end.'); return; }
    const c = calibration();
    // Ends change at half time.
    const left = attacksLeft(firstHalfLeft, halfNow());
    const toMap = (g: Ground) => { const p = groundToPitch(camera, c, g); return left ? p : turnRound(p); };
    if(mode === 'track'){
      if(!onClick) return;
      const side = e.ctrlKey ? null : e.shiftKey ? 'opp' : 'us';
      const msg = onClick(toMap(g1), side);
      pulse(start, side);
      say(msg ?? 'No change: already there.');
      return;
    }
    const g2 = groundAt(uvOf(e)) || g1;
    // Off the pitch lands on the nearest point of it; addMapItem clamps.
    say('');
    addMapItem(toMap(g1), toMap(g2));
  }

  /* A ring where the click landed, so a fast click reads as taken: blue
     for our ball, red for theirs, yellow for nobody's, as Track's band. */
  function pulse(uv: {u: number; v: number}, side: 'us' | 'opp' | null){
    const ring = document.createElement('div');
    ring.style.cssText = 'position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;pointer-events:none;'+
      'border:3px solid '+(side === 'opp' ? '#E8452C' : side === 'us' ? '#2F80ED' : '#F5D000')+';left:'+(uv.u * 100)+'%;top:'+(uv.v * 100)+'%;';
    layer.appendChild(ring);
    ring.animate([{transform: 'scale(.6)', opacity: 1}, {transform: 'scale(1.8)', opacity: 0}], {duration: 600, easing: 'ease-out'})
      .finished.then(() => ring.remove(), () => ring.remove());
  }

  /* Moments the camera looked at one of `targets`: near the middle of the
     picture, zoomed in and still, at least 30 s apart, best first. Every
     half second of the recording is tried; it's quick. */
  function viewsFor(targets: Ground[]): number[] {
    const end = Math.min(camera.covers, player.duration() || Infinity);
    const scored: {t: number; s: number}[] = [];
    for(let t = 1; t < end - 1; t += 0.5){
      const a = camera.view(t), b = camera.view(t + 0.5);
      const still = Math.abs(a.pan - b.pan) + Math.abs(a.tilt - b.tilt);
      for(const g of targets){
        const q = camera.toVideo(t, g);
        if(!q || q.u < .12 || q.u > .88 || q.v < .15 || q.v > .85) continue;
        scored.push({t, s: Math.abs(q.u - .5) + Math.abs(q.v - .55) * .6 + a.fov * .4 + still * 4});
      }
    }
    scored.sort((x, y) => x.s - y.s);
    const out: number[] = [];
    for(const c of scored){
      if(out.every(t => Math.abs(t - c.t) > 30)) out.push(c.t);
      if(out.length >= 8) break;
    }
    return out;
  }

  function seekTo(t: number){
    player.pause();
    player.seek(t);
  }

  /* A step on show: the video goes to a view of its spot (of the point
     already clicked, if there is one, so its marker is in shot). */
  function showStep(i: number){
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    const s = STEPS[step];
    views = [];
    viewIx = 0;
    if(s.key !== 'attack'){
      const p = pts[s.key];
      views = viewsFor(p ? [p] : (s.target ?? []).map(q => pitchToGround(camera, calibration(), q)));
      if(views.length) seekTo(views[0]);
      else say('No clear view of that in this recording: find one and click it, or skip.');
    }
    bannerSig = '';
    paint();
  }

  function wizard(action: string){
    const s = STEPS[step];
    if(action === 'next') return showStep(step + 1);
    if(action === 'back') return showStep(step - 1);
    if(action === 'view' && views.length){ viewIx = (viewIx + 1) % views.length; seekTo(views[viewIx]); paint(); return; }
    if(action === 'clear' && s.key !== 'attack'){ const {[s.key]: _gone, ...rest} = pts; pts = rest; savePoints(); return; }
    if(action === 'left' || action === 'right'){ setAttack(action === 'left'); return; }
    if(action === 'kickoff'){ const t = kickOff(); if(t !== null){ player.seek(t); player.play(); } return; }
    if(action === 'close') finish();
  }

  /* Closing the wizard takes its lines and markers off the picture; Lines
     in View ▾ brings both back to check. */
  function finish(){
    mode = resumeMode;
    lines = false;
    dragging = null;
    layer.style.cursor = 'crosshair';
    bannerSig = '';
    say(cal ? 'Video set up. Lines in View ▾ shows the pitch lines and markers again.' : '');
    paint();
  }

  function setAttack(left: boolean){
    firstHalfLeft = left;
    setCamera({attack: left ? 'left' : 'right'});
    say('In the first '+usualWords(1).noun+' we attack towards the camera\'s '+(left ? 'left' : 'right')+'; '+endsWord()+'.');
    bannerSig = '';
    paint();
  }

  /* Opens on the first step not done yet (all done: the first), with the
     lines on so each click's effect shows. */
  function startCalibrating(){
    resumeMode = mode === 'place' || mode === 'track' ? mode : 'off';
    mode = 'cal';
    lines = true;
    const first = STEPS.findIndex(s => s.key === 'attack' ? firstHalfLeft === null : !pts[s.key] && !s.optional);
    showStep(first < 0 ? 0 : first);
  }

  const swallow = (e: Event) => { e.stopPropagation(); };
  layer.addEventListener('pointerdown', onDown);
  layer.addEventListener('pointerup', onUp);
  layer.addEventListener('pointermove', onMove);
  layer.addEventListener('pointercancel', () => { down = null; if(dragging){ dragging = null; fromMatch(); paint(); } });
  ['click', 'dblclick', 'mousedown', 'mouseup'].forEach(t => layer.addEventListener(t, swallow));
  // On a Mac, Ctrl+click (Track's nobody's ball) is a right click: the menu
  // would open and eat the pointerup, so the click never landed.
  layer.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });

  /* Esc ends placing or the calibration, and only that: on the window, in
     the capture phase, so it runs before the host's pass keys (on the
     document), which would otherwise also reject the open suggestion. */
  const onKey = (e: KeyboardEvent) => {
    if(e.key !== KEY.reject || mode === 'off' || mode === 'track') return;
    const target = (e.composedPath()[0] ?? e.target) as Element | null;
    if(target?.closest?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if(calibrating()) finish();
    else { mode = 'off'; say(''); paint(); }
  };
  window.addEventListener('keydown', onKey, true);

  // Redrawn as the video moves or stops (the lines only while paused).
  const offPlayer = player.watch(() => drawLines());
  window.addEventListener('resize', layout);
  const timer = setInterval(layout, 500);

  paint();

  return {
    togglePlace(){
      // Without the direction a click can't be put at the right end.
      if(mode !== 'place' && firstHalfLeft === null){
        say('Press "'+firstAttack()+'" to say which way we attack in the first '+usualWords(1).noun+', then place on the video.');
        return;
      }
      mode = mode === 'place' ? 'off' : 'place';
      say(mode === 'place' ? 'Click on the video to place the tool picked below. '+keyFor('reject')+' to stop.' : '');
      paint();
    },
    toggleLines(){ lines = !lines; paint(); },
    toggleZoneLines(){ zoneLines = !zoneLines; refresh(); paint(); },
    setControls(fn, press){
      controls = fn;
      pressControl = press ?? (() => {});
      controlsSig = '';
      refresh();
    },
    setOverlay(fn){
      overlay = fn;
      refresh();
    },
    setPins(fn, move){
      pins = fn;
      movePin = move ?? (() => {});
      refresh();
    },
    setClicks(fn){
      onClick = fn;
      if(fn && mode !== 'off' && mode !== 'track') return; // calibrating or placing: leave it be
      if(!fn && mode !== 'track') return;
      mode = fn ? 'track' : 'off';
      say('');
      paint();
    },
    calibrate(){
      if(calibrating()) finish();
      else startCalibrating();
    },
    toggleAttack(){ setAttack(!firstHalfLeft); },
    status: () => ({calibrated: !!cal, attack: firstHalfLeft === null ? null : firstHalfLeft ? 'left' : 'right',
      place: mode === 'place', lines, zoneLines, calibrating: calibrating(), points: Object.keys(pts).length}),
    lookAt: seconds => lookAlong(camera, calibration(), seconds),
    destroy(){
      offCamera();
      cancelAnimationFrame(raf);
      clearInterval(timer);
      window.removeEventListener('resize', layout);
      window.removeEventListener('keydown', onKey, true);
      offPlayer();
      layer.remove();
    },
  };
}
