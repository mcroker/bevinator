import type PptxGenJS from 'pptxgenjs';
import type { KeyEntry, MarkerShape } from '../types';
import { LINE_TOOLS, isDark, isPale, keyLabel } from '../maps/tools';
import { BRAND, BODY, HEAD } from './theme';

/* The key is native PowerPoint shapes rather than part of the image, so it
   prints at a readable size and stays editable alongside everything else. */
const KEY_SHAPE: Record<MarkerShape, keyof typeof PptxGenJS.ShapeType> = {triangle:'triangle', diamond:'diamond', rect:'rect', hept:'heptagon', circle:'ellipse', cross:'mathMultiply'};

export function addNativeKey(pptx: PptxGenJS, slide: PptxGenJS.Slide, entries: KeyEntry[], x: number, y: number, w: number){
  slide.addText('KEY', {
    x:x, y:y, w:w, h:0.2, fontFace:HEAD, fontSize:9, bold:true,
    color:BRAND.amber, charSpacing:1.4, margin:0, valign:'middle'
  });
  let ry = y + 0.26;
  const rowH = 0.27, gw = 0.16;
  entries.forEach(e => {
    const raw = e.colour || '#0D1B2A';
    const c = (isDark(raw) ? '#'+BRAND.white : raw).replace('#','');
    if(e.kind === 'marker'){
      const shape = (e.shape && KEY_SHAPE[e.shape]) || 'ellipse';
      const opts: PptxGenJS.ShapeProps = {x:x, y:ry+0.04, w:gw, h:gw, fill:{color:c}, line:{color:c, width:0.75}};
      if(e.shape === 'cross'){ opts.fill = {type:'none'}; opts.line = {color:c, width:1.75}; }
      if(e.shape === 'rect'){ opts.y = ry+0.09; opts.h = 0.07; }
      if(isPale(e.colour)) opts.line = {color:'6E6200', width:0.75};
      slide.addShape(pptx.ShapeType[shape], opts);
      if(e.shape === 'hept'){
        slide.addText('P', {x:x, y:ry+0.04, w:gw, h:gw, fontFace:HEAD, fontSize:7,
          bold:true, color:'FFFFFF', align:'center', valign:'middle', margin:0});
      }
    } else {
      const t = LINE_TOOLS.find(l => l.key === e.tool) || LINE_TOOLS[0];
      const dash = t.key === 'pass' ? 'dash' : t.key === 'kick' ? 'dashDot' : 'solid';
      slide.addShape(pptx.ShapeType.line, {
        x:x, y:ry+0.12, w:gw+0.04, h:0,
        line:{color:c, width:1.75, dashType:dash, endArrowType:'triangle'}
      });
    }
    slide.addText(keyLabel(e.tool), {
      x:x+0.26, y:ry, w:w-0.26, h:rowH, fontFace:BODY, fontSize:8.5,
      color:BRAND.white, margin:0, valign:'middle', fit:'shrink'
    });
    ry += rowH;
  });
}
