import type { UndoEntry } from './undo';
import type { EventType, Half, Observations, PitchMap, Player, TagEvent, TagMode, TrackMark, Workflow } from './types';
import { MAP_COLOURS } from './maps/tools';

/* Everything the app remembers between taps. Modules read and write these
   fields directly, as the original single-script build did with globals. */
function initialState(){ return {
  events: [] as TagEvent[], // {id, type, half, time, outcome?, attrs?}
  currentHalf: 1 as Half,
  pendingKickId: null as string | null,
  marks: [] as TrackMark[],     // Pass 1: zone and possession, ball live/dead, clock on/off
  myMarkIds: [] as string[],
  tagMode: 'quick' as TagMode,
  workflow: 'full' as Workflow, // 'reduced' (Simplified) skips Track (1), Locate (4), Rucks (5) and Players (6)
  // Pass 4, per person: the kick or carry being measured, and a ruck being timed.
  measureId: null as string | null,
  openRuckId: null as string | null,  // Quick: outcome in one tap. Detailed: type now, outcome in review.
  // Phase 2 review, per person: the event open, and what the queue shows.
  reviewId: null as string | null,
  reviewType: '' as EventType | '',
  reviewTodoOnly: false,
  reviewExpand: true,   // rows still wanting something show the buttons to answer them
  reviewFollow: true,
  reviewQueue: false,   // pass 3: play only the events still needing something, in turn
  reviewSkipDead: true, // against a video: playback jumps over dead-ball spans   // against a video: the list keeps pace while it plays
  undo: [] as UndoEntry[],     // this device's actions, newest last (undo.ts)
  myEventIds: [] as string[],   // tagged on this device: undo only takes these back
  myMapItemIds: [] as string[],
  clockSeconds: 0,
  clockRunning: false,
  clockTimer: null as ReturnType<typeof setInterval> | null,
  storageArmed: false, // held back until the resume decision is made

  maps: [] as PitchMap[],
  genInDeck: {} as Record<string, boolean>, // the maps drawn from events: in the deck unless turned off
  // Ids of suggested events taken out (infer.ts), so they aren't made again (shared).
  dismissed: [] as string[],
  // Veo's markers accepted in Track (ids 'veo-…'; shared). Dismissed ones go in `dismissed`.
  accepted: [] as string[],
  squad: [] as Player[],          // pass 6: numbers and names for this match (shared)
  playerTypes: ['tackle', 'carry', 'kick', 'lineBreak', 'turnover', 'handlingError'] as string[], // pass 6 asks who, for these
  playerQuery: '',                // the number being typed in pass 6
  activeMapId: null as string | null,
  mapTool: 'ruck',
  mapColour: MAP_COLOURS[0],
  dragStart: null as { x: number; y: number } | null,

  observations: {defence:[], attack:[], setpiece:[], kicking:[]} as Observations,
  observationsTouched: false,
}; }

export const state = initialState();

/** Back to a blank match — the extension remounts the app per recording. */
export function resetState(){
  if(state.clockTimer) clearInterval(state.clockTimer);
  Object.assign(state, initialState());
}
