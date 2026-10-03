import type { computeStats } from './stats';

export type HalfNum = 1 | 2;
export type Half = HalfNum | 'all';

export type KickOutcomeKey =
  | 'entry22' | 'territorialGain' | 'turnoverWon' | 'points'
  | 'penaltyFor' | 'oppError' | 'ballRetained';

export type EventType =
  | 'tackleMade' | 'tackleMissed' | 'turnoverWon' | 'turnoverLost' | 'penaltyConceded'
  | 'oppPass' | 'gainlineConceded' | 'oppNoGainline' | 'oppLineBreak' | 'oppEntry22'
  | 'ourPass' | 'oppTackleAttempt'
  | 'ourTry' | 'ourConv' | 'ourPen' | 'oppTry' | 'oppConv' | 'oppPen'
  | 'carryGainlineMade' | 'carryGainlineNo' | 'lineBreak' | 'handlingError'
  | 'entry22Carry'
  | 'entry22' // older match files: read as a carried entry
  | 'lineoutWon' | 'lineoutLost' | 'scrumWon' | 'scrumLost' | 'scrumAgainstHead'
  | 'kick';

export interface TagEvent {
  id: number;
  type: EventType;
  half: HalfNum;
  time: string;
  detail?: KickOutcomeKey | null;
  videoTime?: number; // seconds into the recording, when tagged against a video
}

/** Where tag times come from when tagging against a recording rather than
    the match clock. */
export interface TimeSource {
  label(): string;      // shown and stored as the event time, mm:ss
  seconds(): number;    // position in the recording
  seek(seconds: number): void;
  half?(): HalfNum | null; // which half the recording is in, if known
}

export type MarkerShape = 'triangle' | 'diamond' | 'rect' | 'hept' | 'cross' | 'circle';

export interface MarkerItem {
  id: string; kind: 'marker'; tool: string; shape: MarkerShape; colour: string;
  x: number; y: number;
}
export interface LineItem {
  id: string; kind: 'line'; tool: string; colour: string;
  x1: number; y1: number; x2: number; y2: number;
}
export interface TextItem {
  id: string; kind: 'text'; tool: string; colour: string;
  x: number; y: number; text: string;
}
export type MapItem = MarkerItem | LineItem | TextItem;

export interface PitchMap {
  id: string;
  name: string;
  inDeck?: boolean;
  items: MapItem[];
}

export interface KeyEntry {
  tool: string;
  kind: 'marker' | 'line';
  shape?: MarkerShape;
  colour: string;
}

export interface Observations {
  defence: string[];
  attack: string[];
  setpiece: string[];
  kicking: string[];
}

export interface Snapshot {
  format: string;
  version: number;
  savedAt: string;
  team: string;
  opp: string;
  currentHalf: Half;
  idCounter: number;
  pendingKickId: number | null;
  clockSeconds: number;
  events: TagEvent[];
  maps: PitchMap[];
  activeMapId: string | null;
  observations: Observations;
  observationsTouched: boolean;
}

export type Stats = ReturnType<typeof computeStats>;
