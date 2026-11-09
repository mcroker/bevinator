/* The StreamDock pad's line to Live Tag (ext/pad.ts draws on it, the
   plugin in streamdock/ relays to the keys). The plugin listens on a fixed
   port on this machine; whoever wants the pad connects to it. With no pad,
   or StreamDock not running, the socket just fails and is tried again
   now and then: nothing else changes. Kept free of the app's state, as the
   plugin builds from it too. */

export const PAD_PORT = 38731;

/** To the pad: images for some keys (by slot, row by row), or a ping that
    keeps the extension's service worker awake. */
export type ToPad = {t: 'keys'; keys: Record<number, string>} | {t: 'ping'};
/** From the pad: what it is and its shape (on connecting: draw every key;
    `kind` picks the device in ext/devices.ts, StreamDock when not given),
    a key pressed, or (from the socket's end, not the plugin) the pad gone. */
export type FromPad = {t: 'pad'; kind?: string; columns: number; rows: number} | {t: 'press'; slot: number} | {t: 'down'};

export interface PadLink {
  send(m: ToPad): void;
  onMessage(fn: (m: FromPad) => void): void;
  close(): void;
}

const RETRY = 15_000, PING = 20_000;

/** A socket to the plugin, kept open while wanted: retried quietly every
    15 s, so it comes up whenever StreamDock does. */
export function padSocket(): PadLink {
  let ws: WebSocket | null = null, up = false, stopped = false, fn: (m: FromPad) => void = () => {};
  let retry: ReturnType<typeof setTimeout> | undefined, ping: ReturnType<typeof setInterval> | undefined;
  const open = () => {
    if(stopped) return;
    let s: WebSocket;
    try { s = new WebSocket('ws://127.0.0.1:'+PAD_PORT); } catch { retry = setTimeout(open, RETRY); return; }
    ws = s;
    s.onopen = () => { up = true; ping = setInterval(() => s.send(JSON.stringify({t: 'ping'})), PING); };
    s.onmessage = e => { try { fn(JSON.parse(String(e.data))); } catch { /* not ours */ } };
    s.onerror = () => {}; // no pad: onclose retries
    s.onclose = () => {
      clearInterval(ping);
      if(ws !== s) return;
      ws = null;
      if(up){ up = false; fn({t: 'down'}); }
      if(!stopped) retry = setTimeout(open, RETRY);
    };
  };
  open();
  return {
    send: m => { if(up && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); },
    onMessage: f => { fn = f; },
    close: () => { stopped = true; clearTimeout(retry); clearInterval(ping); ws?.close(); ws = null; },
  };
}
