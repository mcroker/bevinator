import type { UndoEntry } from './undo';
import type { CameraSetup, EventType, Half, Observations, PitchMap, Player, TagEvent, TagMode, TimedList, TrackMark, Workflow } from './types';
import { MAP_COLOURS } from './maps/tools';
import { EVENT_TYPES, def } from './catalogue';

/** The extension's passes (views), in order. */
export type View = 'setup' | 'track' | 'tag' | 'review' | 'measure' | 'rucks' | 'players' | 'stats';
/** What a pass plays: the whole video, the halves, ball-in-play time, or its queue. */
export type PlayFilter = 'all' | 'game' | 'live' | 'queue';

/** A scrum or lineout tagged in Tag, being confirmed. winner 'none': a scrum not completed. */
export interface SetPieceAsk { id: string; /** the put-in detail: throw, feed */ key: string; /** the guess's reasons */ why?: string; team?: 'us' | 'opp'; winner?: 'us' | 'opp' | 'none' }

/** Track's ⇆: a change's time being adjusted, `off` seconds from where it was. */
export interface Nudge { id: string; t0: number; poss?: 'us' | 'opp'; off: number }

/** One-line messages under a card, set by whatever was just done. */
export type MsgKey = 'track' | 'meas' | 'ruck' | 'players' | 'setup' | 'vid' | 'review' | 'share' | 'file' | 'deck' | 'map' | 'obs' | 'copy';
export interface Msg { text: string; error?: boolean }

/* Everything the app remembers, in three tiers:
   - match: the tagged match itself. Every window shows the same, and on a
     shared match every device (session/link.ts, sync/sync.ts).
   - session: this person on this device. Every window of theirs shares it
     (session/session.ts lists them); other devices never see it.
   - window: this window only.
   Modules read and write these fields directly, as the original
   single-script build did with globals; whatever changes them calls
   changed() (store.ts). */
function initialState(){ return {
  /* ---- match ---- */
  events: [] as TagEvent[], // {id, type, half, time, outcome?, attrs?}
  marks: [] as TrackMark[],     // Pass 1: zone and possession, ball live/dead, clock on/off
  team: '',
  opp: '',
  workflow: 'full' as Workflow, // 'reduced' (Simplified) skips Track (1), Locate (4), Rucks (5) and Players (6)
  clockSeconds: 0,
  clockRunning: false,
  maps: [] as PitchMap[],
  genInDeck: {} as Record<string, boolean>, // the maps drawn from events: in the deck unless turned off
  // Ids of suggested events taken out (infer.ts), so they aren't made again (shared).
  dismissed: [] as string[],
  // Veo's markers accepted in Track (ids 'veo-…'; shared). Dismissed ones go in `dismissed`.
  accepted: [] as string[],
  camera: {} as CameraSetup,     // the extension's calibration and H1 attack (shared)
  squad: [] as Player[],          // pass 6: numbers and names for this match (shared)
  // Pass 6 asks who for these; a new match ticks the catalogue's players: 'on'.
  playerTypes: EVENT_TYPES.filter(t => def(t).players === 'on') as string[],
  observations: {defence:[], attack:[], setpiece:[], kicking:[]} as Observations,
  observationsTouched: false,

  /* ---- session ---- */
  currentHalf: 1 as Half,
  pendingKickId: null as string | null,
  myMarkIds: [] as string[],
  tagMode: 'quick' as TagMode,
  // Pass 4, per person: the kick or carry being measured, and a ruck being timed.
  measureId: null as string | null,
  openRuckId: null as string | null,
  // Pass 3 review: the event open.
  reviewId: null as string | null,
  reviewClip: null as string | null, // the open event, while its clip plays (Play clip)
  undo: [] as UndoEntry[],     // this person's actions, newest last (undo.ts)
  myEventIds: [] as string[],   // tagged by this person: undo only takes these back
  myMapItemIds: [] as string[],
  playerQuery: '',                // the number being typed in pass 6
  // Veo's markers as Track marks (extension): not stored; the Veo tab reads them.
  external: [] as TrackMark[],
  // The extension's pass on show. Its keys and the video's overlays follow it.
  view: 'tag' as View,
  // Questions over the video (ext/passes.ts).
  whyId: null as string | null,          // a dead ball being asked why
  whyTagged: null as boolean | null,     // its "already tagged" tick, when changed by hand
  sp: null as SetPieceAsk | null,
  armed: [] as string[],                 // suggestions playback has run past since the last seek
  pausedForAsk: false,
  heldJump: null as number | null,
  nudge: null as Nudge | null,
  // What each pass plays (play-filter.ts): all, game time, live time or its queue.
  play: {} as Partial<Record<View, PlayFilter>>,
  controlOut: false, // the video control is in a window of its own (set by the Veo tab)
  pauseAsk: true,
  overlay: true, // Track's zone band on the video, in every pass (Z)
  tagNames: true, // each event's name over the video as it's reached, in every pass
  hideTypes: [] as EventType[], // types whose names don't show over the video
  allTags: false,
  // A shared match, as this person's Veo tab or main window follows it.
  share: {code: null as string | null, status: 'off' as ShareStatus, error: ''},
  // Who the host window is signed in as (the extension's Veo tab), for its
  // other windows: sync/account.ts is per window.
  account: {status: 'loading', email: '', error: ''} as {status: AccountStatus; email: string; error: string},
  msg: {} as Partial<Record<MsgKey, Msg>>,

  /* ---- window ---- */
  tab: 'defence' as Tab,  // the tagging tab, or Review / Maps / Stats (web)
  reviewNowId: null as string | null, // the event the video has reached, in Review
  reviewType: '' as EventType | '',
  reviewTodoOnly: false,
  reviewFollow: true,   // against a video: the list keeps pace while it plays
  listTime: {track: 3, tag: 0, review: 0} as Record<TimedList, number>, // each list spaced by time: px per second, 0 stacked (ui/timeLayout.tsx); Track starts in Time
  activeMapId: null as string | null,
  mapTool: 'ruck',
  mapColour: MAP_COLOURS[0],
  keysOpen: false,      // the extension's keys pane (? or Keys)
  dragStart: null as { x: number; y: number } | null,
  clockTimer: null as ReturnType<typeof setInterval> | null,
  storageArmed: false, // held back until the resume decision is made
  resumeText: null as string | null, // the web build's "carry on with the saved match?"
}; }

export type Tab = 'defence' | 'attack' | 'setpiece' | 'scoring' | 'review' | 'maps' | 'stats';
export const TABS: [Tab, string][] = [
  ['defence', 'Defence'], ['attack', 'Attack'], ['setpiece', 'Set Piece & Kicking'], ['scoring', 'Scoring'],
  ['review', 'Review'], ['maps', 'Maps'], ['stats', 'Stats & Export'],
];

export type AccountStatus = 'loading' | 'out' | 'checking' | 'in' | 'notMember' | 'error';
export type ShareStatus = 'off' | 'connecting' | 'live' | 'saving' | 'offline' | 'error';

export const state = initialState();
export type State = typeof state;

/** Back to a blank match — the extension remounts the app per recording. */
export function resetState(){
  if(state.clockTimer) clearInterval(state.clockTimer);
  Object.assign(state, initialState());
}

export const teamName = () => state.team;
export const oppName = () => state.opp;
