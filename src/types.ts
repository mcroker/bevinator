import type { flowStats } from './stats';
import type { EventType, Stoppage } from './catalogue';

export type HalfNum = 1 | 2;
export type Half = HalfNum | 'all';

export type KickOutcomeKey =
  | 'entry22' | 'territorialGain' | 'turnoverWon' | 'points'
  | 'penaltyFor' | 'oppError' | 'ballRetained';

export type { EventType } from './catalogue';

/* One tag. The type says what happened (Phase 1); the outcome and details
   can come later (Phase 2). The types, outcomes and details are listed in
   catalogue.ts. */
export interface TagEvent {
  id: string;
  type: EventType;
  half: HalfNum;
  time: string;
  outcome?: string;                 // absent: not reviewed yet (when the type takes one)
  attrs?: Record<string, string>;   // details, e.g. {zone:'middle'}
  players?: {num: number; role?: string}[]; // reserved: Phase 3, players involved
  pos?: {x: number; y: number};     // Pass 4: where it started on the pitch, map units with our attack up
  end?: {x: number; y: number};     // Pass 4: where it ended (kicks and carries), for the distance
  needs?: string[];                 // details still to answer in Review (a stoppage's who, from Track)
  // Worked out from Track (infer.ts), not yet confirmed: stats ignore it
  // until it's accepted in Review. `from`: the Track mark an auto-made
  // turnover came from. `moved`: its time was moved by hand, so the rules
  // leave the time alone.
  auto?: {outcome?: string; attrs?: Record<string, string>; from?: string; rule?: string; moved?: true};  // rule: which one in infer.ts
  // What made it, kept for good: the engine that suggested it ('veo',
  // 'rugby': src/engines). Absent: tagged by hand. Whether it's still a
  // suggestion is `auto` (isSuggested); `auto.rule` names the rule.
  by?: string;
  // A suggestion decided: taken, or rejected and kept so its engine never
  // makes it again (counted nowhere; Restore makes it a suggestion again).
  verdict?: 'accepted' | 'rejected';
  // The fill rules whose guesses were rejected on this event (src/engines),
  // so they aren't guessed again.
  declined?: string[];
  link?: string;                    // a goal kick's try or penalty; an auto scoring event's goal kick
  dur?: number;                     // Pass 4: seconds it lasted (a ruck, from going to ground to the ball out)
  videoTime?: number; // seconds into the recording, when tagged against a video
}

export type TagMode = 'quick' | 'detailed';
/** The lists that can be spaced by time (ui/timeLayout.tsx). */
/** The match's workflow (workflow.ts): one of the sport's presets
    (`sport().workflows`), or Custom, its own Capture (`state.custom`).
    Older builds stored Simple as 'reduced' (read as 'simple'). */
export type Workflow = 'simple' | 'default' | 'full' | 'custom';
export type Preset = Exclude<Workflow, 'custom'>;

/** What a workflow captures: the tabs shown (view keys; Setup and Report
    always), the types Locate places (of those with the catalogue's
    `locate`), the types Players names (of PLAYER_TYPES), and the details
    not asked ('type.key', e.g. 'penalty.reason'). */
export interface Capture {
  passes: string[];
  locate: string[];
  players: string[];
  off: string[];
}

/* Pass 1 (track.ts): the state of play, as the points where it changes.
   Each lasts until the next change of the same kind, and an event takes
   its context from whatever holds at its moment. */
export type ZoneKey = 'opp22' | 'oppHalf' | 'ourHalf' | 'our22';
/** The kinds of moment a video source points out (ext/source.ts Cue). */
export const CUE_KINDS: readonly unknown[] = ['halfStart', 'halfEnd', 'try', 'conversion', 'lineout', 'scrum'];
export type CueKind = 'halfStart' | 'halfEnd' | 'try' | 'conversion' | 'lineout' | 'scrum';

export interface TrackMark {
  id: string;
  kind: 'zone' | 'ball' | 'clock' | 'period' | 'kick';
  value: string;        // zone: a ZoneKey; ball: live | dead; clock: on | off; period: start | end (of a half); kick: dead (a kick while the ball is dead)
  poss?: 'us' | 'opp';  // zone: who has the ball
  x?: number; y?: number; // zone: where the ball was clicked, map units with our attack up
  half: HalfNum;
  time: string;         // as shown, like an event's
  t: number;            // seconds: video time against a recording, else the match clock
  label?: string;       // only on marks lifted from Veo, or made from an event ("Try"), never stored
  event?: string;       // made from this event (track.ts marksIn: a try's dead ball, a set piece's restart), never stored
  cue?: CueKind;        // only on marks lifted from the video source's cues (ext/cues.ts), never stored
  veoT?: number;        // the same: Veo's own time (with its delay), when Confirm has corrected `t` (state.veoTimes)
  // ball dead: why, who gets the restart, how they took it. Its penalty,
  // free kick or handling error is found by time (track.ts whistleEvent);
  // `ev` is older builds' link to it, no longer read.
  reason?: Stoppage;
  to?: 'us' | 'opp';
  option?: string;
  ev?: string;
  // ball live (a position, or a plain ball-live): how play restarted, when
  // it was a restart rather than a click: a key of the sport's RESTART_HOWS
  how?: string;
  tv?: 'no';            // a position: its suggested turnover was dismissed
}

export type { Stoppage };

/** Where tag times come from when tagging against a recording rather than
    the match clock. */
export interface TimeSource {
  label(): string;      // shown and stored as the event time, mm:ss
  labelAt?(seconds: number): string; // the same, for another point in the recording
  seconds(): number;    // position in the recording
  seek(seconds: number): void;
  play?(): void;
  pause?(): void;
  playing?(): boolean;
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
  date?: string;  // YYYY-MM-DD
  /** The sport (sports/index.ts SportKey); missing: rugby, as every file before it. */
  sport?: string;
  time?: string;  // HH:MM, kick-off
  currentHalf: Half;
  pendingKickId: string | null;
  clockSeconds: number;
  events: TagEvent[];
  marks?: TrackMark[];
  maps: PitchMap[];
  activeMapId: string | null;
  observations: Observations;
  observationsTouched: boolean;
  tagMode?: TagMode;
  workflow?: Workflow | 'reduced';
  /** Custom's settings (workflow 'custom'). */
  custom?: Capture | null;
  genInDeck?: Record<string, boolean>;
  squad?: Player[];
  dismissed?: string[];
  accepted?: string[];
  veoTimes?: Record<string, number>;
  /** Older builds: the types Players asked about (now the workflow's `players`). */
  playerTypes?: string[];
  camera?: CameraSetup;
  card?: MatchCard | null;
  summary?: string;
  progress?: Record<string, number>;  // how far each pass has played the video (state.progress)
}

/** The recording's camera, set in the extension: the calibration that
    places clicks on the pitch (projection.ts) and which end we attack in
    the first half, camera-relative. On the match, so everyone tagging the
    recording shares it. */
export interface CameraSetup {
  cal?: {halfX: number; halfZ: number; angle: number; perMetre: number; near?: number};
  /** The calibration's clicks on Veo's ground (projection.ts CalPoint), so
      they can be shown and dragged later. Older builds have only `cal`. */
  pts?: Partial<Record<'halfNear' | 'halfFar' | 'left22' | 'right22' | 'touch', {x: number; z: number}>>;
  attack?: 'left' | 'right';
}

/** Pass 6: a shirt number on the day, and the name to show for it. */
export interface Player { num: number; name: string }

/** The RFU match card, imported from its PDF (matchcard.ts): optional, an
    extra beside the tagging. Each side's sheet, points and tries as the
    clubs confirmed them, and the scoring sequence when it was filled in. */
export interface MatchCard {
  date: string;
  home: CardTeam;
  away: CardTeam;
  ours: 'home' | 'away';
  scoring: {min: number; text: string; score: string}[];
}
export interface CardTeam { name: string; pts: number | null; tries: number | null; players: (Player & {fr?: boolean})[] }

/** Track's play over a half (stats.ts flowStats): ball in play,
    possession, time per zone. The same for every sport. */
export type FlowStats = ReturnType<typeof flowStats>;
/** What every sport's numbers have, so code that is every sport's can
    read them: the score, and how many events are still to review. */
export interface SportNumbers { score: {us: number; opp: number}; toReview: number }
/* A half's numbers (stats.ts computeStats) as shared code sees them: the
   sport's own numbers are there too (rugby's: RugbyStats), read only by
   the sport's metrics, observations and hooks. */
export type MatchStats = SportNumbers & {flow: FlowStats};
