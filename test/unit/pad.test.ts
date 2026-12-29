/* The pad: what each pass puts on its fifteen keys (padKeys in
   ext/passes.ts), the input devices they go on (ext/devices.ts) and the
   host's side of the link (ext/pad.ts startPad),
   over a fake PadLink that records what's drawn and presses keys.
   Our key list is row by row and the pad shows it bottom to top, so in
   the user's numbering (1–5 top, 6–10 middle, 11–15 bottom) key 11 is our
   index 0, key 6 index 5 and key 1 index 10. */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { state } from '../../src/state';
import { startApp } from '../../src/app';
import { setTimeSource } from '../../src/clock';
import { playerTime } from '../../src/ext/cues';
import { closeAdd, openAdd, padKeys, setView, type PadKey } from '../../src/ext/passes';
import { startPad } from '../../src/ext/pad';
import { DEVICES, gridDevice } from '../../src/ext/devices';
import type { FromPad, PadLink, ToPad } from '../../src/padLink';
import type { TrackMark } from '../../src/types';
import { setVideo, type VideoState } from '../../src/session/video';
import { fakePlayer, memoryStorage, type FakePlayer } from '../fakeSource';

/** The user's key number → our index. */
const KEY = (k: number) => k >= 11 ? k - 11 : k >= 6 ? k - 1 : k + 9;
const ids = (ks: PadKey[]) => ks.map(k => k?.id ?? null);
const at = (ks: PadKey[], k: number) => ks[KEY(k)];
const mark = (kind: TrackMark['kind'], value: string, t: number, more: Partial<TrackMark> = {}): TrackMark =>
  ({id: kind+t, kind, value, t, half: 1, time: '', ...more});

/* What the windows know of the video: the host's postVideo, here by hand. */
const playing = (on: boolean) => setVideo({t: p.time(), at: Date.now(), paused: !on, rate: 1, muted: false, duration: 5400, status: 'ready', periodStarts: [], markers: [], cam: null} satisfies VideoState);

let p: FakePlayer;
beforeEach(async () => {
  p = fakePlayer();
  await startApp({timeSource: playerTime(() => p), storage: memoryStorage()});
  state.storageArmed = true;
});
afterEach(() => { setTimeSource(null); setVideo(null); });

describe('padKeys', () => {
  test('KEY: the user\'s numbering', () => {
    expect([1, 5, 6, 10, 11, 15].map(KEY)).toEqual([10, 14, 5, 9, 0, 4]);
  });

  test('Setup and Report have no pad', () => {
    expect(padKeys('setup')).toEqual([]);
    expect(padKeys('stats')).toEqual([]);
  });

  test("a continuous pass's top row: ‹ Prev, −5 s, Play / Pause, +5 s, Next ›", () => {
    for(const v of ['track', 'tag'] as const){
      setView(v);
      const ks = padKeys(v);
      expect(ks).toHaveLength(15);
      expect([1, 2, 3, 4, 5].map(k => at(ks, k)?.label)).toEqual(['‹ Prev', '−5 s', 'Play', '+5 s', 'Next ›']);
    }
  });

  test('Play / Pause follows the video as the host told it, lit while playing', () => {
    setView('tag');
    playing(true);
    expect(at(padKeys('tag'), 3)).toMatchObject({label: 'Pause', on: true});
    playing(false);
    expect(at(padKeys('tag'), 3)).toMatchObject({label: 'Play', on: false});
  });

  test("Tag: Tackle 6, Missed tackle 11, Pass 10, Kick 15, and open play only", () => {
    setView('tag');
    const ks = padKeys('tag');
    expect([6, 11, 10, 15].map(k => at(ks, k)?.label)).toEqual(['Tackle', 'Missed tackle', 'Pass', 'Kick']);
    // What makes the ball dead or restarts it is behind More…, not on the pad.
    for(const id of ['penalty', 'lineout', 'scrum', 'try', 'goalKick:conversion']) expect(ids(ks)).not.toContain(id);
  });

  test("Trace, dead before kick-off: the zones as the video shows them, Clock at 15, Blue / Red / Restart, Kick at 10", () => {
    setView('track');
    const ks = padKeys('track');
    // No attack direction set: our end first.
    expect([11, 12, 13, 14].map(k => at(ks, k)?.label)).toEqual(['Red 22', 'Red half', 'Blue half', 'Blue 22']);
    expect(at(ks, 15)?.id).toBe('clock');
    expect([6, 7, 8].map(k => at(ks, k)?.id)).toEqual(['poss-us', 'poss-opp', 'restart']);
    expect(at(ks, 9)).toBeNull();
    expect(at(ks, 10)?.id).toBe('kick');
  });

  test('Trace, the ball live: Ball dead at 15, None at 8, Advantage at 10; the ball\'s zone and side lit', () => {
    state.marks = [mark('period', 'start', 60), mark('zone', 'oppHalf', 70, {poss: 'us'})];
    p.seek(80);
    setView('track');
    const ks = padKeys('track');
    expect(at(ks, 15)?.id).toBe('dead');
    expect(at(ks, 8)?.id).toBe('poss-none');
    expect(at(ks, 10)?.id).toBe('advantage');
    expect(ks.filter(k => k?.on).map(k => k!.id)).toEqual(['zone-oppHalf', 'poss-us']);
  });

  test('Trace: attacking left in H1, their end comes first', () => {
    state.camera = {...state.camera, attack: 'left'};
    setView('track');
    expect([11, 12, 13, 14].map(k => at(padKeys('track'), k)?.label)).toEqual(['Blue 22', 'Blue half', 'Red half', 'Red 22']);
  });

  test('Trace: a location pressed after a dead ball is held, pausing, until whose ball comes', () => {
    state.marks = [mark('period', 'start', 60)];
    p.seek(80);
    p.play();
    playing(true);
    setView('track');
    at(padKeys('track'), 13)!.run!();       // Blue half
    expect(state.tracePick).toMatchObject({zone: 'oppHalf'});
    expect(p.paused()).toBe(true);
    at(padKeys('track'), 6)!.run!();        // Blue: our ball
    expect(state.tracePick).toBeNull();
    expect(state.marks.filter(m => m.kind === 'zone').map(m => [m.value, m.poss])).toEqual([['oppHalf', 'us']]);
    expect(p.paused()).toBe(false);
  });

  test("a discrete pass's top row: ‹ Prev, Play, Next ›, Esc, Enter", () => {
    state.events = [{id: 'lo', type: 'lineout', half: 1, time: '', videoTime: 300, by: 'veo', auto: {from: 'veo-lineout-3000'}}];
    setView('confirm');
    state.confirmId = 'lo';
    const ks = padKeys('confirm');
    expect([1, 2, 3].map(k => at(ks, k)?.label)).toEqual(['‹ Prev', 'Play', 'Next ›']);
    expect(at(ks, 4)?.id).toBe('reject');
    expect(at(ks, 5)?.id).toBe('accept');
    // The open item's choices on our first two rows: a toggle for Thrown by.
    expect(ks.slice(0, 10).some(k => k?.id === 'toggle-throw')).toBe(true);
  });

  test('a discrete pass with nothing open: its add buttons and big tags, Esc and Enter blank', () => {
    setView('confirm');
    state.confirmId = null;
    const ks = padKeys('confirm');
    expect(ids(ks.slice(0, 5))).toEqual(['half', 'lineout', 'scrum', 'try', 'goalKick:conversion']);
    expect(at(ks, 4)).toBeNull();
  });

  test("the Add event pop-up: its buttons, Cancel where Esc is; then the pass's own again", () => {
    setView('confirm');
    openAdd();
    const ks = padKeys('confirm');
    expect(at(ks, 4)?.label).toBe('Cancel');
    expect([1, 2, 3, 5].map(k => at(ks, k))).toEqual([null, null, null, null]);
    expect(at(ks, 10)?.id).toBe('more');   // more than ten: More › pages
    closeAdd();
    expect(at(padKeys('confirm'), 1)?.label).toBe('‹ Prev');
  });
});

/* happy-dom has no OffscreenCanvas: a stand-in that draws nothing and
   gives a PNG of one byte, so what's sent can be checked by slot. */
class FakeCanvas {
  constructor(public width: number, public height: number){}
  getContext(){
    return new Proxy({measureText: () => ({width: 40}), setLineDash: () => {}}, {
      get: (o, k) => k in o ? (o as Record<string | symbol, unknown>)[k] : () => {},
      set: () => true,
    });
  }
  async convertToBlob(){ return new Blob([new Uint8Array([1])], {type: 'image/png'}); }
}

function fakeLink(){
  const sent: ToPad[] = [];
  let fn: (m: FromPad) => void = () => {};
  const link: PadLink = {send: m => { sent.push(m); }, onMessage: f => { fn = f; }, close: vi.fn()};
  return {link, sent, from: (m: FromPad) => fn(m)};
}
const drawn = (sent: ToPad[]) => sent.flatMap(m => m.t === 'keys' ? Object.keys(m.keys).map(Number) : []).sort((a, b) => a - b);
const settle = () => new Promise(r => setTimeout(r, 0));

describe('startPad', () => {
  beforeEach(() => { vi.stubGlobal('OffscreenCanvas', FakeCanvas); });
  afterEach(() => { vi.unstubAllGlobals(); });

  test('nothing is drawn until a pad says it is there; then every key', async () => {
    setView('tag');
    const {link, sent, from} = fakeLink();
    const stop = startPad(link);
    await settle();
    expect(sent).toEqual([]);
    from({t: 'pad', columns: 5, rows: 3});
    await settle();
    expect(drawn(sent)).toEqual([...Array(15).keys()]);
    expect(String((sent[0] as {keys: Record<number, string>}).keys[0])).toMatch(/^data:image\/png;base64,/);
    stop();
    expect(link.close).toHaveBeenCalled();
  });

  test('only keys that changed are drawn again', async () => {
    vi.useRealTimers();
    setView('tag');
    const {link, sent, from} = fakeLink();
    const stop = startPad(link);
    from({t: 'pad', columns: 5, rows: 3});
    await settle();
    sent.length = 0;
    setView('track');
    await new Promise(r => setTimeout(r, 150));
    // The video's row (the pad's top: our 10–14) is the same on both.
    const d = drawn(sent);
    expect(d.length).toBeGreaterThan(0);
    expect(d.some(i => i >= 10)).toBe(false);
    stop();
  });

  test('a key pressed runs its button', async () => {
    setView('tag');
    p.seek(100);
    const {link, from} = fakeLink();
    const stop = startPad(link);
    from({t: 'pad', columns: 5, rows: 3});
    from({t: 'press', slot: KEY(6)});
    expect(state.events.map(e => e.type)).toEqual(['tackle']);
    stop();
  });

  test('a narrower pad gets our first columns, its slots mapped to ours', async () => {
    setView('tag');
    p.seek(100);
    const {link, sent, from} = fakeLink();
    const stop = startPad(link);
    from({t: 'pad', columns: 3, rows: 3});
    await settle();
    expect(drawn(sent)).toEqual([...Array(9).keys()]);
    // Its slot 3 is our row 1, column 0: index 5, Tackle.
    from({t: 'press', slot: 3});
    expect(state.events.map(e => e.type)).toEqual(['tackle']);
    stop();
  });

  test('a press with the pad gone, or on a blank key, does nothing', async () => {
    setView('confirm');
    const {link, from} = fakeLink();
    const stop = startPad(link);
    from({t: 'press', slot: 0});
    from({t: 'pad', columns: 5, rows: 3});
    from({t: 'down'});
    from({t: 'press', slot: 0});
    expect(state.marks.filter(m => m.kind === 'period')).toEqual([]);
    from({t: 'pad', columns: 5, rows: 3});
    from({t: 'press', slot: KEY(4)});        // Esc, blank with nothing open
    expect(state.events).toEqual([]);
    stop();
  });
});

describe('input devices', () => {
  test('a grid: our keys from its top-left, cut to its size', () => {
    const wide = gridDevice(8, 4);
    expect([0, 4, 5, 14].map(i => wide.slotOf(i))).toEqual([0, 4, 8, 20]);
    expect([0, 5, 8, 20, 24].map(s => wide.keyAt(s))).toEqual([0, null, 5, 14, null]);
    const short = gridDevice(5, 2);
    expect(short.slotOf(9)).toBe(9);
    expect(short.slotOf(10)).toBeNull();     // the video's row: no third row
    expect(short.keyAt(10)).toBeNull();
  });

  test('a device that shows nothing gets nothing sent, and its presses still run', async () => {
    DEVICES.pedal = () => ({slotOf: i => i === 5 ? 0 : null, keyAt: s => s === 0 ? 5 : null});
    try {
      setView('tag');
      p.seek(100);
      const {link, sent, from} = fakeLink();
      const stop = startPad(link);
      from({t: 'pad', kind: 'pedal', columns: 1, rows: 1});
      await settle();
      expect(sent).toEqual([]);
      from({t: 'press', slot: 0});           // our key 5: Tackle
      expect(state.events.map(e => e.type)).toEqual(['tackle']);
      stop();
    } finally { delete DEVICES.pedal; }
  });

  test('a kind this build doesn\'t know: nothing drawn, presses ignored', async () => {
    setView('tag');
    p.seek(100);
    const {link, sent, from} = fakeLink();
    const stop = startPad(link);
    from({t: 'pad', kind: 'mystery', columns: 5, rows: 3});
    await settle();
    from({t: 'press', slot: KEY(6)});
    expect(sent).toEqual([]);
    expect(state.events).toEqual([]);
    stop();
  });
});
