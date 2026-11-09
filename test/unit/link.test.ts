/* A session's windows (session/link.ts), linked for real: each window is
   its own copy of the app's modules (as each page is), started by
   startApp and joined over an in-memory transport that, like a
   BroadcastChannel, delivers a copy to every other window a moment later. */

import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Bus } from '../../src/session/bus';
import type { StorageAdapter } from '../../src/persistence';
import type { Role } from '../../src/session/link';

/** One channel: every window on it hears every other's posts. */
function channel(){
  const ends = new Set<{fn: (m: unknown) => void}>();
  return (): Bus => {
    const me = {fn: (_: unknown) => {}};
    ends.add(me);
    return {
      post: m => { const c = structuredClone(m); for(const e of ends) if(e !== me) queueMicrotask(() => e.fn(c)); },
      onMessage: f => { me.fn = f; },
      close: () => { ends.delete(me); },
    };
  };
}

/** An autosave that remembers what it was given. */
const store = (saved: string | null = null) => {
  const s = {saved, saves: 0, load: async () => s.saved, save(json: string){ s.saved = json; s.saves++; }, clear(){ s.saved = null; }};
  return s satisfies StorageAdapter;
};

const settle = async () => { for(let i = 0; i < 6; i++) await new Promise(r => setTimeout(r, 0)); };

/** A window: fresh modules, so its state, session and link are its own. */
async function openWindow(bus: Bus | null, role: Role, opts: {followOnly?: boolean; storage?: ReturnType<typeof store>; lockHeld?: boolean} = {}){
  vi.resetModules();
  await (await import('../../src/sports')).activateSport();
  const app = await import('../../src/app');
  const link = await import('../../src/session/link');
  const {state} = await import('../../src/state');
  const {changed} = await import('../../src/store');
  const tagging = await import('../../src/tagging');
  const video = await import('../../src/session/video');
  const remote = await import('../../src/session/remote-time');
  const storage = opts.storage ?? store();
  const synced = await app.startApp({storage, ...(bus ? {session: {bus, role, lockHeld: opts.lockHeld}} : {}), followOnly: opts.followOnly});
  return {app, link, state, changed, tagging, video, remote, storage, synced};
}
type Win = Awaited<ReturnType<typeof openWindow>>;

let open: Win[] = [];
async function win(...a: Parameters<typeof openWindow>){ const w = await openWindow(...a); open.push(w); return w; }
afterEach(() => { for(const w of open){ w.link.disconnect(); if(w.state.clockTimer) clearInterval(w.state.clockTimer); } open = []; });

/** A host with a match in it, and a follower joined to it. */
async function pair(){
  const net = channel();
  const host = await win(net(), 'host');
  host.state.team = 'Tigers';
  host.tagging.log('tackle', 'made');
  const follower = await win(net(), 'follower', {followOnly: true});
  return {net, host, follower};
}

describe('joining', () => {
  test("a window that opens asks for everything, and the host's match arrives", async () => {
    const {host, follower} = await pair();
    expect(follower.synced).toBe(true);
    expect(follower.link.wasSynced()).toBe(true);
    expect(follower.link.isHost()).toBe(false);
    expect(follower.state.team).toBe('Tigers');
    expect(follower.state.events).toEqual(host.state.events);
    // The session too: this person's undo, and what they tagged.
    expect(follower.state.undo).toEqual(host.state.undo);
    expect(follower.state.myEventIds).toEqual(host.state.myEventIds);
  });

  test('the host is armed to autosave; a follower never is, and never writes its copy', async () => {
    const {host, follower} = await pair();
    expect(host.state.storageArmed).toBe(true);
    expect(follower.state.storageArmed).toBe(false);
    follower.tagging.log('carry');
    await settle();
    expect(follower.storage.saves).toBe(0);
    expect(JSON.parse(host.storage.saved!).events).toHaveLength(2);
  });

  test('the sync is for the window that asked: one already open keeps its own', async () => {
    const {net, host, follower} = await pair();
    host.state.opp = 'Lions'; // not published: only a sync would carry it
    await win(net(), 'follower', {followOnly: true});
    await settle();
    expect(follower.state.opp).toBe('');
  });

  test('syncAll sends the whole match to every window', async () => {
    const {host, follower} = await pair();
    host.state.opp = 'Lions';
    host.link.syncAll();
    await settle();
    expect(follower.state.opp).toBe('Lions');
  });

  test("a window that can only follow doesn't start with no host", async () => {
    const lonely = await win(channel()(), 'follower');
    // Not followOnly: with no host to answer, it becomes the host itself.
    expect(lonely.synced).toBe(false);
    expect(lonely.link.isHost()).toBe(true);
    expect(lonely.link.wasSynced()).toBe(false);
    expect(lonely.state.storageArmed).toBe(true);
  });

  test('no host: requestSync gives up after its wait', async () => {
    const {link} = await win(null, 'host');
    link.connect(channel()(), 'follower');
    expect(await link.requestSync(10)).toBe(false);
    expect(link.wasSynced()).toBe(false);
  });

  test("a follower doesn't overwrite an autosave it hasn't resumed (no sync, no host: nothing armed)", async () => {
    const saved = store(JSON.stringify({events: [{id: 'old1', type: 'tackle', half: 1, time: '01:00'}]}));
    const w = await win(channel()(), 'follower', {storage: saved});
    // The web's resume prompt: a match is still here, and the save waits.
    expect(w.state.resumeText).toMatch(/1 event/);
    expect(w.state.storageArmed).toBe(false);
    w.tagging.setHalf(1);
    await settle();
    expect(JSON.parse(saved.saved!).events[0].id).toBe('old1');
  });
});

describe('changes, both ways', () => {
  test("a follower's tag reaches the host, which saves it", async () => {
    const {host, follower} = await pair();
    const e = follower.tagging.log('carry')!;
    await settle();
    expect(host.state.events.map(x => x.id)).toContain(e.id);
    expect(JSON.parse(host.storage.saved!).events.map((x: {id: string}) => x.id)).toContain(e.id);
  });

  test("the host's patch and removal reach the follower", async () => {
    const {host, follower} = await pair();
    const id = host.state.events[0].id;
    host.tagging.removeEvent(id);
    await settle();
    expect(follower.state.events).toEqual([]);
  });

  test('a malformed op from another window is dropped and changes nothing', async () => {
    const {net, host} = await pair();
    const rogue = net();
    rogue.post({t: 'op', op: {k: 'event', e: {id: '<img onerror>', type: 'tackle', half: 1}}});
    rogue.post({t: 'op', op: null});
    rogue.post({t: 'op'});
    rogue.post('noise');
    rogue.post(null);
    await settle();
    expect(host.state.events).toHaveLength(1);
  });

  test('a match file opened in a follower replaces the match in the host', async () => {
    const {host, follower} = await pair();
    follower.link.publish({k: 'replace', snap: {team: 'From file', events: [{id: 'f1', type: 'carry', half: 2, time: '41:00'}]}});
    await settle();
    expect(host.state.team).toBe('From file');
    expect(host.state.events.map(e => e.id)).toEqual(['f1']);
  });

  test("this person's place goes to every window; a window's own settings don't", async () => {
    const {host, follower} = await pair();
    follower.state.view = 'check';
    follower.state.tab = 'attack';
    follower.changed();
    await settle();
    expect(host.state.view).toBe('check');
    expect(host.state.tab).toBe('defence');
  });

  test("undo in a follower takes back the host's last tag, in both", async () => {
    const {host, follower} = await pair();
    follower.tagging.undoLast();
    await settle();
    expect(follower.state.events).toEqual([]);
    expect(host.state.events).toEqual([]);
    expect(host.state.undo).toEqual([]);
  });
});

describe("a sync crossing a follower's change", () => {
  // The host's sync, sent before the follower's tag reached it, once wiped
  // the tag (and its place in the work) from the follower until the next.
  test("the follower's tag and its pass stay; the host has them too", async () => {
    const {host, follower} = await pair();
    host.link.syncAll();
    follower.tagging.log('carry');
    follower.state.view = 'tag';
    follower.changed();
    await settle();
    expect(follower.state.events.map(e => e.type)).toEqual(['tackle', 'carry']);
    expect(follower.state.view).toBe('tag');
    expect(host.state.events.map(e => e.type)).toEqual(['tackle', 'carry']);
    expect(host.state.view).toBe('tag');
    // Once the host has it, a later sync is taken as it is.
    host.state.view = 'stats';
    host.link.syncAll();
    await settle();
    expect(follower.state.view).toBe('stats');
  });
});

describe('the video and the host', () => {
  test("commands run on the host, whichever window sends them", async () => {
    const {host, follower} = await pair();
    const seek = vi.fn();
    host.link.onCommand('seek', seek);
    follower.link.command('seek', 42);
    host.link.command('seek', 7);
    // A follower doesn't run commands, even one sent to it.
    const local = vi.fn();
    follower.link.onCommand('seek', local);
    await settle();
    expect(seek.mock.calls).toEqual([[7], [42]]);
    expect(local).not.toHaveBeenCalled();
  });

  test('where the video is goes from the host to the followers, and a follower reads it on as it plays', async () => {
    const {host, follower} = await pair();
    const v = {t: 100, at: Date.now(), paused: false, rate: 2, muted: false, duration: 5000, periodStarts: [60, 2700], markers: [], cam: null};
    host.link.postVideo(v);
    await settle();
    expect(follower.video.getVideo()).toEqual(v);
    vi.setSystemTime(Date.now() + 3000);
    const {remoteTime} = follower.remote;
    expect(remoteTime.seconds()).toBe(106);
    expect(remoteTime.playing!()).toBe(true);
    expect(remoteTime.label()).toBe('00:46');
    expect(remoteTime.labelAt!(2760)).toBe('01:00');
    expect(remoteTime.half!()).toBe(1);
  });

  test("a follower's seek moves its own time at once and asks the host; play and pause are the host's", async () => {
    const {host, follower} = await pair();
    const calls: unknown[][] = [];
    for(const c of ['seek', 'play', 'pause']) host.link.onCommand(c, (...a: unknown[]) => calls.push([c, ...a]));
    follower.video.setVideo({t: 0, at: Date.now(), paused: true, rate: 1, muted: false, duration: 100, periodStarts: [], markers: [], cam: null});
    const {remoteTime} = follower.remote;
    remoteTime.seek(-5);
    expect(remoteTime.seconds()).toBe(0);
    remoteTime.seek(30);
    expect(remoteTime.seconds()).toBe(30);
    expect(remoteTime.half!()).toBeNull(); // no half starts: the H1 / H2 buttons
    remoteTime.play!();
    remoteTime.pause!();
    await settle();
    expect(calls).toEqual([['seek', -5], ['seek', 30], ['play'], ['pause']]);
  });

  test('no video yet: the remote time is 0 and not playing', async () => {
    const {follower} = await pair();
    follower.video.setVideo(null);
    expect(follower.remote.remoteTime.seconds()).toBe(0);
    expect(follower.remote.remoteTime.playing!()).toBe(false);
    follower.remote.remoteTime.seek(10);
    expect(follower.video.getVideo()).toBeNull();
  });

  test("the host going tells its followers; a follower going doesn't", async () => {
    const {net, host, follower} = await pair();
    const lost = vi.fn(), hostLost = vi.fn();
    follower.link.onHostLost(lost);
    host.link.onHostLost(hostLost);
    const other = await win(net(), 'follower', {followOnly: true});
    other.link.disconnect();
    await settle();
    expect(lost).not.toHaveBeenCalled();
    host.link.disconnect();
    await settle();
    expect(lost).toHaveBeenCalledOnce();
    expect(hostLost).not.toHaveBeenCalled();
    expect(host.link.linked()).toBe(false);
  });

  test('a window message reaches every window, the sender too', async () => {
    const {host, follower} = await pair();
    const atHost = vi.fn(), atFollower = vi.fn();
    host.link.onWindowMsg(atHost);
    follower.link.onWindowMsg(atFollower);
    follower.link.windowMsg('timeline', 'focus');
    await settle();
    expect(atHost).toHaveBeenCalledWith('timeline', 'focus');
    expect(atFollower).toHaveBeenCalledWith('timeline', 'focus');
  });
});

/* The web build's windows (session/web.ts): without Web Locks, the first
   follower to hear the host go takes over. It keeps the autosave from then
   on only if it had the match from the host (wasSynced): one still
   starting would overwrite the autosave with an empty match. */
describe('taking over from the host (web)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  async function webFollower(start: boolean, storage = store()){
    vi.resetModules();
    await (await import('../../src/sports')).activateSport();
    const web = await import('../../src/session/web');
    const app = await import('../../src/app');
    const link = await import('../../src/session/link');
    const {state} = await import('../../src/state');
    vi.stubGlobal('navigator', {});
    const session = await web.webSession();
    expect(session.role).toBe('follower');
    if(start) await app.startApp({storage, session, followOnly: true});
    else link.connect(session.bus, 'follower');
    const w = {link, state} as unknown as Win;
    open.push(w);
    return w;
  }

  test('a follower that had the match takes over and arms the autosave', async () => {
    const host = await win((await import('../../src/session/bus')).broadcastBus('livetag'), 'host');
    const f = await webFollower(true);
    expect(f.link.wasSynced()).toBe(true);
    expect(f.state.storageArmed).toBe(false);
    host.link.disconnect();
    await settle();
    expect(f.link.isHost()).toBe(true);
    expect(f.state.storageArmed).toBe(true);
  });

  test('one that never had it takes over but leaves the autosave alone', async () => {
    const f = await webFollower(false);
    const bus = (await import('../../src/session/bus')).broadcastBus('livetag');
    bus.post({t: 'bye'});
    await settle();
    bus.close();
    expect(f.link.isHost()).toBe(true);
    expect(f.link.wasSynced()).toBe(false);
    expect(f.state.storageArmed).toBe(false);
  });

  // The old host was still asking whether to resume: taking over armed
  // the autosave and saved the empty match over the one being asked about.
  test('the host still asking about its autosave: the one taking over asks too, and saves nothing', async () => {
    const saved = JSON.stringify({events: [{id: 'savedtag1', type: 'tackle', half: 1, time: '01:00'}], team: 'Saved'});
    const disk = store(saved);
    const host = await win((await import('../../src/session/bus')).broadcastBus('livetag'), 'host', {storage: disk});
    expect(host.state.resumeText).toBeTruthy();
    expect(host.state.storageArmed).toBe(false);
    const f = await webFollower(true, disk);
    host.link.disconnect();
    await settle();
    expect(f.link.isHost()).toBe(true);
    expect(f.state.storageArmed).toBe(false);
    expect(f.state.resumeText).toBeTruthy();
    expect(disk.saved).toBe(saved);
  });
});

describe('a follower by the lock', () => {
  // Its first hello went unheard (the host still starting): it made itself
  // host too, and both autosaved and wrote to the club.
  test('asks again until the host answers, and never makes itself host', async () => {
    const net = channel();
    const following = openWindow(net(), 'follower', {lockHeld: true});
    await new Promise(r => setTimeout(r, 900));
    const host = await win(net(), 'host');
    host.state.team = 'Tigers';
    host.changed();
    const f = await following;
    open.push(f);
    expect(f.synced).toBe(true);
    expect(f.link.isHost()).toBe(false);
    expect(f.state.storageArmed).toBe(false);
  });
});
