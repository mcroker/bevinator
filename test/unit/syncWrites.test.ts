/* The match doc's typed fields (team names, summary, observations) are
   written a moment after the last key (sync.ts writeLater). A match-doc
   snapshot in that moment, or before the write landed, once put the old
   value back, and the timer then wrote the old value: typed text lost,
   always so when typing in a detached window. And leaving a match with a
   write still to go wrote it into the next match opened. Firestore is
   stood in for at its edge. */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const fire = vi.hoisted(() => {
  const subs = new Map<string, (s: unknown) => void>();
  const writes: {path: string; f: Record<string, unknown>; done: () => void}[] = [];
  return {subs, writes};
});
vi.mock('firebase/firestore', async orig => ({
  ...await orig<typeof import('firebase/firestore')>(),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  getDoc: async () => ({exists: () => true}),
  getDocs: async () => ({docs: []}),
  onSnapshot: (ref: string, _o: unknown, cb: (s: unknown) => void) => { fire.subs.set(ref, cb); return () => fire.subs.delete(ref); },
  updateDoc: (path: string, f: Record<string, unknown>) => new Promise<void>(done => fire.writes.push({path, f, done})),
  setDoc: async () => {},
  writeBatch: () => ({set() {}, delete() {}, update() {}, commit: async () => {}}),
}));
vi.mock('../../src/sync/firebase', () => ({firestore: async () => ({})}));

import type * as Sync from '../../src/sync/sync';
import type { state as State } from '../../src/state';

// The setup loads the app first: fresh modules, so sync.ts gets the stand-ins.
let sync: typeof Sync, state: typeof State;
beforeEach(async () => {
  vi.resetModules();
  await (await import('../../src/sports')).activateSport();
  sync = await import('../../src/sync/sync');
  ({state} = await import('../../src/state'));
});

const meta = {fromCache: false, hasPendingWrites: false};
/** The match doc as the server sends it. */
const docSnap = (id: string, d: Record<string, unknown>) =>
  fire.subs.get('matches/'+id)!({metadata: meta, exists: () => true, data: () => d});

// The setup fakes only Date: let go first, then fake the timers too.
beforeEach(() => { vi.useRealTimers(); vi.useFakeTimers(); fire.writes.length = 0; });
afterEach(() => { sync.stopSharing(); vi.useRealTimers(); });

describe("the match doc's typed fields", () => {
  test('a snapshot while a name is still to write, or landing, leaves the typed name', async () => {
    await sync.joinSharing('match-one-1234');
    docSnap('match-one-1234', {team: 'Old'});
    expect(state.team).toBe('Old');
    // Typed (in any window of the session: its op reaches the host).
    state.team = 'New';
    sync.forwardOp({k: 'match', f: {team: 'New'}});
    docSnap('match-one-1234', {team: 'Old'});
    expect(state.team).toBe('New');
    vi.advanceTimersByTime(400);
    const w = fire.writes.find(x => 'team' in x.f)!;
    expect(w.f.team).toBe('New');
    // Written, not yet landed: the server's older copy still doesn't win.
    docSnap('match-one-1234', {team: 'Old'});
    expect(state.team).toBe('New');
    w.done();
    await vi.runAllTimersAsync();
    // Landed: what the server says now is someone else's change.
    docSnap('match-one-1234', {team: 'Theirs'});
    expect(state.team).toBe('Theirs');
  });

  test('leaving a match writes what was still to go to it, and nothing to the next', async () => {
    await sync.joinSharing('match-one-1234');
    docSnap('match-one-1234', {});
    state.summary = 'A good half';
    sync.forwardOp({k: 'match', f: {summary: 'A good half'}});
    sync.stopSharing();
    expect(fire.writes.filter(x => 'summary' in x.f).map(x => [x.path, x.f.summary])).toEqual([['matches/match-one-1234', 'A good half']]);
    await sync.joinSharing('match-two-1234');
    vi.advanceTimersByTime(1000);
    expect(fire.writes.filter(x => x.path === 'matches/match-two-1234')).toEqual([]);
  });

  /* The extension's cache is in memory: a tab closed offline took its
     queued writes with it, and the autosave said it was a copy of the
     club match, so reopened it joined without them and they were lost. */
  test('the autosave says when some of it had not reached the club', async () => {
    const saved: string[] = [];
    (await import('../../src/persistence')).setStorage({load: async () => null, save: j => { saved.push(j); }, clear() {}});
    await sync.joinSharing('match-one-1234');
    state.storageArmed = true;
    const qs = (pending: boolean) => ({metadata: {fromCache: true, hasPendingWrites: pending}, docs: [], docChanges: () => []});
    // Reached the server once, then the signal went.
    fire.subs.get('matches/match-one-1234/events')!({metadata: meta, docs: [], docChanges: () => []});
    fire.subs.get('matches/match-one-1234/events')!(qs(true));
    expect(sync.unsentWrites()).toBe(true);
    (await import('../../src/store')).changed();
    await vi.runAllTimersAsync();
    expect(JSON.parse(saved.at(-1)!)).toMatchObject({matchId: 'match-one-1234', unsent: true});
    fire.subs.get('matches/match-one-1234/events')!(qs(false));
    expect(sync.unsentWrites()).toBe(false);
    (await import('../../src/store')).changed();
    await vi.runAllTimersAsync();
    expect(JSON.parse(saved.at(-1)!).unsent).toBeUndefined();
  });
});
