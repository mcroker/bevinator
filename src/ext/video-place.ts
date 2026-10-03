/* Placing map items by clicking Veo's video, and drawing the pitch lines
   over it so you can see the mapping is right.

   A layer sits over the picture, outside Live Tag's shadow root (it has to
   cover Veo's player). It only takes clicks while placing or calibrating,
   which also keeps them from reaching Veo's click-to-play. */

import { addMapItem, type PitchPoint } from '../maps/interaction';
import { activeMap } from '../maps/pitch';
import { PITCH_H, PITCH_W } from '../maps/tools';
import {
  calibrationFrom, contentRect, defaultCalibration, groundToPitch, groundToVideo,
  pitchToGround, videoToGround, type Calibration, type Ground,
} from './projection';
import { findVideo, isStandardView, type CameraData } from './veo';

type Mode = 'off' | 'place' | 'calHalf' | 'cal22';

export interface VideoPlace {
  togglePlace(): void;
  toggleLines(): void;
  calibrate(): void;
  toggleAttack(): void;
  destroy(): void;
}

/* The map's markings, in portrait units (as drawn in pitch.ts). */
const ACROSS_Y = [0, 100, 150, 320, 500, 600, 700, 880, 1050, 1100, 1200];
const ALONG_X = [0, 50, 150, 550, 650, 700];
const lineColour = (y: number) => y === 600 ? '#FF4FD8' : (y === 320 || y === 880) ? '#FFD400' : '#FFFFFF';

/* Maps are drawn with our attack going up, so a spot on the video is turned
   round when we attack towards the camera's right. Projection works in the
   camera's frame: y = 0 the camera-left dead-ball line, x = 0 the near
   touchline. Attacking camera-left, facing the far end has the near
   touchline on our left, so that frame is already attack-up; attacking
   camera-right it is the same frame turned through 180°. */
const turnRound = (p: PitchPoint): PitchPoint => ({x: PITCH_W - p.x, y: PITCH_H - p.y});

export function createVideoPlace(root: ShadowRoot, data: CameraData, slug: string, halfNow: () => 1 | 2): VideoPlace {
  const calKey = 'livetag-cal:' + slug;
  // Which end we attack depends on the camera, like the calibration, so it
  // is kept beside it rather than in the match file.
  const attackKey = 'livetag-attack:' + slug;
  let cal: Calibration | null = null;
  let firstHalfLeft: boolean | null = null;
  let mode: Mode = 'off';
  let lines = false;
  let calHalfX = 0;
  let resumeMode: Mode = 'off';
  let down: {u: number; v: number} | null = null;

  const layer = document.createElement('div');
  layer.id = 'livetag-vidlayer';
  layer.style.cssText = 'position:fixed;z-index:2147482999;display:none;cursor:crosshair;touch-action:none;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
  layer.appendChild(canvas);
  document.body.appendChild(layer);

  const el = (id: string) => root.getElementById(id) as HTMLElement | null;
  const say = (text: string) => { const m = el('ltVidMsg'); if(m) m.textContent = text; };
  const calibration = () => cal || defaultCalibration(data);

  chrome.storage.local.get(calKey).then(r => {
    const c = r[calKey] as Partial<Calibration> | undefined;
    if(c && isFinite(Number(c.halfX)) && Number(c.perMetre) > 0) cal = {halfX: Number(c.halfX), perMetre: Number(c.perMetre)};
    paint();
  });
  chrome.storage.local.get(attackKey).then(r => {
    const a = r[attackKey];
    if(a === 'left' || a === 'right') firstHalfLeft = a === 'left';
    paint();
  });

  function paint(){
    el('ltPlaceBtn')?.classList.toggle('active', mode === 'place');
    el('ltLinesBtn')?.classList.toggle('active', lines);
    el('ltCalBtn')?.classList.toggle('active', mode === 'calHalf' || mode === 'cal22');
    const atk = el('ltAttackBtn');
    if(atk){
      atk.textContent = 'H1 attack ' + (firstHalfLeft === null ? '?' : firstHalfLeft ? '←' : '→');
      atk.classList.toggle('needed', firstHalfLeft === null);
    }
    const hint = el('ltVidHint');
    if(hint) hint.textContent = cal
      ? 'Calibrated. Pause the video and click where it happened, using the tool picked below.'
      : 'Not calibrated yet: across the pitch is right, but along it can be a few metres out. Calibrate once per match.';
    const taking = mode !== 'off';
    layer.style.pointerEvents = taking ? 'auto' : 'none';
    layer.style.display = (taking || lines) ? 'block' : 'none';
    layout();
  }

  /* Veo resizes and swaps its player, so the layer follows it. */
  let lastRect = '';
  function layout(){
    if(layer.style.display === 'none') return;
    const v = findVideo();
    if(!v){ layer.style.width = '0'; return; }
    const r = contentRect(v);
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

  function drawLines(){
    const g = canvas.getContext('2d');
    if(!g) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const v = findVideo();
    // While playing the picture runs ahead of the last drawn frame.
    if(!lines || !v || !v.paused || !isStandardView(v)) return;
    const t = v.currentTime, c = calibration();
    const W = canvas.width, H = canvas.height;
    const stroke = (from: PitchPoint, to: PitchPoint, colour: string) => {
      g.strokeStyle = colour;
      g.lineWidth = 2 * (window.devicePixelRatio || 1);
      g.beginPath();
      let pen = false;
      for(let i = 0; i <= 48; i++){
        const p = {x: from.x + (to.x - from.x) * i / 48, y: from.y + (to.y - from.y) * i / 48};
        const q = groundToVideo(data, t, pitchToGround(data, c, p));
        if(!q || q.u < -2 || q.u > 3 || q.v < -2 || q.v > 3){ pen = false; continue; }
        if(pen) g.lineTo(q.u * W, q.v * H); else g.moveTo(q.u * W, q.v * H);
        pen = true;
      }
      g.stroke();
    };
    g.globalAlpha = 0.85;
    ACROSS_Y.forEach(y => stroke({x: 0, y}, {x: PITCH_W, y}, lineColour(y)));
    ALONG_X.forEach(x => stroke({x, y: 0}, {x, y: PITCH_H}, '#FFFFFF'));
  }

  const uvOf = (e: PointerEvent) => {
    const r = layer.getBoundingClientRect();
    return {u: (e.clientX - r.left) / r.width, v: (e.clientY - r.top) / r.height};
  };

  function groundAt(uv: {u: number; v: number}): Ground | null {
    const v = findVideo();
    if(!v) return null;
    if(!isStandardView(v)){ say('Switch Veo to its standard (follow-cam) view to place on the video.'); return null; }
    const g = videoToGround(data, v.currentTime, uv.u, uv.v);
    if(!g) say('That spot is above the horizon. Click on the grass.');
    return g;
  }

  function onDown(e: PointerEvent){
    e.preventDefault();
    e.stopPropagation();
    findVideo()?.pause();
    down = uvOf(e);
    layer.setPointerCapture(e.pointerId);
  }

  function onUp(e: PointerEvent){
    e.preventDefault();
    e.stopPropagation();
    const start = down;
    down = null;
    if(!start) return;
    const g1 = groundAt(start);
    if(!g1) return;

    if(mode === 'calHalf'){
      calHalfX = g1.x;
      mode = 'cal22';
      say('Now click anywhere on either 22.');
      paint();
      return;
    }
    if(mode === 'cal22'){
      const c = calibrationFrom(calHalfX, g1.x);
      if(!c){ say('That is too close to halfway. Click on a 22.'); return; }
      cal = c;
      chrome.storage.local.set({[calKey]: c});
      mode = resumeMode;
      lines = true;
      say('Calibrated. Check the drawn lines sit on the painted ones.');
      paint();
      return;
    }

    if(!activeMap()){ say('Pick or add a map first.'); return; }
    if(firstHalfLeft === null){ say('Press "H1 attack" to say which way we attack in the first half.'); return; }
    const g2 = groundAt(uvOf(e)) || g1;
    const c = calibration();
    // Ends change at half time.
    const left = firstHalfLeft === (halfNow() === 1);
    const toMap = (g: Ground) => { const p = groundToPitch(data, c, g); return left ? p : turnRound(p); };
    // Off the pitch lands on the nearest point of it; addMapItem clamps.
    say('');
    addMapItem(toMap(g1), toMap(g2));
  }

  const swallow = (e: Event) => { e.stopPropagation(); };
  layer.addEventListener('pointerdown', onDown);
  layer.addEventListener('pointerup', onUp);
  layer.addEventListener('pointercancel', () => { down = null; });
  ['click', 'dblclick', 'mousedown', 'mouseup', 'contextmenu'].forEach(t => layer.addEventListener(t, swallow));

  const onKey = (e: KeyboardEvent) => {
    if(e.key === 'Escape' && mode !== 'off'){ mode = 'off'; say(''); paint(); }
  };
  document.addEventListener('keydown', onKey, true);

  /* Media events don't bubble; catch them on the way down, as content.ts does. */
  const onMedia = (e: Event) => { if(e.target === findVideo()) drawLines(); };
  const MEDIA = ['pause', 'play', 'seeked', 'loadedmetadata'];
  MEDIA.forEach(t => document.addEventListener(t, onMedia, true));
  window.addEventListener('resize', layout);
  const timer = setInterval(layout, 500);

  paint();

  return {
    togglePlace(){
      // Without the direction a click can't be put at the right end.
      if(mode !== 'place' && firstHalfLeft === null){
        say('Press "H1 attack" to say which way we attack in the first half, then place on the video.');
        return;
      }
      mode = mode === 'place' ? 'off' : 'place';
      say(mode === 'place' ? 'Click on the video to place the tool picked below. Esc to stop.' : '');
      paint();
    },
    toggleLines(){ lines = !lines; paint(); },
    calibrate(){
      if(mode === 'calHalf' || mode === 'cal22'){ mode = resumeMode; say(''); paint(); return; }
      resumeMode = mode === 'place' ? 'place' : 'off';
      mode = 'calHalf';
      findVideo()?.pause();
      say('Pause on a clear view and click anywhere on the halfway line.');
      paint();
    },
    toggleAttack(){
      firstHalfLeft = !firstHalfLeft;
      chrome.storage.local.set({[attackKey]: firstHalfLeft ? 'left' : 'right'});
      say('In the first half we attack towards the camera\'s '+(firstHalfLeft ? 'left' : 'right')+'; the second half swaps.');
      paint();
    },
    destroy(){
      clearInterval(timer);
      window.removeEventListener('resize', layout);
      document.removeEventListener('keydown', onKey, true);
      MEDIA.forEach(t => document.removeEventListener(t, onMedia, true));
      layer.remove();
    },
  };
}
