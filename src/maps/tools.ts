/* ---------------------------------------------------------------
   PITCH MAPS
   Portrait pitch, 70m across by 120m along, drawn at 10px per metre.
   Everything is stored in pitch units so a map drawn on a phone and a
   map drawn on a laptop come out identically in the deck.

   This module is pure (no app state) so state.ts can import from it.
---------------------------------------------------------------- */

import type { MarkerShape, PitchMap } from '../types';
import { newId } from '../ids';

export const PITCH_W = 700, PITCH_H = 1200;
export const KEY_H = 210;                       // legend strip beneath the pitch
export const CANVAS_H = PITCH_H + KEY_H;

/* Shapes and colours lifted from the report decks so a map drawn here and a
   map drawn by hand in PowerPoint carry the same key. */
export const MAP_COLOURS = ['#156082','#E97132','#4EA72E','#00B0F0','#FF0000','#FFFF00','#0D1B2A','#A02B93'];

export interface MarkerTool { key: string; name: string; shape: MarkerShape; colour: string; }
export interface LineTool { key: string; name: string; short: string; dash: string; colour: string; }
export interface TextTool { key: string; name: string; }

export const MARKER_TOOLS: MarkerTool[] = [
  {key:'ruck',    name:'Ruck',    shape:'triangle', colour:'#156082'},
  {key:'scrum',   name:'Scrum',   shape:'diamond',  colour:'#E97132'},
  {key:'lineout', name:'Lineout', shape:'rect',     colour:'#A02B93'},
  {key:'penalty', name:'Penalty', shape:'hept',     colour:'#FF0000'},
  {key:'tackle',  name:'Tackle',  shape:'cross',    colour:'#C00000'},
  {key:'player',  name:'Player',  shape:'circle',   colour:'#FFFF00'}
];

export const LINE_TOOLS: LineTool[] = [
  {key:'run',  name:'Running player', short:'Run',  dash:'',            colour:'#4EA72E'},
  {key:'pass', name:'Pass',           short:'Pass', dash:'26 18',       colour:'#00B0F0'},
  {key:'kick', name:'Kick',           short:'Kick', dash:'34 12 6 12',  colour:'#0D1B2A'}
];

export function toolDefaultColour(key: string): string {
  const t = (MARKER_TOOLS as {key:string; colour:string}[]).concat(LINE_TOOLS).find(t => t.key === key);
  return t ? t.colour : '#0D1B2A';
}

export const TEXT_TOOLS: TextTool[] = [
  {key:'note',  name:'Note box'},
  {key:'label', name:'Label'}
];

export function newMap(name: string): PitchMap {
  return {id:newId(), name:name, inDeck:true, items:[]};
}

export function defaultMaps(): PitchMap[] {
  return [newMap('Tries Scored'), newMap('Tries Conceded')];
}

/* Names for the generated maps' symbols (maps/generated.ts), which can't
   be imported here: tools.ts stays free of state. */
const GEN_NAMES: Record<string, string> = {};
export function registerToolNames(names: Record<string, string>){ Object.assign(GEN_NAMES, names); }

export function toolLabel(key: string): string {
  const m = MARKER_TOOLS.find(t=>t.key===key); if(m) return m.name;
  const l = LINE_TOOLS.find(t=>t.key===key); if(l) return l.short || l.name;
  const t = TEXT_TOOLS.find(t=>t.key===key); if(t) return t.name;
  return key;
}

export function keyLabel(key: string): string {
  const m = MARKER_TOOLS.find(t=>t.key===key); if(m) return m.name;
  const l = LINE_TOOLS.find(t=>t.key===key); if(l) return l.name;
  return GEN_NAMES[key] ?? key;
}

export function isLineTool(key: string){ return LINE_TOOLS.some(t=>t.key===key); }
export function isTextTool(key: string){ return TEXT_TOOLS.some(t=>t.key===key); }

export function m_inDeck(map: PitchMap){ return map.inDeck !== false; }

/* ---- glyphs and colour helpers ---- */

export function markerGlyph(shape: MarkerShape | undefined, colour: string, size?: number, extra?: string): string {
  const s = size || 15, h = s/2, e = extra || '';
  switch(shape){
    case 'triangle': return '<polygon points="'+h+',2 '+(s-1)+','+(s-2)+' 1,'+(s-2)+'" fill="'+colour+'"'+e+'/>';
    case 'diamond':  return '<polygon points="'+h+',1 '+(s-1)+','+h+' '+h+','+(s-1)+' 1,'+h+'" fill="'+colour+'"'+e+'/>';
    case 'rect':     return '<rect x="1" y="'+(h-3.5)+'" width="'+(s-2)+'" height="7" fill="'+colour+'"'+e+'/>';
    case 'hept':     return heptPath(h, h, h-1, colour, e);
    case 'cross':    return '<path d="M3 3 L'+(s-3)+' '+(s-3)+' M'+(s-3)+' 3 L3 '+(s-3)+'" stroke="'+colour+'" stroke-width="2.6" stroke-linecap="round" fill="none"/>';
    default:         return '<circle cx="'+h+'" cy="'+h+'" r="'+(h-1.5)+'" fill="'+colour+'"'+e+'/>';
  }
}

function heptPath(cx: number, cy: number, r: number, colour: string, extra?: string): string {
  let pts: string[] = [];
  for(let i=0;i<7;i++){
    const a = (Math.PI*2*i/7) - Math.PI/2;
    pts.push((cx + r*Math.cos(a)).toFixed(1)+','+(cy + r*Math.sin(a)).toFixed(1));
  }
  return '<polygon points="'+pts.join(' ')+'" fill="'+colour+'"'+(extra||'')+'/>';
}

function luma(hex: string | undefined): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if(!m) return null;
  const v = parseInt(m[1],16);
  const r = (v>>16)&255, g = (v>>8)&255, b = v&255;
  return 0.299*r + 0.587*g + 0.114*b;
}

export function isDark(hex: string | undefined){
  const l = luma(hex);
  return l !== null && l < 70;
}

export function isPale(hex: string | undefined){
  const l = luma(hex);
  return l !== null && l > 200;
}

export function escapeXml(s: unknown): string {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
