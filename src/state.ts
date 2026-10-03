import type { Half, Observations, PitchMap, TagEvent } from './types';
import { MAP_COLOURS } from './maps/tools';

/* Everything the app remembers between taps. Modules read and write these
   fields directly, as the original single-script build did with globals. */
function initialState(){ return {
  events: [] as TagEvent[], // {id, type, half, time, detail}
  currentHalf: 1 as Half,
  idCounter: 0,
  pendingKickId: null as number | null,
  clockSeconds: 0,
  clockRunning: false,
  clockTimer: null as ReturnType<typeof setInterval> | null,
  storageArmed: false, // held back until the resume decision is made

  maps: [] as PitchMap[],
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
