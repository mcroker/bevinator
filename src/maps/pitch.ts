/* ---- the pitch itself ---- */

import { state } from '../state';
import type { KeyEntry, MapItem, PitchMap } from '../types';
import { generatedMaps, isGenerated } from './generated';
import {
  KEY_H, LINE_TOOLS, MARKER_TOOLS, PITCH_H, PITCH_W,
  escapeXml, isPale, keyLabel, markerGlyph,
} from './tools';

export function activeMap(): PitchMap | null {
  return state.maps.find(m => m.id === state.activeMapId) || generatedMaps().find(m => m.id === state.activeMapId) || null;
}

/** The active map, if it can be drawn on: not one built from the events. */
export function editableMap(): PitchMap | null {
  return isGenerated(state.activeMapId) ? null : activeMap();
}

/* A strip of surround outside the touchlines and dead-ball lines, so play on
   or just over a line can be tapped without missing the map. Taps there
   land on the nearest point of the pitch (interaction.ts). On screen only:
   the deck draws the pitch alone. */
const MAP_MARGIN = 40;
const SURROUND = '#E2E5E9';

export function pitchMarkings(): string {
  /* Markings copied from the pitch graphic used in the reports:
       - touchlines, dead ball lines, try lines and 22s solid
       - halfway solid but lighter, 10m lines dashed
       - a dashed 5m line parallel to each try line
       - the 5m channels run the length of the pitch, dashed, and solid for
         the first five metres out from each try line
       - the 15m channels are NOT drawn through; they appear as short ticks
         where they cross each marking
       - distances read sideways, sitting below the line on the left of the
         pitch and above it on the right
     70m across by 120m long at 10 units per metre. */
  const FIELD = '#F5F5F5';
  const EDGE  = '#9BA0A6';
  const SOLID = '#A7A7A7';
  const MID   = '#C2C2C2';
  const FAINT = '#CFCFCF';
  const TXT   = '#8A8F96';

  const line = (x1: number, y1: number, x2: number, y2: number, c: string, w: number, dash?: string) =>
    '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+c+
    '" stroke-width="'+w+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';

  const TRY_T = 100, TRY_B = 1100;      // try lines
  const FIVE_T = 150, FIVE_B = 1050;    // 5m lines, parallel to the try lines
  const M22_T = 320, M22_B = 880;
  const M10_T = 500, M10_B = 700;
  const HALF = 600;
  const CH5 = [50, 650], CH15 = [150, 550];

  let g = '<rect x="0" y="0" width="700" height="1200" fill="'+FIELD+'"/>';

  // touchlines and dead ball lines
  g += line(1,0,1,1200,EDGE,2.5) + line(699,0,699,1200,EDGE,2.5);
  g += line(0,1,700,1,EDGE,2.5) + line(0,1199,700,1199,EDGE,2.5);

  // try lines, 22s, halfway, 10m lines
  g += line(0,TRY_T,700,TRY_T,SOLID,2.5) + line(0,TRY_B,700,TRY_B,SOLID,2.5);
  g += line(0,M22_T,700,M22_T,SOLID,2) + line(0,M22_B,700,M22_B,SOLID,2);
  g += line(0,HALF,700,HALF,MID,2);
  g += line(0,M10_T,700,M10_T,FAINT,1.8,'22 16') + line(0,M10_B,700,M10_B,FAINT,1.8,'22 16');

  // the 5m lines, dashed across the full width
  g += line(0,FIVE_T,700,FIVE_T,FAINT,1.8,'22 16') + line(0,FIVE_B,700,FIVE_B,FAINT,1.8,'22 16');

  // 5m channels: solid out to the 5m line, dashed the rest of the way
  CH5.forEach(x => {
    g += line(x,TRY_T,x,FIVE_T,SOLID,1.6) + line(x,FIVE_B,x,TRY_B,SOLID,1.6);
    g += line(x,FIVE_T,x,FIVE_B,FAINT,1.4,'16 18');
  });

  // 15m channels: solid out to the 5m line, then ticks only at each marking
  CH15.forEach(x => {
    g += line(x,TRY_T,x,FIVE_T,SOLID,1.6) + line(x,FIVE_B,x,TRY_B,SOLID,1.6);
    [M22_T,M10_T,HALF,M10_B,M22_B].forEach(y => { g += line(x,y-14,x,y+14,SOLID,1.6); });
  });

  // goal posts, standing on each try line
  const posts = (y: number, up: boolean) => {
    const top = y + (up ? -62 : 62), bar = y + (up ? -38 : 38);
    return line(322,y,322,top,EDGE,2.6) + line(378,y,378,top,EDGE,2.6) +
           line(322,bar,378,bar,EDGE,2.6);
  };
  g += posts(TRY_T,true) + posts(TRY_B,false);

  // distances: below the line on the left, above it on the right
  const mark = (y: number, t: string) => {
    const one = (x: number, ty: number) =>
      '<text x="'+x+'" y="'+ty+'" fill="'+TXT+'" font-size="20" font-family="Arial, Helvetica, sans-serif" text-anchor="middle" transform="rotate(-90 '+x+' '+ty+')">'+t+'</text>';
    return one(105, y+28) + one(595, y-28);
  };
  g += mark(M22_T,'22') + mark(M10_T,'10') + mark(HALF,'50') +
       mark(M10_B,'10') + mark(M22_B,'22');

  return g;
}

export function itemSvg(it: MapItem): string {
  const c = it.colour || '#E8452C';
  if(it.kind === 'marker'){
    const size = 34, h = size/2;
    const ring = isPale(c) ? ' stroke="#6E6200" stroke-width="2"' : '';
    const inner = markerGlyph(it.shape, c, size, ring);
    let g = '<g transform="translate('+(it.x-h)+','+(it.y-h)+')">'+inner+'</g>';
    if(it.shape === 'hept'){
      g += '<text x="'+it.x+'" y="'+(it.y+6)+'" fill="#FFFFFF" font-size="17" font-weight="bold" font-family="Arial, Helvetica, sans-serif" text-anchor="middle">P</text>';
    }
    return g;
  }
  if(it.kind === 'line'){
    const t = LINE_TOOLS.find(l=>l.key===it.tool) || LINE_TOOLS[0];
    const mid = 'ah-'+it.id;
    return '<defs><marker id="'+mid+'" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">'+
           '<path d="M0 0 L10 5 L0 10 z" fill="'+c+'"/></marker></defs>'+
           '<line x1="'+it.x1+'" y1="'+it.y1+'" x2="'+it.x2+'" y2="'+it.y2+'" stroke="'+c+'" stroke-width="5"'+
           (t.dash ? ' stroke-dasharray="'+t.dash+'"' : '')+' marker-end="url(#'+mid+')"/>';
  }
  if(it.kind === 'text'){
    const lines = wrapMapText(it.text, it.tool === 'note' ? 26 : 34);
    const fs = it.tool === 'note' ? 21 : 23;
    const lh = fs + 6;
    if(it.tool === 'note'){
      const w = Math.min(320, 13 + Math.max(...lines.map(l=>l.length)) * fs * 0.52);
      const h = lines.length*lh + 14;
      let g = '<rect x="'+it.x+'" y="'+it.y+'" width="'+w+'" height="'+h+'" fill="#FFFFFF" stroke="'+c+'" stroke-width="2.5" rx="3"/>';
      lines.forEach((l,i) => {
        g += '<text x="'+(it.x+8)+'" y="'+(it.y+18+i*lh)+'" fill="#111111" font-size="'+fs+'" font-family="Arial, Helvetica, sans-serif">'+escapeXml(l)+'</text>';
      });
      return g;
    }
    let g = '';
    lines.forEach((l,i) => {
      g += '<text x="'+it.x+'" y="'+(it.y+i*lh)+'" fill="'+c+'" font-size="'+fs+'" font-weight="bold" font-family="Arial, Helvetica, sans-serif">'+escapeXml(l)+'</text>';
    });
    return g;
  }
  return '';
}

function wrapMapText(text: string, perLine: number): string[] {
  const words = String(text||'').split(/\s+/).filter(Boolean);
  const out: string[] = []; let line = '';
  words.forEach(w => {
    if(!line.length){ line = w; }
    else if((line+' '+w).length <= perLine){ line += ' '+w; }
    else { out.push(line); line = w; }
  });
  if(line.length) out.push(line);
  return out.length ? out : [''];
}

/* The key builds itself from what is actually on the map, so it never
   lists a symbol that isn't there. */
export function keyEntries(map: PitchMap | null): KeyEntry[] {
  const seen: KeyEntry[] = [];
  (map ? map.items : []).forEach(it => {
    if(it.kind === 'text') return;
    if(seen.some(e => e.tool === it.tool)) return;
    seen.push({tool: it.tool, kind: it.kind, shape: it.kind === 'marker' ? it.shape : undefined, colour: it.colour});
  });
  const order = MARKER_TOOLS.map(t=>t.key).concat(LINE_TOOLS.map(t=>t.key));
  seen.sort((a,b) => order.indexOf(a.tool) - order.indexOf(b.tool));
  return seen;
}

function keySvg(map: PitchMap | null, width = PITCH_W, y0 = 0, height = KEY_H): string {
  const entries = keyEntries(map);
  const top = y0 + 12;
  let g = '<rect x="0" y="'+y0+'" width="'+width+'" height="'+height+'" fill="#FFFFFF"/>';
  g += '<line x1="0" y1="'+y0+'" x2="'+width+'" y2="'+y0+'" stroke="#B9BEC6" stroke-width="2"/>';
  g += '<text x="8" y="'+(top+22)+'" fill="#6B7280" font-size="19" font-weight="bold" font-family="Arial, Helvetica, sans-serif" letter-spacing="2">KEY</text>';
  if(!entries.length) return g;

  const cols = Math.round(width / 233), colW = width/cols, rowH = 32, startY = top + 42;
  entries.forEach((e, i) => {
    const cx = 8 + (i % cols) * colW;
    const cy = startY + Math.floor(i / cols) * rowH;
    if(e.kind === 'marker'){
      const ring = isPale(e.colour) ? ' stroke="#6E6200" stroke-width="1.5"' : '';
      g += '<g transform="translate('+cx+','+(cy-13)+')">'+markerGlyph(e.shape, e.colour, 22, ring)+'</g>';
      if(e.shape === 'hept'){
        g += '<text x="'+(cx+11)+'" y="'+(cy-1)+'" fill="#FFFFFF" font-size="12" font-weight="bold" font-family="Arial, Helvetica, sans-serif" text-anchor="middle">P</text>';
      }
    } else {
      const t = LINE_TOOLS.find(l=>l.key===e.tool) || LINE_TOOLS[0];
      const mid = 'kah-'+e.tool;
      g += '<defs><marker id="'+mid+'" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">'+
           '<path d="M0 0 L10 5 L0 10 z" fill="'+e.colour+'"/></marker></defs>'+
           '<line x1="'+cx+'" y1="'+(cy-3)+'" x2="'+(cx+26)+'" y2="'+(cy-3)+'" stroke="'+e.colour+'" stroke-width="4"'+
           (t.dash ? ' stroke-dasharray="'+t.dash.split(' ').map(v=>Math.max(2, Math.round(Number(v)/2.2))).join(' ')+'"' : '')+
           ' marker-end="url(#'+mid+')"/>';
    }
    g += '<text x="'+(cx+38)+'" y="'+(cy+3)+'" fill="#111111" font-size="17" font-family="Arial, Helvetica, sans-serif">'+escapeXml(keyLabel(e.tool))+'</text>';
  });
  return g;
}

/* The pitch keeps its own units (0,0 at a corner); the surround and the key
   go around it, so the viewBox starts at minus the margin. */
export const PITCH_VIEWBOX = -MAP_MARGIN+' '+-MAP_MARGIN+' '+(PITCH_W + 2*MAP_MARGIN)+' '+(PITCH_H + 2*MAP_MARGIN + KEY_H);

/** The on-screen map: surround, markings, items and key, as SVG markup. */
export function pitchSvg(map: PitchMap | null): string {
  const M = MAP_MARGIN;
  return '<rect x="'+-M+'" y="'+-M+'" width="'+(PITCH_W + 2*M)+'" height="'+(PITCH_H + 2*M)+'" fill="'+SURROUND+'"/>' +
    // Maps are always drawn with our attack going up (see video-place.ts).
    '<text x="'+PITCH_W/2+'" y="'+(-M/2 + 7)+'" fill="#6B7280" font-size="19" font-weight="bold" font-family="Arial, Helvetica, sans-serif" letter-spacing="2" text-anchor="middle">▲ ATTACK</text>' +
    pitchMarkings() + (map ? map.items.map(it => itemSvg(it)).join('') : '') +
    '<g transform="translate('+-M+','+(PITCH_H + M)+')">'+keySvg(map, PITCH_W + 2*M)+'</g>';
}
