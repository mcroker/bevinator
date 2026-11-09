/* Usage counts (usage.ts): how often each action is used, by mouse, key
   and pad, per pass, sent by the host to this person's day on Firestore.
   Firestore and the sign-in are stood in for at their edge. */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const fire = vi.hoisted(() => ({setDoc: vi.fn(async (..._: unknown[]) => {}), email: ''}));
vi.mock('firebase/firestore', async orig => ({
  ...await orig<typeof import('firebase/firestore')>(),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  increment: (n: number) => ({inc: n}),
  setDoc: fire.setDoc,
}));
vi.mock('../../src/sync/firebase', () => ({firestore: async () => ({})}));
vi.mock('../../src/sync/account', async orig => ({
  ...await orig<typeof import('../../src/sync/account')>(),
  currentAccount: () => ({status: fire.email ? 'in' : 'out', email: fire.email, error: ''}),
}));

/** Fresh modules each test: the tally and its timer are the page's. */
async function load(role: 'host' | 'follower' = 'host'){
  vi.resetModules();
  const usage = await import('../../src/usage');
  const link = await import('../../src/session/link');
  const keys = await import('../../src/keys');
  const {state} = await import('../../src/state');
  const sent: unknown[] = [];
  link.connect({post: m => { sent.push(m); }, onMessage: () => {}, close: () => {}}, role);
  return {usage, link, keys, state, sent};
}

/* Each test's page listens on the one document and window: taken off
   after it, so a later test's click or pagehide isn't counted by it too. */
let listening: [EventTarget, string, EventListenerOrEventListenerObject, boolean | AddEventListenerOptions | undefined][] = [];
beforeEach(() => {
  for(const target of [document, window] as EventTarget[]){
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, 'addEventListener').mockImplementation((type, fn, opts) => { if(fn) listening.push([target, type, fn, opts]); add(type, fn, opts); });
  }
  // Setup's fakes only Date; fake timers must be let go before they're set again.
  vi.useRealTimers();
  vi.useFakeTimers({toFake: ['Date', 'setTimeout', 'clearTimeout']});
  vi.setSystemTime(new Date('2026-11-08T15:00:00'));
  fire.setDoc.mockClear();
  fire.email = '';
});
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  for(const [target, type, fn, opts] of listening) target.removeEventListener(type, fn, opts);
  listening = [];
  vi.restoreAllMocks();
});

const flushed = async () => { vi.advanceTimersByTime(30_000); await vi.runAllTimersAsync(); };

describe('counting', () => {
  test('by pass, source and action; nothing for no action', async () => {
    const {usage, state} = await load();
    state.view = 'track';
    usage.use('key', 'dead');
    usage.use('key', 'dead');
    usage.use('pad', 'dead');
    state.view = 'check';
    usage.use('mouse', 'out:won');
    usage.use('mouse', '');
    expect(usage.pendingUsage()).toEqual({'track|key|dead': 2, 'track|pad|dead': 1, 'check|mouse|out:won': 1});
  });

  test("an action's name is made a safe Firestore key, and kept short", async () => {
    const {usage, state} = await load();
    state.view = 'tag';
    usage.use('mouse', 'a.b/c|d');
    usage.use('mouse', 'x'.repeat(80));
    expect(Object.keys(usage.pendingUsage())).toEqual(['tag|mouse|a_b_c_d', 'tag|mouse|'+'x'.repeat(60)]);
  });
});

describe('sending', () => {
  test('signed in, the host adds its counts to the day every 30 s', async () => {
    fire.email = 'Coach@Club.org';
    const {usage, state} = await load();
    state.view = 'track';
    usage.use('key', 'dead');
    usage.use('pad', 'zone:opp22');
    vi.advanceTimersByTime(29_000);
    expect(fire.setDoc).not.toHaveBeenCalled();
    await flushed();
    expect(fire.setDoc).toHaveBeenCalledOnce();
    expect(fire.setDoc.mock.calls[0]).toEqual(['usage/coach@club.org/days/2026-11-08',
      {counts: {track: {key: {dead: {inc: 1}}, pad: {'zone:opp22': {inc: 1}}}}}, {merge: true}]);
    expect(usage.pendingUsage()).toEqual({});
  });

  test('one send per 30 s, however many uses; nothing to send, nothing sent', async () => {
    fire.email = 'coach@club.org';
    const {usage} = await load();
    usage.use('key', 'a');
    vi.advanceTimersByTime(10_000);
    usage.use('key', 'b');
    await flushed();
    expect(fire.setDoc).toHaveBeenCalledOnce();
    await flushed();
    expect(fire.setDoc).toHaveBeenCalledOnce();
  });

  test('signed out, nothing goes, and the counts are let go', async () => {
    const {usage} = await load();
    usage.use('key', 'dead');
    await flushed();
    expect(fire.setDoc).not.toHaveBeenCalled();
    expect(usage.pendingUsage()).toEqual({});
  });

  test("a failed write is only a warning", async () => {
    fire.email = 'coach@club.org';
    fire.setDoc.mockRejectedValueOnce(new Error('offline'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const {usage} = await load();
    usage.use('key', 'dead');
    await flushed();
    expect(warn).toHaveBeenCalledWith('Live Tag: usage not saved', expect.any(Error));
    warn.mockRestore();
  });

  test("another window sends its counts to the host, having no Firestore of its own", async () => {
    fire.email = 'coach@club.org';
    const {usage, state, sent} = await load('follower');
    state.view = 'tag';
    usage.use('key', 'tackle');
    await flushed();
    expect(fire.setDoc).not.toHaveBeenCalled();
    expect(sent).toEqual([{t: 'cmd', name: 'usage', args: [{'tag|key|tackle': 1}]}]);
  });
});

describe('the host, started', () => {
  test("takes another window's counts, only the well-formed ones", async () => {
    const {usage, link} = await load();
    usage.startUsage();
    link.command('usage', {
      'tag|key|tackle': 3,
      'tag|pad|a.b': 1,
      'tag|wand|tackle': 1,        // no such source
      'tag|key': 1,                // no action
      '|key|x': 1,                 // no pass
      'tag|key|x|y': 1,            // one part too many
      'tag|key|half': 1.5, 'tag|key|zero': 0, 'tag|key|lots': 10_001, 'tag|key|text': '9',
    });
    link.command('usage', 'nonsense');
    link.command('usage', null);
    expect(usage.pendingUsage()).toEqual({'tag|key|tackle': 3, 'tag|pad|a_b': 1});
  });

  test('counts keys run from a key table, once per press (not its repeats)', async () => {
    const {usage, keys, state} = await load();
    usage.startUsage();
    state.view = 'track';
    const run = vi.fn();
    const table = [keys.bind('dead', {label: 'Ball dead', group: 'Trace', run, repeat: true})];
    const press = {key: 'd', shift: false, repeat: false, down: true, inField: false, onNudge: false};
    keys.runKey(table, press);
    keys.runKey(table, {...press, repeat: true});
    keys.runKey(table, press, 'pad');
    keys.runKey(table, press, null); // run by code, not a person
    expect(run).toHaveBeenCalledTimes(4);
    expect(usage.pendingUsage()).toEqual({'track|key|dead': 1, 'track|pad|dead': 1});
  });

  test('counts clicks on anything with a data-usage, the nearest one, and sends as the page goes', async () => {
    fire.email = 'coach@club.org';
    const {usage, state} = await load();
    usage.startUsage();
    usage.startUsage(); // once per page
    state.view = 'confirm';
    document.body.innerHTML = '<div data-usage="outer"><button data-usage="accept"><span>Accept</span></button></div><p>plain</p>';
    document.querySelector('span')!.click();
    document.querySelector('p')!.click();
    expect(usage.pendingUsage()).toEqual({'confirm|mouse|accept': 1});
    dispatchEvent(new Event('pagehide'));
    await vi.runAllTimersAsync();
    expect(fire.setDoc).toHaveBeenCalledOnce();
    expect(usage.pendingUsage()).toEqual({});
  });
});
