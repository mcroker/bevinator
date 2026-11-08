/* The StreamDock pad: the pass on show's buttons on its fifteen keys
   (padKeys in passes.ts), drawn as the panel draws them, and a key
   pressed runs the button. Run by the host (the Veo tab, the harness's
   host), over a PadLink (padLink.ts): the extension's through its service
   worker, the harness's straight to the plugin. With no pad, nothing
   arrives on the link and this does nothing. */

import { state } from '../state';
import { subscribe } from '../store';
import { subscribeVideo } from '../session/video';
import type { PadLink } from '../padLink';
import { padKeys, type PadKey } from './passes';
import { use } from '../usage';

/* The panel's colours (styles.css, ext.css .lt-add). */
const INK = '#0F131A', BUTTON = '#1C2230', LINE = '#2D333F', AMBER = '#F5A623', TEXT = '#E6E8EC', MUTED = '#9AA3B2';
const TONE = {us: '#2F80ED', opp: '#E8452C', none: '#F5D000'};
const COLS = 5, SIZE = 144, FONT = 'Helvetica, Arial, sans-serif';

/** The label in lines of about nine letters, at most three. */
function lines(label: string): string[] {
  const out: string[] = [];
  for(const w of label.split(/\s+/)){
    const last = out.length - 1;
    if(last >= 0 && (out[last]+' '+w).length <= 9) out[last] += ' '+w;
    else out.push(w);
  }
  return out.length > 3 ? [...out.slice(0, 2), out.slice(2).join(' ')] : out;
}

/** What a key shows: the same, and it isn't drawn and sent again. */
const look = (b: PadKey) => b ? JSON.stringify([b.label, b.hint, b.on, b.disabled, b.tone, b.sug]) : '';

/* A key's image: the button as the panel draws it, its key in the corner.
   A PNG: StreamDock can't draw SVG on the keys (its images come out null). */
async function padPng(b: PadKey): Promise<string> {
  const canvas = new OffscreenCanvas(SIZE, SIZE), g = canvas.getContext('2d')!;
  g.fillStyle = INK;
  g.fillRect(0, 0, SIZE, SIZE);
  if(b){
    g.globalAlpha = b.disabled ? 0.35 : 1;
    g.beginPath();
    g.roundRect(5, 5, SIZE - 10, SIZE - 10, 14);
    g.fillStyle = b.on ? AMBER : BUTTON;
    g.fill();
    g.lineWidth = b.tone ? 6 : 3;
    g.strokeStyle = b.tone ? TONE[b.tone] : b.on ? AMBER : b.sug ? MUTED : LINE;
    // Suggested, not chosen: dashed, as the box's chip.
    if(b.sug){ g.lineWidth = 5; g.setLineDash([12, 8]); }
    g.stroke();
    g.setLineDash([]);
    const ls = lines(b.label);
    let size = ls.length > 2 ? 24 : 32;
    g.font = '700 '+size+'px '+FONT;
    // Long words: smaller, to fit inside the button.
    const widest = Math.max(...ls.map(l => g.measureText(l).width));
    if(widest > SIZE - 24){ size = Math.floor(size * (SIZE - 24) / widest); g.font = '700 '+size+'px '+FONT; }
    g.fillStyle = b.on ? INK : TEXT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const top = SIZE / 2 + 6 - (ls.length - 1) * size * 0.55;
    ls.forEach((l, i) => g.fillText(l, SIZE / 2, top + i * size * 1.1));
    if(b.hint){
      g.font = '600 18px '+FONT;
      g.fillStyle = b.on ? INK : MUTED;
      g.textAlign = 'right';
      g.fillText(b.hint, SIZE - 16, 24);
    }
  }
  const bytes = new Uint8Array(await (await canvas.convertToBlob({type: 'image/png'})).arrayBuffer());
  let s = '';
  for(let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:image/png;base64,'+btoa(s);
}

/** Follows the pass on show onto the pad, and runs its keys. Returns the stop. */
export function startPad(link: PadLink): () => void {
  let columns = 0;               // 0: no pad
  let sent: string[] = [];       // what each key shows, as last drawn
  let timer: ReturnType<typeof setTimeout> | undefined;
  const keys = () => padKeys(state.view);
  /* Our grid is five wide; a pad of another width gets its first five columns. */
  const slotOf = (i: number) => Math.floor(i / COLS) * columns + i % COLS;

  const draw = async () => {
    timer = undefined;
    if(!columns) return;
    const ks = keys(), changed: [number, PadKey][] = [];
    for(let i = 0; i < 3 * COLS; i++){
      if(i % COLS >= columns) continue;
      const b = ks[i] ?? null, l = look(b);
      if(sent[i] !== l){ sent[i] = l; changed.push([i, b]); }
    }
    if(!changed.length) return;
    const pngs = await Promise.all(changed.map(([, b]) => padPng(b)));
    // Drawn while the keys moved on again: the newer drawing sends those.
    const out: Record<number, string> = {};
    changed.forEach(([i, b], n) => { if(sent[i] === look(b)) out[slotOf(i)] = pngs[n]; });
    if(columns && Object.keys(out).length) link.send({t: 'keys', keys: out});
  };
  // Lit and greyed follow the video: at most ten times a second.
  const soon = () => { timer ??= setTimeout(draw, 100); };

  link.onMessage(m => {
    if(m.t === 'pad'){ columns = Math.max(1, m.columns || COLS); sent = []; draw(); }
    else if(m.t === 'down'){ columns = 0; sent = []; }
    else if(m.t === 'press' && columns){
      const i = Math.floor(m.slot / columns) * COLS + m.slot % columns;
      const b = m.slot % columns < COLS ? keys()[i] : null;
      if(b && !b.disabled && b.run){ use('pad', b.usage ?? b.id); b.run(); }
    }
  });
  const offState = subscribe(soon), offVideo = subscribeVideo(soon);
  return () => { offState(); offVideo(); clearTimeout(timer); link.close(); };
}
