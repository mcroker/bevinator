/* The pad: the pass on show's buttons on an input device's keys (padKeys
   in passes.ts, our logical grid; devices.ts maps it onto the device and
   draws it), and a key pressed runs the button. Run by the host (the Veo
   tab, the harness's host), over a PadLink (padLink.ts): the extension's
   through its service worker, the harness's straight to the plugin. With
   no device, nothing arrives on the link and this does nothing. It knows
   no device: which one is the link's to say. */

import { state } from '../state';
import { subscribe } from '../store';
import { subscribeVideo } from '../session/video';
import type { PadLink } from '../padLink';
import { padKeys, type PadKey } from './passes';
import { deviceFor, GRID_KEYS, type InputDevice } from './devices';
import { use } from '../usage';

/** What a key shows: the same, and it isn't drawn and sent again. */
const look = (b: PadKey) => b ? JSON.stringify([b.label, b.hint, b.on, b.disabled, b.tone, b.sug]) : '';

/** Follows the pass on show onto the device, and runs its keys. Returns the stop. */
export function startPad(link: PadLink): () => void {
  let device: InputDevice | null = null;   // null: none connected
  let sent: string[] = [];                  // what each of our keys shows, as last drawn
  let timer: ReturnType<typeof setTimeout> | undefined;
  const keys = () => padKeys(state.view);

  const draw = async () => {
    timer = undefined;
    const d = device;
    if(!d?.render) return;
    const ks = keys(), changed: [number, PadKey][] = [];
    for(let i = 0; i < GRID_KEYS; i++){
      if(d.slotOf(i) === null) continue;
      const b = ks[i] ?? null, l = look(b);
      if(sent[i] !== l){ sent[i] = l; changed.push([i, b]); }
    }
    if(!changed.length) return;
    const drawn = await Promise.all(changed.map(([, b]) => d.render!(b)));
    // Drawn while the keys moved on again (or the device went): the newer drawing sends those.
    if(device !== d) return;
    const out: Record<number, string> = {};
    changed.forEach(([i, b], n) => { if(sent[i] === look(b)) out[d.slotOf(i)!] = drawn[n]; });
    if(Object.keys(out).length) link.send({t: 'keys', keys: out});
  };
  // Lit and greyed follow the video: at most ten times a second.
  const soon = () => { timer ??= setTimeout(draw, 100); };

  link.onMessage(m => {
    if(m.t === 'pad'){ device = deviceFor(m); sent = []; draw(); }
    else if(m.t === 'down'){ device = null; sent = []; }
    else if(m.t === 'press' && device){
      const i = device.keyAt(m.slot), b = i === null ? null : keys()[i];
      if(b && !b.disabled && b.run){ use('pad', b.usage ?? b.id); b.run(); }
    }
  });
  const offState = subscribe(soon), offVideo = subscribeVideo(soon);
  return () => { offState(); offVideo(); clearTimeout(timer); link.close(); };
}
