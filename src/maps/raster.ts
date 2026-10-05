/* ---- rasterise for the deck ---- */

import { state } from '../state';
import type { PitchMap } from '../types';
import { PITCH_H, PITCH_W, m_inDeck } from './tools';
import { itemSvg, pitchMarkings } from './pitch';
import { generatedMaps } from './generated';

export function mapToPng(map: PitchMap): Promise<string> {
  return new Promise((resolve, reject) => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+PITCH_W+'" height="'+PITCH_H+'" viewBox="0 0 '+PITCH_W+' '+PITCH_H+'">'+
                pitchMarkings() + map.items.map(it => itemSvg(it)).join('') + '</svg>';
    const bytes = new TextEncoder().encode(svg);
    const uri = 'data:image/svg+xml;base64,'+btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = PITCH_W*scale; canvas.height = PITCH_H*scale;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('map render failed'));
    img.src = uri;
  });
}

export function decksMaps(): PitchMap[] {
  return state.maps.concat(generatedMaps()).filter(m => m_inDeck(m) && m.items.length);
}
