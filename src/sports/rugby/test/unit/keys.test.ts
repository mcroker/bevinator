/* Rugby's keys (keys.ts KEY, the sport's letters): a letter means one
   thing on every pass, every pass's table chooses its letters from KEY,
   Tag's keys work on every tab, and the matching and pane rules. */

import { describe, expect, test, vi } from 'vitest';
import { APP_KEYS, KEY, actionOf, bind, findBinding, keyFor, keyName, liveRows, onKeyRun, pressOf, runKey, type Binding, type KeyIn } from '../../../../keys';
import { PASS_DEFS, viewKeys } from '../../../../ext/passes';
import { REVIEW_KEYS } from '../../../../review';
import { KEYS } from '../../data/keys';

const isLetter = (k: string) => /^[a-z]$/i.test(k);
const press = (key: string, o: Partial<KeyIn> = {}): KeyIn => ({key, shift: false, repeat: false, down: true, inField: false, onNudge: false, ...o});

describe('a letter means one thing', () => {
  test('no two actions share a key, and none of the sport\'s is the app\'s', () => {
    const keys = Object.values(KEY);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
    expect(Object.keys(KEYS).filter(a => a in APP_KEYS)).toEqual([]);
  });

  test('the free letters are B, H, I, J, Q and Y', () => {
    const used = new Set(Object.values(KEY).filter(isLetter).map(k => k.toLowerCase()));
    expect([...'abcdefghijklmnopqrstuvwxyz'].filter(l => !used.has(l))).toEqual([...'bhijqy']);
  });

  test.each(Object.keys(PASS_DEFS))('%s: every letter is KEY\'s, one action each, Tag\'s on it too', view => {
    const list = viewKeys(view as keyof typeof PASS_DEFS);
    const letters = new Map<string, Set<string>>();
    for(const b of list) for(const k of b.keys.filter(isLetter)){
      expect(Object.values(KEY), view+' binds '+k).toContain(k);
      letters.set(k, (letters.get(k) ?? new Set()).add(actionOf({key: k, shift: k !== k.toLowerCase()})));
    }
    for(const [k, actions] of letters) expect([...actions], view+' '+k).toHaveLength(1);
    // Every Tag letter (the sport's, but Check's `other`) is on every pass.
    for(const a of Object.keys(KEYS).filter(a => a !== 'other')) expect(letters.has(KEY[a]), view+' lacks '+a).toBe(true);
  });

  test('Details\' and Review\'s keys name no letter', () => {
    expect(REVIEW_KEYS.flatMap(b => b.keys).filter(isLetter)).toEqual([]);
  });
});

describe('matching a key', () => {
  test('case is Shift only where KEY says so', () => {
    expect(actionOf({key: 'p', shift: false})).toBe('pass');
    expect(actionOf({key: 'P', shift: true})).toBe('penalty');
    // D isn't another action's: it's d.
    expect(actionOf({key: 'D', shift: true})).toBe('dead');
    expect(actionOf({key: 'ArrowLeft', shift: true})).toBe('prevItem');
    expect(actionOf({key: 'ArrowLeft', shift: false})).toBe('back5');
    expect(actionOf({key: '7', shift: false})).toBe('digit');
    expect(actionOf({key: 'F1', shift: false})).toBe('F1');
  });

  test('as shown on buttons', () => {
    expect([keyFor('pass'), keyFor('penalty'), keyFor('prevItem'), keyFor('playPause'), keyFor('reject'), keyFor('deleteDigit'), keyFor('nextTodo')])
      .toEqual(['P', '⇧P', '⇧←', 'Space', 'Esc', '⌫', '⇧Enter']);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(keyFor('noSuchAction')).toBe('');
    expect(keyName('ArrowDown')).toBe('↓');
  });

  test('the first binding that matches and holds runs; repeats and key-ups are swallowed', () => {
    const a = vi.fn(), b = vi.fn(), r = vi.fn(), told = vi.fn();
    const list: Binding[] = [
      bind('dead', {label: 'A', group: 'g', when: () => false, run: a}),
      bind('dead', {label: 'B', group: 'g', run: b}),
      bind('back5', {label: 'R', group: 'g', repeat: true, onSlider: true, run: r}),
    ];
    onKeyRun(told);
    expect(runKey(list, press('d'))).toBe(true);
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([0, 1]);
    expect(told).toHaveBeenCalledWith(expect.objectContaining({key: 'd'}), 'key');
    // Held down: swallowed, not run again; a key-up too.
    expect(runKey(list, press('d', {repeat: true}))).toBe(true);
    expect(runKey(list, press('d', {down: false}))).toBe(true);
    expect(b).toHaveBeenCalledTimes(1);
    // One that repeats does.
    runKey(list, press('ArrowLeft'));
    runKey(list, press('ArrowLeft', {repeat: true}));
    expect(r).toHaveBeenCalledTimes(2);
    // In a field only the slider's, while it has the focus.
    expect(runKey(list, press('d', {inField: true}))).toBe(false);
    expect(runKey(list, press('ArrowLeft', {inField: true}))).toBe(false);
    expect(runKey(list, press('ArrowLeft', {inField: true, onNudge: true}))).toBe(true);
    // A pad key, counted already: not told again.
    told.mockClear();
    runKey(list, press('d'), null);
    expect(told).toHaveBeenCalledWith(expect.anything(), null);
    onKeyRun(null);
    expect(findBinding(list, press('x'))).toBeUndefined();
    expect(pressOf('⇧ArrowRight')).toMatchObject({key: 'ArrowRight', shift: true});
  });

  test('the pane lists what does something now, a row\'s own rows in its place', () => {
    const list: Binding[] = [
      bind('dead', {label: 'Dead', group: 'Trace', run: () => {}}),
      bind('clock', {label: 'Hidden', group: 'Trace', when: () => false, run: () => {}}),
      bind('restart', {label: 'Unlisted', group: 'Trace', listed: () => false, run: () => {}}),
      {keys: ['1'], label: 'n', group: 'Review', rows: () => [['1', 'Won'], ['2', 'Lost']]},
      {keys: ['2'], label: 'none', group: 'Empty', rows: () => []},
      {keys: [], show: 'Click', label: 'The ball', group: 'Trace'},
    ];
    expect(liveRows(list)).toEqual([['Trace', [['D', 'Dead'], ['Click', 'The ball']]], ['Review', [['1', 'Won'], ['2', 'Lost']]]]);
  });
});
