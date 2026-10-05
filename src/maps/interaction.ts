import { $, $$ } from '../dom';
import { state } from '../state';
import { saveState } from '../persistence';
import {
  LINE_TOOLS, MAP_COLOURS, MARKER_TOOLS, PITCH_H, PITCH_W, TEXT_TOOLS,
  isLineTool, isTextTool, markerGlyph, toolDefaultColour, toolLabel,
} from './tools';
import { activeMap, drawPitch, editableMap } from './pitch';
import type { MapItem } from '../types';
import { newId } from '../ids';
import { deleteMapItems, isSharing, putMapItem } from '../sync/sync';

/* ---- tool palette ---- */

type PaletteTool = { key: string; name: string; short?: string; colour?: string; shape?: (typeof MARKER_TOOLS)[number]['shape']; dash?: string };

export function buildToolPalette(){
  const mk = (list: PaletteTool[], withGlyph: boolean) => list.map(t => {
    const c = t.colour || 'currentColor';
    const ring = (t.colour === '#FFFF00') ? ' stroke="#8A7A00" stroke-width="1"' : '';
    const glyph = withGlyph
      ? '<svg viewBox="0 0 15 15">'+markerGlyph(t.shape, c, 15, ring)+'</svg>'
      : (t.dash !== undefined
          ? '<svg viewBox="0 0 15 15"><line x1="1" y1="12" x2="14" y2="3" stroke="'+c+'" stroke-width="2.2"'+(t.dash?' stroke-dasharray="'+t.dash.split(' ').map(n=>Math.max(1,Math.round(Number(n)/5))).join(' ')+'"':'')+'/></svg>'
          : '');
    return '<div class="tool" data-tool="'+t.key+'" data-action="setMapTool" data-arg="'+t.key+'">'+glyph+'<span>'+(t.short||t.name)+'</span></div>';
  }).join('');

  $('markerTools').innerHTML = mk(MARKER_TOOLS, true);
  $('lineTools').innerHTML = mk(LINE_TOOLS, false);
  $('textTools').innerHTML = mk(TEXT_TOOLS, false);
  $('swatches').innerHTML = MAP_COLOURS.map(c =>
    '<div class="swatch" data-colour="'+c+'" style="background:'+c+'" data-action="setMapColour" data-arg="'+c+'"></div>').join('');
  paintToolState();
}

function paintToolState(){
  $$<HTMLElement>('.tool').forEach(el =>
    el.classList.toggle('active', el.dataset.tool === state.mapTool));
  $$<HTMLElement>('.swatch').forEach(el =>
    el.classList.toggle('active', el.dataset.colour === state.mapColour));
  const hint = $('mapHint');
  // An ⓘ icon: the hint shows on hover (or tap).
  hint.dataset.tip = isLineTool(state.mapTool) ? 'Press and drag from where the '+toolLabel(state.mapTool).toLowerCase()+' starts to where it ends.'
    : isTextTool(state.mapTool) ? 'Tap the pitch to place the text, then type it in.'
    : 'Tap the pitch to place a '+toolLabel(state.mapTool).toLowerCase()+'.';
}

export function setMapTool(key: string){
  state.mapTool = key;
  if(!isTextTool(key)) state.mapColour = toolDefaultColour(key);
  paintToolState();
}
export function setMapColour(c: string){ state.mapColour = c; paintToolState(); }

/* ---- interaction ---- */

export interface PitchPoint { x: number; y: number; }

const clampPoint = (x: number, y: number): PitchPoint => ({
  x: Math.max(0, Math.min(PITCH_W, Math.round(x))),
  y: Math.max(0, Math.min(PITCH_H, Math.round(y)))
});

/* A tap in the surround or the key lands on the nearest point of the
   pitch: the clamp is that, for a rectangle. */
function pitchPoint(ev: PointerEvent): PitchPoint {
  const svg = $('pitchSvg') as unknown as SVGSVGElement;
  const r = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  const sx = vb.x + (ev.clientX - r.left) / r.width * vb.width;
  const sy = vb.y + (ev.clientY - r.top) / r.height * vb.height;
  return clampPoint(sx, sy);
}

export function onPitchDown(ev: PointerEvent){
  if(!activeMap()) return;
  ev.preventDefault();
  state.dragStart = pitchPoint(ev);
}

export function onPitchUp(ev: PointerEvent){
  const dragStart = state.dragStart;
  if(!activeMap() || !dragStart) return;
  ev.preventDefault();
  state.dragStart = null;
  addMapItem(dragStart, pitchPoint(ev));
}

/** Places the current tool on the active map, from a press at `start` to a
    release at `end` (portrait pitch units). Shared by the pitch and, in the
    extension, Veo's video. */
export function addMapItem(start: PitchPoint, end: PitchPoint){
  const map = editableMap();
  if(!map){ flashMapMsg('This map is drawn from the events. Pick or add another to draw on.'); return; }
  const dragStart = clampPoint(start.x, start.y);
  end = clampPoint(end.x, end.y);
  const moved = Math.hypot(end.x - dragStart.x, end.y - dragStart.y);
  const id = newId();
  const mapTool = state.mapTool, mapColour = state.mapColour;
  let item: MapItem;

  if(isLineTool(mapTool)){
    if(moved < 25){ flashMapMsg('Drag further to draw a '+toolLabel(mapTool).toLowerCase()); return; }
    item = {id:id, kind:'line', tool:mapTool, colour:mapColour,
            x1:dragStart.x, y1:dragStart.y, x2:end.x, y2:end.y};
  } else if(isTextTool(mapTool)){
    const text = prompt(mapTool === 'note' ? 'Note text' : 'Label text', '');
    if(text === null || !text.trim()) return;
    item = {id:id, kind:'text', tool:mapTool, colour:mapColour,
            x:dragStart.x, y:dragStart.y, text:text.trim()};
  } else {
    const def = MARKER_TOOLS.find(t=>t.key===mapTool)!;
    item = {id:id, kind:'marker', tool:mapTool, shape:def.shape, colour:mapColour,
            x:dragStart.x, y:dragStart.y};
  }
  map.items.push(item);
  state.myMapItemIds.push(id);
  putMapItem(map.id, item);
  drawPitch();
  saveState();
}

export function onPitchLeave(){ state.dragStart = null; }

export function undoMapItem(){
  const map = editableMap();
  // On a shared match, only what was drawn on this device.
  const mine = new Set(state.myMapItemIds);
  const last = map && [...map.items].reverse().find(it => !isSharing() || mine.has(it.id));
  if(!map || !last){ flashMapMsg('Nothing to undo'); return; }
  map.items = map.items.filter(it => it !== last);
  deleteMapItems([last.id]);
  drawPitch();
  saveState();
}

export function clearMap(){
  const map = editableMap();
  if(!map || !map.items.length) return;
  if(!confirm('Clear everything on "'+map.name+'"'+(isSharing() ? ' for everyone on this match' : '')+'?')) return;
  deleteMapItems(map.items.map(it => it.id));
  map.items = [];
  drawPitch();
  saveState();
}

export function flashMapMsg(text: string){
  const el = $('mapMsg');
  el.textContent = text;
  setTimeout(()=>{ if(el.textContent === text) el.textContent = ''; }, 2500);
}
