/* The session's transports (session/bus.ts): every message to every other
   window, never back to the one that sent it. */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { bothBus, broadcastBus, hubBus, portBus, storageBus, type Bus } from '../../src/session/bus';

const tick = () => new Promise(r => setTimeout(r, 0));

describe('BroadcastChannel', () => {
  test("one window's message reaches the others of the same name only", async () => {
    const a = broadcastBus('m1'), b = broadcastBus('m1'), other = broadcastBus('m2');
    const got: unknown[] = [], gotA: unknown[] = [], gotOther: unknown[] = [];
    b.onMessage(m => got.push(m));
    a.onMessage(m => gotA.push(m));
    other.onMessage(m => gotOther.push(m));
    a.post({t: 'hello'});
    await tick(); await tick();
    expect(got).toEqual([{t: 'hello'}]);
    expect(gotA).toEqual([]);
    expect(gotOther).toEqual([]);
    a.close(); b.close(); other.close();
  });

  test('without BroadcastChannel (a file:// page) it is the storage bus', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const set = vi.spyOn(localStorage, 'setItem');
    try{
      broadcastBus('m1').post({t: 'x'});
      expect(set).toHaveBeenCalledWith('livetag-bus:m1', expect.any(String));
    } finally { vi.unstubAllGlobals(); set.mockRestore(); }
  });
});

describe('storage bus', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  /* The storage event only reaches other windows, so another window's
     write is played here by hand. */
  const write = (key: string, newValue: string | null) => window.dispatchEvent(new StorageEvent('storage', {key, newValue}));

  test('a message is one write, removed straight away, and a repeat is still a change', () => {
    const set = vi.spyOn(localStorage, 'setItem'), del = vi.spyOn(localStorage, 'removeItem');
    const bus = storageBus('m1');
    bus.post({t: 'op'});
    bus.post({t: 'op'});
    expect(set).toHaveBeenCalledTimes(2);
    expect(set.mock.calls[0][1]).not.toBe(set.mock.calls[1][1]);
    expect(JSON.parse(set.mock.calls[0][1]).m).toEqual({t: 'op'});
    expect(del).toHaveBeenCalledWith('livetag-bus:m1');
    expect(localStorage.getItem('livetag-bus:m1')).toBeNull();
    bus.close();
  });

  test("another window's write is a message; its removal, other keys and rubbish aren't", () => {
    const bus = storageBus('m1');
    const got: unknown[] = [];
    bus.onMessage(m => got.push(m));
    write('livetag-bus:m1', JSON.stringify({m: {t: 'op'}, n: 1}));
    write('livetag-bus:m1', null);
    write('livetag-bus:m2', JSON.stringify({m: {t: 'other'}}));
    write('livetag-bus:m1', '{not json');
    expect(got).toEqual([{t: 'op'}]);
    bus.close();
    write('livetag-bus:m1', JSON.stringify({m: {t: 'after'}}));
    expect(got).toHaveLength(1);
  });

  test('storage full or blocked: the post is lost quietly', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceeded'); });
    expect(() => storageBus('m1').post({t: 'op'})).not.toThrow();
  });
});

/** A transport by hand: what's posted, and a way to deliver to it. */
function fakeBus(){
  let fn: (m: unknown) => void = () => {};
  const sent: unknown[] = [];
  const bus: Bus & {deliver(m: unknown): void; sent: unknown[]; closed: boolean} = {
    sent, closed: false,
    post: m => { sent.push(m); },
    onMessage: f => { fn = f; },
    close(){ this.closed = true; },
    deliver: m => fn(m),
  };
  return bus;
}

describe('both transports at once', () => {
  test('a message goes out both ways under one id, and is taken once, from whichever comes first', () => {
    const a = fakeBus(), b = fakeBus();
    const both = bothBus(a, b);
    const got: unknown[] = [];
    both.onMessage(m => got.push(m));
    both.post({t: 'op'});
    expect(a.sent).toEqual(b.sent);
    const msg = a.sent[0] as {_id: string; body: unknown};
    expect(msg.body).toEqual({t: 'op'});
    b.deliver(msg);
    a.deliver(msg);
    expect(got).toEqual([{t: 'op'}]);
  });

  test("a message without an id isn't one of its own", () => {
    const a = fakeBus(), b = fakeBus();
    const both = bothBus(a, b);
    const got: unknown[] = [];
    both.onMessage(m => got.push(m));
    a.deliver({t: 'op'});
    a.deliver(null);
    a.deliver({_id: 7, body: 1});
    expect(got).toEqual([]);
  });

  test('it remembers only the last 500 ids', () => {
    const a = fakeBus(), b = fakeBus();
    const both = bothBus(a, b);
    let n = 0;
    both.onMessage(() => n++);
    for(let i = 0; i <= 500; i++) a.deliver({_id: 'id'+i, body: i});
    expect(n).toBe(501);
    // The first has been forgotten, so it's taken again; the latest isn't.
    a.deliver({_id: 'id0', body: 0});
    a.deliver({_id: 'id500', body: 500});
    expect(n).toBe(502);
  });

  test('closing closes both', () => {
    const a = fakeBus(), b = fakeBus();
    bothBus(a, b).close();
    expect(a.closed && b.closed).toBe(true);
  });
});

/** chrome.runtime.Port, as far as the buses use it: two ends joined. */
function portPair(){
  type End = {
    msg: ((m: unknown) => void)[]; gone: (() => void)[];
    postMessage(m: unknown): void; disconnect(): void;
    onMessage: {addListener(f: (m: unknown) => void): void};
    onDisconnect: {addListener(f: () => void): void};
    broken?: boolean;
  };
  const end = (): End => {
    const e: End = {
      msg: [], gone: [],
      postMessage(m){ if(e.broken) throw new Error('disconnected'); other(e).msg.forEach(f => f(structuredClone(m))); },
      disconnect(){ other(e).gone.forEach(f => f()); },
      onMessage: {addListener: f => { e.msg.push(f); }},
      onDisconnect: {addListener: f => { e.gone.push(f); }},
    };
    return e;
  };
  const tab = end(), win = end();
  const other = (e: End) => e === tab ? win : tab;
  return {tab: tab as unknown as chrome.runtime.Port & End, win: win as unknown as chrome.runtime.Port & End};
}

describe("the extension's hub and its windows", () => {
  test("a window's message reaches the tab and every other window, not itself", () => {
    const hub = hubBus();
    const p1 = portPair(), p2 = portPair();
    hub.add(p1.tab); hub.add(p2.tab);
    const w1 = portBus(p1.win, () => {}), w2 = portBus(p2.win, () => {});
    const atHub: unknown[] = [], at1: unknown[] = [], at2: unknown[] = [];
    hub.onMessage(m => atHub.push(m));
    w1.onMessage(m => at1.push(m));
    w2.onMessage(m => at2.push(m));
    w1.post({t: 'op'});
    expect(atHub).toEqual([{t: 'op'}]);
    expect(at2).toEqual([{t: 'op'}]);
    expect(at1).toEqual([]);
    hub.post({t: 'video'});
    expect(at1).toEqual([{t: 'video'}]);
    expect(at2).toEqual([{t: 'op'}, {t: 'video'}]);
    expect(hub.count()).toBe(2);
  });

  test('a window that goes is dropped, and is told when the tab goes', () => {
    const hub = hubBus();
    const p1 = portPair(), p2 = portPair();
    hub.add(p1.tab); hub.add(p2.tab);
    const lost = vi.fn();
    portBus(p2.win, lost);
    p1.win.disconnect();
    expect(hub.count()).toBe(1);
    hub.close();
    expect(lost).toHaveBeenCalledOnce();
    expect(hub.count()).toBe(0);
  });

  test("a port that throws is dropped by the hub; a window's closed port posts nothing", () => {
    const hub = hubBus();
    const p = portPair();
    hub.add(p.tab);
    p.tab.broken = true;
    hub.post({t: 'video'});
    expect(hub.count()).toBe(0);

    const q = portPair();
    const w = portBus(q.win, () => {});
    const got: unknown[] = [];
    q.tab.onMessage.addListener(m => got.push(m));
    q.win.broken = true;
    w.post({t: 'a'});
    q.win.broken = false;
    w.post({t: 'b'});
    expect(got).toEqual([]);
  });
});
