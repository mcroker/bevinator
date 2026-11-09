/* Live Tag's StreamDock plugin: a relay between the pad's keys and Live
   Tag. It knows nothing about rugby. StreamDock starts it (Node 20, built
   into StreamDock) with -port / -pluginUUID / -registerEvent / -info, as
   Elgato's Stream Deck does; it connects back there for the keys, and
   listens on 127.0.0.1:PAD_PORT for Live Tag (the extension's service
   worker, or the dev harness), which sends each key's image and gets the
   presses. A plugin only hears from the keys its action is on, so the
   "Live Tag key" action goes on all fifteen (README.md).

   Built into com.twrfc.livetag.sdPlugin/plugin/index.js by
   vite.pad.config.ts (npm run build:pad). */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket, { WebSocketServer } from 'ws';
import { PAD_PORT, type FromPad, type ToPad } from '../src/padLink';

const arg = (name: string) => { const i = process.argv.indexOf('-'+name); return i >= 0 ? process.argv[i + 1] ?? '' : ''; };

/* Each pad's size, by its id: StreamDock lists every pad it has known (an
   old one first, perhaps), so a key's slot goes by the pad it's on. */
type Size = {columns: number; rows: number};
const sizes = new Map<string, Size>();
try {
  for(const d of JSON.parse(arg('info'))?.devices ?? []) if(d?.size?.columns) sizes.set(d.id, d.size);
} catch { /* sizes come with deviceDidConnect */ }
/** The pad Live Tag's keys are on: the last to show one. */
let pad: Size = {columns: 5, rows: 3};
const sizeOf = (device: string) => sizes.get(device) ?? pad;

/* The keys: StreamDock's context for each slot (row by row), and the
   image last sent for it, so a key that reappears (a profile switched
   back) is drawn again. */
const contexts = new Map<number, string>();
const images = new Map<number, string>();

// "Live Tag", until Live Tag connects. PNG: StreamDock can't draw SVG on the keys.
const IDLE = 'data:image/png;base64,'+readFileSync(join(__dirname, '../static/key.png')).toString('base64');

const sd = new WebSocket('ws://127.0.0.1:'+arg('port'));
const toSd = (m: object) => { if(sd.readyState === WebSocket.OPEN) sd.send(JSON.stringify(m)); };
const draw = (slot: number) => {
  const context = contexts.get(slot);
  if(context) toSd({event: 'setImage', context, payload: {image: images.get(slot) ?? IDLE, target: 0}});
};

let client: WebSocket | null = null;
const toLiveTag = (m: FromPad) => { if(client?.readyState === WebSocket.OPEN) client.send(JSON.stringify(m)); };

sd.on('open', () => toSd({event: arg('registerEvent'), uuid: arg('pluginUUID')}));
sd.on('message', data => {
  let m: any;
  try { m = JSON.parse(String(data)); } catch { return; }
  const at = m?.payload?.coordinates;
  const slot = at ? at.row * sizeOf(m.device).columns + at.column : -1;
  switch(m?.event){
    case 'deviceDidConnect':
      if(m.deviceInfo?.size?.columns) sizes.set(m.device, m.deviceInfo.size);
      break;
    case 'willAppear': {
      const size = sizeOf(m.device);
      // A pad of a new size (another pad, or the first key): Live Tag redraws them all.
      if(size.columns !== pad.columns || size.rows !== pad.rows){ pad = size; toLiveTag({t: 'pad', ...pad}); }
      contexts.set(slot, m.context);
      draw(slot);
      break;
    }
    case 'willDisappear':
      if(contexts.get(slot) === m.context) contexts.delete(slot);
      break;
    case 'keyDown':
      toLiveTag({t: 'press', slot});
      break;
  }
});
// StreamDock gone: so is the plugin (it starts it again).
sd.on('close', () => process.exit(0));
sd.on('error', () => process.exit(1));

/* Live Tag's end. Only Live Tag's extension or a page on this machine (the
   dev harness) may connect: not any website open in the browser, nor any
   other extension (a new connection takes the pad from the one before).
   The extension's id is fixed by the `key` in its manifest, the same in
   every coach's copy. */
const EXTENSION = 'chrome-extension://gghknablagiagplbnbjbmhfinebnonca';
const allowed = (origin = '') => origin === EXTENSION || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
// LIVETAG_PAD_PORT: another port, to test a build beside the one StreamDock runs.
const server = new WebSocketServer({host: '127.0.0.1', port: Number(process.env.LIVETAG_PAD_PORT) || PAD_PORT, verifyClient: ({origin}: {origin: string}) => allowed(origin)});
server.on('error', () => {}); // the port taken: the keys stay idle
server.on('connection', ws => {
  // The latest comes first: a reloaded extension replaces its old socket.
  client?.close();
  client = ws;
  toLiveTag({t: 'pad', ...pad});
  ws.on('message', data => {
    let m: ToPad;
    try { m = JSON.parse(String(data)); } catch { return; }
    if(m.t !== 'keys') return;
    for(const [k, image] of Object.entries(m.keys)){
      const slot = Number(k);
      if(typeof image !== 'string') continue;
      images.set(slot, image);
      draw(slot);
    }
  });
  ws.on('close', () => {
    if(client !== ws) return;
    client = null;
    images.clear();
    for(const slot of contexts.keys()) draw(slot);
  });
});
