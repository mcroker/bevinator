import type { UndoEntry } from './undo';
import type { WinKind } from './windowDefs';
import type { CameraSetup, Capture, EventType, Half, MatchCard, Observations, PitchMap, Player, TagEvent, TagMode, TrackMark, Workflow, ZoneKey } from './types';
import { MAP_COLOURS, MARKER_TOOLS, TEXT_TOOLS } from './maps/tools';
import { pageSport, type SportKey } from './sports';

/** The extension's passes (views), in order. */
/* The extension's passes (ext/passes.ts PASSES), by their keys in code:
   Confirm, Trace (`track`), Check, Tag, Details (`review`: Review and Locate),
   Timing (`rucks`), Players. */
export type View = 'setup' | 'confirm' | 'track' | 'check' | 'tag' | 'review' | 'rucks' | 'players' | 'stats';
/** The discrete passes, each with one list and filter (listFilter.ts). */
export type ListId = 'confirm' | 'track' | 'check' | 'tag' | 'review' | 'rucks' | 'players';
/** What a pass plays: the whole video, the halves, ball-in-play time, or its queue. */
export type PlayFilter = 'all' | 'game' | 'live' | 'queue';

/** A scrum or lineout tagged in Tag, being confirmed. winner 'none': a scrum not completed. */

/** Track's ⇆: a change's time being adjusted, `off` seconds from where it was. */
export interface Nudge { id: string; t0: number; poss?: 'us' | 'opp'; off: number }

/** One-line messages under a card, set by whatever was just done. */
export type MsgKey = 'confirm' | 'track' | 'timing' | 'players' | 'setup' | 'vid' | 'review' | 'share' | 'file' | 'deck' | 'map' | 'obs' | 'copy' | 'nudge' | 'card';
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
  date: '',     // the match's date, YYYY-MM-DD ('' unknown; the extension takes it from the video source) (shared)
  time: '',     // its kick-off, HH:MM local ('' unknown; the extension takes it from the video source at H1 start) (shared)
  // Which sport (sports/index.ts): the page's, as a match of another reloads the page into it (shared; missing reads as the default; Setup's Set sport changes it while nothing's tagged).
  sport: pageSport() as SportKey,
  workflow: 'default' as Workflow, // what the match captures: a preset of the sport's, or Custom (workflow.ts; shared)
  custom: null as Capture | null, // Custom's settings, kept while another is chosen (shared)
  clockSeconds: 0,
  clockRunning: false,
  maps: [] as PitchMap[],
  genInDeck: {} as Record<string, boolean>, // the maps drawn from events: in the deck unless turned off
  // Ids of suggested events taken out (infer.ts), so they aren't made again (shared).
  dismissed: [] as string[],
  // Veo's markers accepted in Track (ids 'veo-…'; shared). Dismissed ones go in `dismissed`.
  accepted: [] as string[],
  // Veo's markers whose time was corrected in Confirm: id → seconds (shared).
  veoTimes: {} as Record<string, number>,
  camera: {} as CameraSetup,     // the extension's calibration and H1 attack (shared)
  squad: [] as Player[],          // pass 6: numbers and names for this match (shared)
  card: null as MatchCard | null,  // the RFU match card, if one was imported (matchcard.ts; shared)
  // Its sections are the sport's; a section with no bullets may be missing.
  observations: {} as Observations,
  observationsTouched: false,
  summary: '',  // the Report's key messages, typed by hand (shared)

  /* ---- session ---- */
  currentHalf: 1 as Half,
  pendingKickId: null as string | null,
  myMarkIds: [] as string[],
  tagMode: 'quick' as TagMode,
  // Timing, per person: the tackle whose ruck is being timed.
  measureId: null as string | null,
  // Confirm: the marker open in its box, and the set piece being placed on the video.
  confirmId: null as string | null,
  // Check: the item open in its box (a dead ball, or an event Trace's clicks made),
  // and its "already tagged" tick when changed by hand.
  checkId: null as string | null,
  placeId: null as string | null,
  // Pass 3 review: the event open.
  reviewId: null as string | null,
  // The open item whose clip is playing, on a discrete pass (Details, Confirm, Timing, Players;
  // ext/passes.ts): the play follower stands aside until its end.
  clip: null as string | null,
  // The open item's clip, its ends moved by its card's Start / End −3 s / +3 s (clip.ts).
  clipMore: null as {id: string; start: number; end: number} | null,
  undo: [] as UndoEntry[],     // this person's actions, newest last (undo.ts)
  myEventIds: [] as string[],   // tagged by this person: undo only takes these back
  myMapItemIds: [] as string[],
  playerQuery: '',                // the number being typed in pass 6
  // Veo's markers as Track marks (extension): not stored; the Veo tab reads them.
  external: [] as TrackMark[],
  // The extension's pass on show. Its keys and the video's overlays follow it.
  view: 'tag' as View,
  // Scanning for the restart (Trace's ⏩ Restart): fast through the dead
  // spell, and the speed to go back to (ext/passes.ts scanRestart).
  scan: null as {rate: number} | null,
  // Trace's pad after a dead ball or restart: a location or whose ball
  // pressed, waiting for the other, the video paused for it (ext/passes.ts
  // tracePad). t: the video's second it was pressed at; resume: it was playing.
  tracePick: null as {zone?: ZoneKey; poss?: 'us' | 'opp' | 'none'; t: number; resume: boolean} | null,
  nudge: null as Nudge | null,
  // What each pass plays (play-filter.ts): all, game time, live time or its queue.
  play: {} as Partial<Record<View, PlayFilter>>,
  // How far each pass has played the video to: the furthest second reached by playing, not seeking (ext/play.ts).
  // This person's on this device, in their autosave; on a club match it also goes up as their entry in `teamProgress`.
  progress: {} as Partial<Record<View, number>>,
  // Everyone's `progress` on a club match, by email (the match doc's `progress`). Read from Firestore, never saved here.
  teamProgress: {} as Record<string, Partial<Record<View, number>>>,
  // The windows open beside the main one, a count per kind (windowDefs.ts), kept by the host.
  windowsOpen: {} as Partial<Record<WinKind, number>>,
  // Where the event list sits, by the kind of pass on show: a discrete pass's
  // opens beside the panel or not at all; a continuous one's below or beside.
  listAt: {discrete: 'off', continuous: 'below'} as {discrete: 'off' | 'side'; continuous: 'below' | 'side'},
  // The Add event pop-up (ext/ui/AddPad.tsx), and whether the video was playing when it opened.
  // Session, so the host's StreamDock pad shows its buttons whichever window opened it.
  addOpen: false,
  addResume: false,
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
  tab: 'defence' as Tab,  // the tagging tab, or Review / Maps / Report (web)
  reviewNowId: null as string | null, // the event the video has reached, in Review
  // The discrete passes' lists (listFilter.ts): keys shown or hidden by hand, and Only to do.
  listOverride: {} as Partial<Record<ListId, Record<string, boolean>>>,
  listTodo: {} as Partial<Record<ListId, boolean>>,
  listFollow: true,     // against a video: every discrete pass's list keeps pace while it plays
  filtersOpen: false,   // the filters (what plays, what's listed), behind their button
  viewOpen: false,      // the view options (what's drawn over the video), a pop-over in the panel's top bar
  windowsMenu: false,   // Windows ▾ in the panel's top bar: every window beside the panel
  workflowOpen: false,  // Custom workflow's settings, a pop-up from Setup (or the web's header)
  report: 'match',      // the report on show on the Report tab (report/: the sport's reports)
  reportPlayer: null as number | null, // the player report's player (shirt number); null, every player in its text
  listTime: {track: 3} as Partial<Record<ListId, number>>, // each list spaced by time: px per second, 0 or unset stacked (ui/timeLayout.tsx); Trace starts in Time
  activeMapId: null as string | null,
  mapTool: MARKER_TOOLS[0]?.key ?? TEXT_TOOLS[0].key,  // the sport's first marker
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
  ['review', 'Review'], ['maps', 'Maps'], ['stats', 'Report'],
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
