/* How this person's windows talk to each other. Every message goes to
   every other window of the session, never back to the one that sent it.

   - Web build: a BroadcastChannel, or localStorage's storage event where a
     file:// page can't use one.
   - Extension: the Veo tab is the hub. Each window opened from it (an
     extension page) holds a port to it, and it passes each message on to
     the other ports (hubBus / portBus). */

export interface Bus {
  post(msg: unknown): void;
  onMessage(fn: (msg: unknown) => void): void;
  close(): void;
}

export function broadcastBus(name: string): Bus {
  if(typeof BroadcastChannel === 'undefined') return storageBus(name);
  const ch = new BroadcastChannel(name);
  let fn: (msg: unknown) => void = () => {};
  ch.onmessage = e => fn(e.data);
  return {
    post: msg => ch.postMessage(msg),
    onMessage: f => { fn = f; },
    close: () => ch.close(),
  };
}

/* localStorage tells every other window of the origin about a write: a
   message is a write to one key, removed straight away. Slower and
   string-only, but it works between file:// pages. */
export function storageBus(name: string): Bus {
  const key = 'livetag-bus:' + name;
  let fn: (msg: unknown) => void = () => {};
  const onStorage = (e: StorageEvent) => {
    if(e.key !== key || !e.newValue) return;
    try{ fn(JSON.parse(e.newValue).m); }catch(err){ /* not one of ours */ }
  };
  window.addEventListener('storage', onStorage);
  let n = 0;
  return {
    post: msg => {
      try{
        // A nonce, so the same message twice is still a change.
        localStorage.setItem(key, JSON.stringify({m: msg, n: ++n, r: Math.random()}));
        localStorage.removeItem(key);
      }catch(e){ /* storage full or blocked: windows drift until the next sync */ }
    },
    onMessage: f => { fn = f; },
    close: () => window.removeEventListener('storage', onStorage),
  };
}

/** Two transports at once, each message taken from whichever delivers it
    first: for when it can't be known in advance which one works. */
export function bothBus(a: Bus, b: Bus): Bus {
  let fn: (msg: unknown) => void = () => {};
  // Each message carries an id, so whichever way arrives second is dropped.
  const seen = new Set<string>();
  const take = (msg: unknown) => {
    const m = msg as {_id?: string; body?: unknown};
    if(!m || typeof m._id !== 'string') return;
    if(seen.has(m._id)) return;
    seen.add(m._id);
    if(seen.size > 500) seen.delete(seen.values().next().value!);
    fn(m.body);
  };
  a.onMessage(take);
  b.onMessage(take);
  return {
    post: body => { const msg = {_id: Math.random().toString(36).slice(2), body}; a.post(msg); b.post(msg); },
    onMessage: f => { fn = f; },
    close: () => { a.close(); b.close(); },
  };
}

/* ---- extension: the Veo tab and the windows opened from it ---- */

type Port = chrome.runtime.Port;

/** The Veo tab's end: every window's port, each message passed on to the rest. */
export function hubBus(): Bus & { add(port: Port): void; count(): number } {
  const ports = new Set<Port>();
  let fn: (msg: unknown) => void = () => {};
  const send = (p: Port, msg: unknown) => { try{ p.postMessage(msg); }catch(e){ ports.delete(p); } };
  return {
    add(port){
      ports.add(port);
      port.onMessage.addListener(msg => {
        for(const p of ports) if(p !== port) send(p, msg);
        fn(msg);
      });
      port.onDisconnect.addListener(() => { ports.delete(port); });
    },
    count: () => ports.size,
    post: msg => { for(const p of ports) send(p, msg); },
    onMessage: f => { fn = f; },
    close: () => { for(const p of ports) p.disconnect(); ports.clear(); },
  };
}

/** A window's end: one port to the Veo tab. */
export function portBus(port: Port, onClose: () => void): Bus {
  let fn: (msg: unknown) => void = () => {};
  let open = true;
  port.onMessage.addListener(msg => fn(msg));
  port.onDisconnect.addListener(() => { open = false; onClose(); });
  return {
    post: msg => { if(open) try{ port.postMessage(msg); }catch(e){ open = false; } },
    onMessage: f => { fn = f; },
    close: () => { open = false; port.disconnect(); },
  };
}
