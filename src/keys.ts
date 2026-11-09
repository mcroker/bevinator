/* Keyboard shortcuts as data.

   KEY is every shortcut in the app, by what it does: the one place a key
   is chosen. It's the app's own (APP_KEYS, here) and the sport's (its
   `keys`: the letters of its Tag buttons, which its catalogue's `ptag`
   and dead-ball reasons name). Key tables, buttons' key hints and help
   text all read it, so moving a key is one edit there. A letter means one thing everywhere: the
   why box's letters are Tag's (e is a handling error in both), and K is a
   kick in Track and in Tag. Enter, Esc, the arrows and the digits answer
   whatever is up on that view.

   Each view's keys are one table of bindings: the key handler runs the
   first that matches, and the keys pane lists the same table. */

import { sport } from './sports';

/** A KeyboardEvent.key value; ⇧ in front of a named key (⇧ArrowLeft) wants
    Shift held. A letter's case is its Shift: p and P are different keys.
    A letter whose other case isn't in KEY takes either case (D is d). */
export const APP_KEYS = {
  // The video, on every pass.
  playPause: ' ',
  back5: 'ArrowLeft',
  on5: 'ArrowRight',
  /** The pass's own previous / next thing: Veo's events in Track, what's
      still to do in the others. */
  prevItem: '⇧ArrowLeft',
  nextItem: '⇧ArrowRight',
  overlay: 'z',
  // v the zones' boundaries (used while playing), V the whole pitch's lines (paused, to check the calibration).
  zoneLines: 'v',
  lines: 'V',
  keysPane: '?',
  // Answering what's up: a question on the video, a slider, a prompt.
  accept: 'Enter',
  reject: 'Escape',
  /** ›› on a discrete pass: the next item still needing action. */
  nextTodo: '⇧Enter',
  deleteDigit: 'Backspace',
  // Review's list.
  up: 'ArrowUp',
  down: 'ArrowDown',
  // Track.
  dead: 'd',
  clock: 'w',
  restart: 'r',
  // Timing.
  ballOut: 'u',
  noneAfter: 'n',
} as const;
/** The app's own actions, and the sport's (any of its `keys`). */
export type KeyAction = keyof typeof APP_KEYS | (string & {});
export const KEY: Record<KeyAction, string> = {...APP_KEYS, ...sport().keys};

/** Number keys: Review's outcomes, the why box's answers, shirt numbers. */
export const DIGITS = [...'0123456789'];

const LETTERS = new Set<string>(Object.values(KEY).filter(k => /^[a-z]$/i.test(k)));
// Two actions on one letter would be a clash: say so while developing.
if(import.meta.env?.DEV){
  const seen = new Map<string, string>();
  for(const a of Object.keys(sport().keys)) if(a in APP_KEYS) console.error('Live Tag: the sport\'s key '+a+' is the app\'s own');
  for(const [a, k] of Object.entries(KEY)){
    if(seen.has(k)) console.error('Live Tag: '+k+' is both '+seen.get(k)+' and '+a);
    seen.set(k, a);
  }
}

const isShifted = (spec: string) => spec.length > 1 && spec.startsWith('⇧');
/** The KeyboardEvent.key a spec stands for (⇧ArrowLeft → ArrowLeft). */
export const bare = (spec: string) => isShifted(spec) ? spec.slice(1) : spec;

/** Whether this key spec is the key pressed. */
function specMatches(spec: string, key: string, shift: boolean){
  if(/^[a-z]$/i.test(spec)){
    if(spec === key) return true;
    const other = spec === spec.toLowerCase() ? spec.toUpperCase() : spec.toLowerCase();
    return key === other && !LETTERS.has(other);
  }
  // Named keys read Shift from the spec; ' ', '?' and the digits don't.
  if(bare(spec).length > 1) return bare(spec) === key && isShifted(spec) === shift;
  return spec === key;
}

export interface KeyIn { key: string; shift: boolean; repeat: boolean; down: boolean; inField: boolean; onNudge: boolean }

export interface Binding {
  /** Keys from KEY (or DIGITS). None: shown in the pane only (a click). */
  keys: string[];
  /** The key column in the pane, when the keys' own names won't do. */
  show?: string;
  label: string;
  /** The pane's heading for it. */
  group: string;
  /** Only while this holds (a question is up, a slider is open…). */
  when?: (e: KeyIn) => boolean;
  /** Listed in the keys pane only while this holds (it works regardless). */
  listed?: () => boolean;
  /** Also taken while Track's ⇆ slider has the focus. */
  onSlider?: boolean;
  /** Held down, it repeats. */
  repeat?: boolean;
  run?: (e: KeyIn) => void;
  /** In the pane, these rows in its place: what each key picks just now
      (the open event's outcomes for 1–9). */
  rows?: () => [string, string][];
}

/** A binding for one action, or a pair (back / on) in one row. */
export const bind = (actions: KeyAction | KeyAction[], b: Omit<Binding, 'keys'>): Binding =>
  ({keys: (Array.isArray(actions) ? actions : [actions]).map(a => KEY[a]), ...b});

/** Back (-1) or on (1): which of a pair was pressed. */
export const dirOf = (e: KeyIn, back: KeyAction = 'back5'): 1 | -1 => e.key === bare(KEY[back]) ? -1 : 1;

/** The binding this key runs, if any. */
export const findBinding = (list: Binding[], e: KeyIn) =>
  list.find(b => b.run && b.keys.some(k => specMatches(k, e.key, e.shift)) && (!e.inField || (b.onSlider && e.onNudge)) && (!b.when || b.when(e)));

/** Runs the key from the table. Key-ups and repeats of a taken key are
    swallowed too, so the page underneath doesn't see them. */
export function runKey(list: Binding[], e: KeyIn, source: 'key' | 'pad' | null = 'key'): boolean {
  const b = findBinding(list, e);
  if(!b) return false;
  if(e.down && (!e.repeat || b.repeat)){
    if(!e.repeat) keyRun?.(e, source);
    b.run!(e);
  }
  return true;
}

/* Told of each key run (usage.ts counts them), by where it came from: the
   keyboard, or a pad key pressing it (null: counted already, as the pad's). */
let keyRun: ((e: KeyIn, source: 'key' | 'pad' | null) => void) | null = null;
export const onKeyRun = (fn: typeof keyRun) => { keyRun = fn; };

/** The action a key press is, by KEY's name for it ('dead', 'accept'),
    one name whichever pass it's on; a digit is 'digit'. */
export const actionOf = (e: Pick<KeyIn, 'key' | 'shift'>): string =>
  (Object.keys(KEY) as KeyAction[]).find(a => specMatches(KEY[a], e.key, e.shift)) ?? (DIGITS.includes(e.key) ? 'digit' : e.key);

const NAMES: Record<string, string> = {' ': 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Backspace: '⌫'};
/** A key as shown: P for p, ⇧P for P, ⇧← for ⇧ArrowLeft. */
export const keyName = (spec: string) => {
  const k = bare(spec);
  return (isShifted(spec) ? '⇧' : '')+(NAMES[k] ?? (k.length > 1 ? k : k !== k.toLowerCase() ? '⇧'+k : k.toUpperCase()));
};
/** An action's key as shown, for buttons and help text. None for an
    action the sport has no key for (its words may name one it lacks). */
export const keyFor = (a: KeyAction) => {
  if(KEY[a] != null) return keyName(KEY[a]);
  if(import.meta.env?.DEV) console.warn('Live Tag: no key for '+a);
  return '';
};
export const bindingKeys = (b: Binding) => b.show ?? b.keys.map(keyName).join(' ');

/** A key spec as a press of it, outside any field. */
export const pressOf = (spec: string): KeyIn => ({key: bare(spec), shift: isShifted(spec), repeat: false, down: true, inField: false, onNudge: false});

/** Whether a binding does something just now (its first key). */
export const liveNow = (b: Binding) => !b.when || b.when(pressOf(b.keys[0] ?? ''));

/** What the pane lists: the bindings that do something just now, in their
    groups, in order, as [keys, label] rows. */
export function liveRows(list: Binding[]): [string, [string, string][]][] {
  const out = new Map<string, [string, string][]>();
  for(const b of list){
    if(!liveNow(b) || (b.listed && !b.listed())) continue;
    const rows = b.rows ? b.rows() : [[bindingKeys(b), b.label] as [string, string]];
    if(!rows.length) continue;
    if(!out.has(b.group)) out.set(b.group, []);
    out.get(b.group)!.push(...rows);
  }
  return [...out];
}
