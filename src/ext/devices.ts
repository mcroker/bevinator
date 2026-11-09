/* Input devices: the controllers the pad's keys can be on. What each pass
   puts on them is one logical grid, the same whatever the device (padKeys
   in passes.ts: fifteen keys, row by row, five wide, the video's row
   last). A device maps that grid onto its own controls and, if it can
   show anything, draws a key as it shows it. Which device is on the other
   end of the link is what it says when it connects (FromPad's `pad`: its
   `kind`, else a StreamDock, as the plugin doesn't say). A new device is
   an entry in DEVICES, never a branch in the driver (pad.ts). */

import type { PadKey } from './passes';

/** Our grid: five wide, three rows. */
export const GRID_COLS = 5, GRID_KEYS = 15;

export interface InputDevice {
  /** The device's control for our key `i` (padKeys' index); null: it has none. */
  slotOf(i: number): number | null;
  /** Our key for the device's control `slot`; null: none of ours is there. */
  keyAt(slot: number): number | null;
  /** What a key shows on the device, as the link carries it (StreamDock's:
      a PNG data URL; null is blank). A device that shows nothing has none,
      and nothing is sent to it. */
  render?(b: PadKey): Promise<string>;
}

/** What a device says of itself on connecting. */
export type DeviceShape = {kind?: string; columns: number; rows: number};

/** A grid of keys: our grid from its top-left, cut to its size. A wider or
    taller grid leaves the rest blank; a narrower one gets our first columns. */
export function gridDevice(columns: number, rows: number, render?: InputDevice['render']): InputDevice {
  const cols = Math.min(columns, GRID_COLS), rs = Math.min(rows, GRID_KEYS / GRID_COLS);
  return {
    slotOf: i => i % GRID_COLS < cols && Math.floor(i / GRID_COLS) < rs ? Math.floor(i / GRID_COLS) * columns + i % GRID_COLS : null,
    keyAt: slot => {
      const r = Math.floor(slot / columns), c = slot % columns;
      return slot >= 0 && c < cols && r < rs ? r * GRID_COLS + c : null;
    },
    render,
  };
}

/* ---- StreamDock: a grid of keys, each a little screen ---- */

/* The panel's colours (styles.css, ext.css .lt-add). */
const INK = '#0F131A', BUTTON = '#1C2230', LINE = '#2D333F', AMBER = '#F5A623', TEXT = '#E6E8EC', MUTED = '#9AA3B2';
const TONE = {us: '#2F80ED', opp: '#E8452C', none: '#F5D000'};
const SIZE = 144, FONT = 'Helvetica, Arial, sans-serif';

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

/* A key's image: the button as the panel draws it, its key in the corner.
   A PNG: StreamDock can't draw SVG on the keys (its images come out null). */
export async function keyPng(b: PadKey): Promise<string> {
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

/** Every device Live Tag can drive, by the kind it says it is. */
export const DEVICES: Record<string, (shape: DeviceShape) => InputDevice> = {
  streamdock: s => gridDevice(Math.max(1, s.columns || GRID_COLS), Math.max(1, s.rows || GRID_KEYS / GRID_COLS), keyPng),
};

/** The device that said this; null for a kind this build doesn't know. */
export const deviceFor = (shape: DeviceShape): InputDevice | null => DEVICES[shape.kind ?? 'streamdock']?.(shape) ?? null;
