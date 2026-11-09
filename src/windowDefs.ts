/* Every window Live Tag opens beside the main one, defined once: its
   name, size, whether it's in the panel's Windows ▾ menu, and what the
   docked panel stops showing while it's open. Pure (no state), so the
   extension's service worker can read the sizes too. How a window is
   opened, focused, closed and mounted is the same for every row
   (windows.ts, ext/windowHost.ts, ext/ui/windows.tsx); a new window is a
   row here and its root there. */

export type WinKind = 'panel' | 'timeline' | 'list' | 'map' | 'stats' | 'keys' | 'control';

export type WinDef = {
  name: string;
  tip: string;
  /** Its size, or 'strip': wide and short along the bottom of the screen. */
  size: {width: number; height: number} | 'strip';
  /** In Windows ▾ (the panel itself isn't: that's Detach). */
  menu: boolean;
  /** What the docked panel stops showing while one is open. */
  stepsAside?: 'panel' | 'list' | 'control';
  /** Its title, then the pass on show (`followsPass`) or the match. */
  title: string;
  followsPass?: boolean;
  /** Its height follows what it shows (size is only where it starts). */
  fit?: boolean;
};

export const WINDOWS: Record<WinKind, WinDef> = {
  panel: {name: 'Panel', tip: 'Live Tag in its own window, with Veo full width', size: {width: 480, height: 1000}, menu: false, stepsAside: 'panel', title: 'Live Tag'},
  timeline: {name: 'Timeline', tip: 'The match on a time axis: Trace\'s play and every tag against the video, following it. Put it on a second screen.',
    size: 'strip', menu: true, title: 'Live Tag timeline'},
  list: {name: 'Event list', tip: 'The tab\'s event list in its own window, following the pass on show', size: {width: 380, height: 1000}, menu: true, stepsAside: 'list', title: 'Live Tag list', followsPass: true},
  map: {name: 'Map', tip: 'The pitch maps: those drawn from the events placed, and your own', size: {width: 520, height: 900}, menu: true, title: 'Live Tag maps'},
  stats: {name: 'Stats', tip: 'Each period and the match side by side, kept up to date as you tag. Put it on a second screen.', size: {width: 760, height: 900}, menu: true, title: 'Live Tag stats'},
  keys: {name: 'Keys', tip: 'The keyboard shortcuts for the pass on show', size: {width: 380, height: 620}, menu: true, title: 'Live Tag keys', followsPass: true, fit: true},
  control: {name: 'Playback controls', tip: 'The time, half, whose ball and the video\'s buttons, in a small window of their own', size: {width: 480, height: 190}, menu: true, stepsAside: 'control', title: 'Live Tag playback', followsPass: true, fit: true},
};

export const WIN_KINDS = Object.keys(WINDOWS) as WinKind[];
export const isWinKind = (k: unknown): k is WinKind => typeof k === 'string' && Object.hasOwn(WINDOWS, k);

/** Each window's port to the Veo tab (panel.tsx, content.ts). */
export const portName = (k: WinKind) => 'livetag-'+k;
export const kindOfPort = (name: string): WinKind | null => {
  const k = name.startsWith('livetag-') ? name.slice(8) : '';
  return isWinKind(k) ? k : null;
};
