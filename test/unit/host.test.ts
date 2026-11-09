/* The host (ext/host.ts mountRecording) on a fake source, as the harness
   mounts it: the video's commands, the video state sent to the windows,
   the source's cues as Trace's halves, its records as the names and
   kick-off, the play follower on each time update, the opening pass and
   the pass keys. The panel is left out (its React tree isn't what's
   tested here); everything else is the host's own code. */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { state } from '../../src/state';
import { command } from '../../src/session/link';
import { changed } from '../../src/store';
import { getVideo } from '../../src/session/video';
import { setTimeSource } from '../../src/clock';
import { setView } from '../../src/ext/passes';
import { veoCue, type VeoMarker } from '../../src/ext/veo';
import { mountRecording, type HostDeps } from '../../src/ext/host';
import type { VideoSource } from '../../src/ext/source';
import { fakePlayer, fakeSource, memoryStorage, nullBus, type FakePlayer } from '../fakeSource';

vi.mock('../../src/ext/ui/Panel', async orig => ({
  ...await orig<typeof import('../../src/ext/ui/Panel')>(),
  mountPanel: () => ({root: null, react: {unmount: () => {}}}),
}));

const HALVES: VeoMarker[] = [{label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300}, {label: 'Half end', seconds: 2460},
  {label: 'Half start', seconds: 2700}, {label: 'Half end', seconds: 5100}];

let p: FakePlayer, stop: (() => void) | null = null;

async function mount(extra: Partial<VideoSource> = {}, deps: Partial<HostDeps> = {}){
  const source = fakeSource(p, extra);
  stop = await mountRecording(source, 'fake', {
    storage: memoryStorage(), bus: nullBus(),
    panel: {el: document.createElement('div'), env: {veo: true}, controls: {hide: () => {}}},
    isCurrent: () => true, ...deps,
  });
  return source;
}
/* Setup fakes only Date: the host's timers too, for the opening pass. */
const fakeTimers = () => { vi.useRealTimers(); vi.useFakeTimers({toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'queueMicrotask']}); };
const flush = async () => { for(let i = 0; i < 5; i++) await Promise.resolve(); };

beforeEach(() => { p = fakePlayer(); });
afterEach(() => { stop?.(); stop = null; setTimeSource(null); vi.useRealTimers(); });

describe('mounting', () => {
  test('a first visit opens on Setup, in Detailed mode', async () => {
    await mount();
    expect(state.view).toBe('setup');
    expect(state.tagMode).toBe('detailed');
  });

  // Nor opens the pad's link: opened before, it was never closed, and its
  // port could later take the pad from the recording on show.
  test('a recording gone while it loaded mounts nothing, and opens no pad link', async () => {
    const pad = vi.fn();
    const r = await mountRecording(fakeSource(p), 'fake', {
      storage: memoryStorage(), bus: nullBus(),
      panel: {el: document.createElement('div'), env: {veo: true}, controls: {hide: () => {}}},
      isCurrent: () => false, pad,
    });
    expect(r).toBeNull();
    expect(pad).not.toHaveBeenCalled();
  });

  test('afterStart runs before the panel', async () => {
    const after = vi.fn();
    await mount({}, {afterStart: after});
    expect(after).toHaveBeenCalledOnce();
  });
});

describe("the video's commands", () => {
  test('seek, play, pause and togglePlay', async () => {
    await mount();
    command('seek', 100);
    expect(p.time()).toBe(100);
    command('play');
    expect(p.paused()).toBe(false);
    command('pause');
    expect(p.paused()).toBe(true);
    command('togglePlay');
    expect(p.paused()).toBe(false);
    command('togglePlay');
    expect(p.paused()).toBe(true);
    command('seek', 'nonsense');
    expect(p.time()).toBe(0);
  });

  // Short of its very end, which ends the video (and Veo's player with it);
  // a seek asked for past it too (the timeline, ⏭), not only +5.
  test('skip and seek stay within the video, short of its end', async () => {
    await mount();
    command('seek', 3);
    command('skip', -5);
    expect(p.time()).toBe(0);
    command('seek', 5398);
    command('skip', 5);
    expect(p.seeks.at(-1)).toBe(5399.75);
    command('skip', 'x');
    expect(p.time()).toBe(5399.75);
    command('seek', 6000);
    expect(p.time()).toBe(5399.75);
  });

  test("a rate is snapped to the nearest the player has", async () => {
    await mount();
    command('rate', 2.2);
    expect(p.rate()).toBe(2);
    command('rate', 4.1);
    expect(p.rate()).toBe(5);
    command('rate', 1.3);
    expect(p.rate()).toBe(1.5);
    command('rate', 'fast');
    expect(p.rate()).toBe(1);
    expect(getVideo()!.rate).toBe(1);
  });

  test('toggleMute', async () => {
    await mount();
    command('toggleMute');
    expect(p.muted()).toBe(true);
    command('toggleMute');
    expect(p.muted()).toBe(false);
  });

  test("the camera's commands do nothing on a source without one", async () => {
    await mount();
    for(const c of ['togglePlace', 'toggleLines', 'toggleZoneLines', 'calibrate', 'toggleAttack']) expect(() => command(c)).not.toThrow();
  });

  test("nextVeoEvent: on to 3 s before the next cue, playing; back skips the one just jumped to", async () => {
    await mount({cues: () => HALVES.map(veoCue)});
    command('nextVeoEvent', 1);
    expect(p.time()).toBe(57);
    expect(p.paused()).toBe(false);
    command('nextVeoEvent', 1);
    expect(p.time()).toBe(300);    // the lineout, 3 s delay on, less 3 s
    command('nextVeoEvent', -1);
    expect(p.time()).toBe(57);
  });

  test('nextVeoEvent with nothing there says so', async () => {
    await mount({cues: () => []});
    command('nextVeoEvent', -1);
    expect(p.seeks).toEqual([]);
    expect(state.msg.track?.text).toMatch(/No Fake events before here/);
  });
});

describe('what the windows see of the video', () => {
  test('its time, state and what the source offers', async () => {
    await mount({cues: () => HALVES.map(veoCue)});
    const v = getVideo()!;
    expect(v).toMatchObject({t: 0, paused: true, rate: 1, muted: false, duration: 5400, status: 'ready', noCam: true, cam: null,
      source: {name: 'Fake', cues: true, camera: false, rates: [1, 1.5, 2, 3, 5]}});
    expect(v.periodStarts).toEqual([60, 2700]);
    expect(v.markers.map(m => m.label)).toEqual(HALVES.map(m => m.label));
  });

  test('sent again on every change of the player', async () => {
    await mount();
    p.play();
    expect(getVideo()!.paused).toBe(false);
    p.advance(12);
    expect(getVideo()!.t).toBe(12);
  });

  test('the score, when the source knows it', async () => {
    await mount({info: async () => ({score: {us: 12, them: 7}})});
    await flush();
    expect(getVideo()!.source?.score).toEqual({us: 12, them: 7});
  });
});

describe("the source's cues", () => {
  test("its half starts and ends are Trace's halves, and the half follows the video", async () => {
    await mount({cues: () => HALVES.map(veoCue)});
    expect(state.external.filter(m => m.kind === 'period').map(m => [m.value, m.half, m.t])).toEqual([
      ['start', 1, 60], ['end', 1, 2463], ['start', 2, 2700], ['end', 2, 5103]]);
    setView('track');
    command('seek', 3000);
    expect(state.currentHalf).toBe(2);
    command('seek', 100);
    expect(state.currentHalf).toBe(1);
  });

  test('one dismissed stays out', async () => {
    await mount({cues: () => HALVES.map(veoCue)});
    const id = state.external.find(m => m.kind === 'period' && m.half === 2 && m.value === 'end')!.id;
    state.dismissed = [id];
    changed();
    await flush();
    expect(state.external.some(m => m.id === id)).toBe(false);
  });

  test("Veo's lineout is suggested as an event once its cues are read", async () => {
    await mount({cues: () => HALVES.map(veoCue)});
    command('seek', 1);
    expect(state.events.filter(e => e.type === 'lineout' && e.by === 'veo').map(e => e.videoTime)).toEqual([303]);
  });

  test('cleaning up takes them away', async () => {
    await mount({cues: () => HALVES.map(veoCue)});
    stop!(); stop = null;
    expect(state.external).toEqual([]);
  });
});

describe('the play follower, on each time update', () => {
  test("Trace's Game moves on from before kick-off", async () => {
    await mount({cues: () => HALVES.map(veoCue)});
    setView('track');
    p.play();
    p.advance(0.5); p.advance(0.5);
    expect(p.time()).toBe(58);
  });

  test('a discrete pass pauses at the end of the open clip', async () => {
    await mount({cues: () => HALVES.map(veoCue)});
    setView('review');
    const lo = state.events.find(e => e.type === 'lineout')!;
    state.clip = lo.id;
    command('seek', 300);
    p.play();
    for(let i = 0; i < 20 && !p.paused(); i++) p.advance(0.5);
    expect(p.paused()).toBe(true);
    expect(state.clip).toBeNull();
  });
});

describe("the source's records", () => {
  test('the names, and the date and kick-off from the recording\'s start plus H1\'s', async () => {
    const from = new Date(2026, 10, 8, 10, 0).getTime();
    await mount({cues: () => HALVES.map(veoCue), info: async () => ({teams: ['Ours XV', 'Theirs'], recordedFrom: from})});
    await flush();
    expect([state.team, state.opp]).toEqual(['Ours XV', 'Theirs']);
    expect(state.date).toBe('2026-11-08');
    expect(state.time).toBe('10:01');
  });

  test('a time typed by hand is kept', async () => {
    const from = new Date(2026, 10, 8, 10, 0).getTime();
    let ready!: () => void;
    const gate = new Promise<void>(r => { ready = r; });
    await mount({cues: () => HALVES.map(veoCue), info: async () => { await gate; return {recordedFrom: from}; }});
    state.time = '14:30';
    ready();
    await flush();
    expect(state.time).toBe('14:30');
    expect(state.date).toBe('2026-11-08');
  });
});

describe('the opening pass', () => {
  test("Setup done, with Veo's half markers still to confirm: Confirm, on the first", async () => {
    fakeTimers();
    await mount({cues: () => HALVES.map(veoCue), info: async () => ({teams: ['Ours', 'Theirs'], recordedFrom: Date.now()})});
    await flush();
    await vi.advanceTimersByTimeAsync(600);
    expect(state.view).toBe('confirm');
    expect(state.confirmId).toMatch(/^veo-half-/);
  });

  test('Setup not done (no names): stays on Setup', async () => {
    fakeTimers();
    await mount({cues: () => HALVES.map(veoCue)});
    await vi.advanceTimersByTimeAsync(600);
    expect(state.view).toBe('setup');
  });

  test('a pass picked meanwhile stands', async () => {
    fakeTimers();
    await mount({cues: () => HALVES.map(veoCue), info: async () => ({teams: ['Ours', 'Theirs'], recordedFrom: Date.now()})});
    setView('tag');
    await flush();
    await vi.advanceTimersByTimeAsync(600);
    expect(state.view).toBe('tag');
  });

  // A first visit opens on Setup: a click on Setup itself is a pick too,
  // and once taken back for Confirm a moment later.
  test('the pass on show, picked again, stands', async () => {
    fakeTimers();
    await mount({cues: () => HALVES.map(veoCue), info: async () => ({teams: ['Ours', 'Theirs'], recordedFrom: Date.now()})});
    const shown = state.view;
    setView(shown);
    await flush();
    await vi.advanceTimersByTimeAsync(600);
    expect(state.view).toBe(shown);
  });
});

describe('the pass keys', () => {
  const key = (k: string, more: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true, ...more});
    document.body.dispatchEvent(e);
    return e;
  };

  test('Space plays and pauses on Trace, caught before the page sees it', async () => {
    await mount();
    setView('track');
    const e = key(' ');
    expect(p.paused()).toBe(false);
    expect(e.defaultPrevented).toBe(true);
    key(' ');
    expect(p.paused()).toBe(true);
  });

  test('with Ctrl, Cmd or Alt it is the page\'s', async () => {
    await mount();
    setView('track');
    const e = key(' ', {ctrlKey: true});
    expect(p.paused()).toBe(true);
    expect(e.defaultPrevented).toBe(false);
  });

  test('cleaning up stops taking them', async () => {
    await mount();
    setView('track');
    stop!(); stop = null;
    key(' ');
    expect(p.paused()).toBe(true);
  });
});
