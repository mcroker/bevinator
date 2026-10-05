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

type Mode = 'off' | 'place' | 'calHalf' | 'cal22' | 'track';

export interface VideoPlace {
  togglePlace(): void;
  toggleLines(): void;
  calibrate(): void;
  toggleAttack(): void;
  /** Passes 1 and 4: clicks on the video go to `fn` as map points (attack
      up), with Shift, and the video keeps playing. null hands them back. */
  setClicks(fn: ClickFn | null): void;
  /** Pass 1: a faint band over the pitch, redrawn every frame while set. */
  setOverlay(fn: OverlayFn | null): void;
  /** Pass 1: buttons over the video's top-right corner, so Track runs from
      the video. `fn` says what to show (and which are lit) each frame. */
  setControls(fn: ControlsFn | null, press?: (key: string) => void): void;
  /** A question in a box over the picture (a suggestion to accept), where
      BALL DEAD shows: Reject on the left, Accept on the right. `fn` says
      what to ask each frame (null: nothing); `answer` gets the button. */
  setAsk(fn: AskFn | null, answer?: (ok: boolean) => void, choose?: (key: string) => void): void;
  /** For the Setup checklist. */
  status(): {calibrated: boolean; attack: 'left' | 'right' | null};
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

/** Buttons for the video's top-right corner, in rows; tone colours one as
    ours (blue) or theirs (red). */
/** Choices to set before accepting (a lineout's throw, who won it): rows
    of buttons, one lit; `choose` gets the key pressed. */
export type AskFn = () => {
  title: string; detail?: string; okLabel?: string; noLabel?: string;
  choices?: {label: string; options: {key: string; label: string; on: boolean; tone?: 'us' | 'opp'}[]}[];
  /** Ticks under the choices; pressing one goes to `choose` too. */
  ticks?: {key: string; label: string; on: boolean}[];
} | null;

export type ControlsFn = () => {key: string; label: string; on: boolean; title?: string; row?: number; tone?: 'us' | 'opp'; info?: boolean}[];

export function createVideoPlace(root: ShadowRoot, data: CameraData, slug: string, halfNow: () => 1 | 2, onChange: () => void): VideoPlace {
  let onClick: ClickFn | null = null;
  let overlay: OverlayFn | null = null;
  let controls: ControlsFn | null = null;
  let pressControl: (key: string) => void = () => {};
  let controlsSig = '';
  let ask: AskFn | null = null;
  let answerAsk: (ok: boolean) => void = () => {};
  let chooseAsk: (key: string) => void = () => {};
  let askSig = '', asking = false;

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
  /* The question box: centred, a quarter of the way down, where BALL DEAD
     is drawn. Its clicks stop here too. */
  const askBox = document.createElement('div');
  askBox.style.cssText = 'position:absolute;left:50%;top:25%;transform:translate(-50%,-50%);display:none;flex-direction:column;align-items:center;gap:10px;'+
    'min-width:260px;max-width:80%;padding:14px 18px;border-radius:10px;background:rgba(15,19,26,.9);border:1px solid #F5A623;'+
    'box-shadow:0 6px 24px rgba(0,0,0,.45);pointer-events:auto;font-family:Barlow,sans-serif;color:#E6E8EC;text-align:center;';
  for(const t of ['pointerup', 'mousedown', 'mouseup', 'click', 'dblclick']) askBox.addEventListener(t, e => e.stopPropagation());
  /* Answered on the press, not the click: the box can be redrawn between
     press and release (the video moves on, a question changes), and a
     click whose button was replaced never arrives. */
  askBox.addEventListener('pointerdown', e => {
    e.stopPropagation();
    if(e.button !== 0) return;
    const t = e.target as HTMLElement;
    if(t.closest('[data-ask], [data-choose]')) e.preventDefault();
    const a = t.closest<HTMLElement>('[data-ask]')?.dataset.ask;
    if(a){ answerAsk(a === 'ok'); return; }
    const c = t.closest<HTMLElement>('[data-choose]')?.dataset.choose;
    if(c){ chooseAsk(c); askSig = ''; }
  });
  function paintAsk(){
    const q = ask?.() ?? null;
    asking = !!q;
    const sig = q ? JSON.stringify(q) : '';
    if(sig === askSig) return;
    askSig = sig;
    askBox.style.display = q ? 'flex' : 'none';
    if(!q) return;
    const esc = (t: string) => t.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]!));
    const btn = 'font:700 14px Barlow,sans-serif;padding:8px 18px;border-radius:7px;cursor:pointer;min-width:110px;';
    askBox.innerHTML =
      '<div style="font:700 18px Barlow,sans-serif;color:#F5A623;">'+esc(q.title)+'</div>'+
      (q.detail ? '<div style="font:500 14px Barlow,sans-serif;">'+esc(q.detail)+'</div>' : '')+
      (q.choices ?? []).map(row => '<div style="display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px;font:500 13px Barlow,sans-serif;">'+
        (row.label ? '<span style="min-width:64px;text-align:right;opacity:.75;">'+esc(row.label)+'</span>' : '')+
        row.options.map(o => {
          const lit = o.tone === 'us' ? '#2F80ED' : o.tone === 'opp' ? '#E8452C' : '#F5A623';
          return '<button data-choose="'+esc(o.key)+'" style="font:600 13px Barlow,sans-serif;padding:5px 12px;border-radius:6px;cursor:pointer;'+
            (o.on ? 'background:'+lit+';border:1px solid '+lit+';color:#fff;' : 'background:transparent;border:1px solid rgba(230,232,236,.35);color:#E6E8EC;')+'">'+esc(o.label)+'</button>';
        }).join('')+'</div>').join('')+
      (q.ticks ?? []).map(t => '<button data-choose="'+esc(t.key)+'" style="font:500 13px Barlow,sans-serif;background:transparent;border:none;color:#E6E8EC;cursor:pointer;padding:2px 4px;">'+
        (t.on ? '☑' : '☐')+' '+esc(t.label)+'</button>').join('')+
      '<div style="display:flex;gap:12px;">'+
        '<button data-ask="no" title="Esc" style="'+btn+'background:transparent;color:#E6E8EC;border:1px solid rgba(230,232,236,.45);">✕ '+esc(q.noLabel ?? 'Reject')+' <span style="opacity:.6;font-weight:500;">Esc</span></button>'+
        '<button data-ask="ok" title="Enter" style="'+btn+'background:#F5A623;color:#0F131A;border:1px solid #F5A623;">✓ '+esc(q.okLabel ?? 'Accept')+' <span style="opacity:.6;font-weight:500;">Enter</span></button>'+
      '</div>';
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
    layer.style.display = (mode !== 'off' || lines || overlay || controls || ask) ? 'block' : 'none';
    cancelAnimationFrame(raf);
    if(overlay || controls || ask){ const loop = () => { raf = requestAnimationFrame(loop); layout(); }; raf = requestAnimationFrame(loop); }
    else layout();
  }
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
  layer.appendChild(ctl);
  layer.appendChild(askBox);
  document.body.appendChild(layer);

  const el = (id: string) => root.getElementById(id) as HTMLElement | null;
  // Calibrating can start from Maps or from Setup; say it in both.
  const say = (text: string) => { for(const id of ['ltVidMsg', 'ltSetupMsg', 'ltTrackMsg', 'ltMeasMsg']){ const m = el(id); if(m) m.textContent = text; } };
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
    if(hint) hint.dataset.tip = cal
      ? 'Calibrated. Pause the video and click where it happened, using the tool picked below.'
      : 'Not calibrated yet: across the pitch is right, but along it can be a few metres out. Calibrate once per match.';
    const taking = mode !== 'off';
    layer.style.pointerEvents = taking ? 'auto' : 'none';
    layer.style.display = (taking || lines || overlay || controls || ask) ? 'block' : 'none';
    layout();
    onChange();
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

  /* The zone the ball is in, shaded faintly on the grass. It's drawn every
     frame, playing or not: a band that lags a frame doesn't matter the way
     a line would. */
  function drawBand(g: CanvasRenderingContext2D, v: HTMLVideoElement){
    const band = overlay?.();
    if(!band) return;
    // A word over the picture (BALL DEAD, CLOCK OFF, an event's name).
    // The question box sits where it goes, so not while asking.
    if(band.words?.length && !asking){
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
    const left = firstHalfLeft === (halfNow() === 1);
    const t = v.currentTime, c = calibration();
    const W = canvas.width, H = canvas.height;
    const edge = (a: PitchPoint, b: PitchPoint) => Array.from({length: 25}, (_, i) => ({x: a.x + (b.x - a.x) * i / 24, y: a.y + (b.y - a.y) * i / 24}));
    const {y0, y1, colour} = band;
    const ring = [...edge({x: 0, y: y0}, {x: PITCH_W, y: y0}), ...edge({x: PITCH_W, y: y0}, {x: PITCH_W, y: y1}),
      ...edge({x: PITCH_W, y: y1}, {x: 0, y: y1}), ...edge({x: 0, y: y1}, {x: 0, y: y0})];
    const pts = ring.map(p => groundToVideo(data, t, pitchToGround(data, c, left ? p : turnRound(p))))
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

  function drawLines(){
    const g = canvas.getContext('2d');
    if(!g) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const v = findVideo();
    if(!v || !isStandardView(v)) return;
    paintAsk();
    drawBand(g, v);
    paintControls();
    // While playing the picture runs ahead of the last drawn frame.
    if(!lines || !v.paused) return;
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
    // Tracking keeps the video playing: that's what makes it quick.
    if(mode !== 'track') findVideo()?.pause();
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

    if(mode !== 'track' && !activeMap()){ say('Pick or add a map first.'); return; }
    if(firstHalfLeft === null){ say('Set the H1 attack direction first (Setup), so a click lands at the right end.'); return; }
    const c = calibration();
    // Ends change at half time.
    const left = firstHalfLeft === (halfNow() === 1);
    const toMap = (g: Ground) => { const p = groundToPitch(data, c, g); return left ? p : turnRound(p); };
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

  const swallow = (e: Event) => { e.stopPropagation(); };
  layer.addEventListener('pointerdown', onDown);
  layer.addEventListener('pointerup', onUp);
  layer.addEventListener('pointercancel', () => { down = null; });
  ['click', 'dblclick', 'mousedown', 'mouseup', 'contextmenu'].forEach(t => layer.addEventListener(t, swallow));

  const onKey = (e: KeyboardEvent) => {
    if(e.key === 'Escape' && mode !== 'off' && mode !== 'track'){ mode = 'off'; say(''); paint(); }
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
    setAsk(fn, answer, choose){
      ask = fn;
      answerAsk = answer ?? (() => {});
      chooseAsk = choose ?? (() => {});
      askSig = '';
      if(!fn){ asking = false; askBox.style.display = 'none'; }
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
      if(mode === 'calHalf' || mode === 'cal22'){ mode = resumeMode; say(''); paint(); return; }
      resumeMode = mode === 'place' || mode === 'track' ? mode : 'off';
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
    status: () => ({calibrated: !!cal, attack: firstHalfLeft === null ? null : firstHalfLeft ? 'left' : 'right'}),
    destroy(){
      cancelAnimationFrame(raf);
      clearInterval(timer);
      window.removeEventListener('resize', layout);
      document.removeEventListener('keydown', onKey, true);
      MEDIA.forEach(t => document.removeEventListener(t, onMedia, true));
      layer.remove();
    },
  };
}
