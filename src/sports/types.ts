/* A sport: everything about the game the app analyses, as config. The
   machinery (catalogue.ts, track.ts, infer.ts, stats.ts, …) is the same
   for every sport and reads what differs from here, through sport()
   (sports/index.ts). One module per sport (sports/rugby/, …). */

import type { DeadReason, Def, RestartHow, Section } from '../catalogue';
import type { WordKey } from '../words';
import type { CardTeam, Capture, MarkerShape, MatchCard, MatchStats, Observations, PitchMap, Preset, Stoppage, TagEvent, TrackMark, ZoneKey } from '../types';
import type { Counter } from '../stats';
import type { Metric } from '../report/metric';
import type { ReportDef } from '../report/types';
import type { Engine, Guess } from '../engines/types';
import type { Why } from '../infer';
import type { MarkerTool } from '../maps/tools';
import type { PeriodWords } from '../periods';

/** A sport's periods (Sport.periods). */
export interface SportPeriods {
  count: number;
  /** Default: the count. */
  max?: number;
  /** Default 'each'. */
  swapEnds?: 'each' | 'half';
  /** Its own words for period n of count, where the count's aren't right (cricket's innings). */
  words?: (n: number, count: number) => PeriodWords;
}

/** How a share is coloured in a bar (a metric's `bar`, report/metric.ts): ours, theirs, lighter. */
export type BarTone = 'us' | 'us-light' | 'opp-light' | 'opp';

/** A stretch of the pitch Trace's position is given in, in order from the
    end we attack (map units, our attack up). */
export interface ZoneDef {
  key: ZoneKey;
  name: string;
  /** Its stretch of the pitch: the band drawn over the video. A click
      belongs to the first zone it's short of `to` (the last takes the rest). */
  from: number; to: number;
  /** Its colour in the territory bar. */
  tone: BarTone;
  /** Counts as territory (the opposition's half). */
  territory?: true;
  /** Getting the ball into it is an entry for this side (rugby's 22s). */
  entry?: 'us' | 'opp';
  /** Its word on the pad's location key, after our end's or theirs's colour ("Red 22"). */
  pad: string;
}

/** The pitch, in map units: 700 across by 1200 long (maps/tools.ts
    PITCH_W / PITCH_H), our attack up, halfway at 600. A sport's pitch is
    drawn to scale inside that frame. */
export interface SportPitch {
  /** Its markings as SVG (shared by the maps and the deck). */
  markings: () => string;
  /** "Show lines" over the video: the lines across the pitch (y) and along it (x). */
  lines: {across: number[]; along: number[]};
  /** Calibration's line either side of halfway (rugby's 22s): its name in
      the wizard and its messages, metres from halfway, and where it is
      drawn (y, the end we attack first). Halfway and it give the scale. */
  landmark: {name: string; metres: number; y: [number, number]};
}

/** A symbol on the maps drawn from the events: its key (stored on their items), name and look. */
export interface GenTool { key: string; name: string; shape?: MarkerShape; colour: string }

/** Pitch maps: those drawn by hand, and the symbols of those drawn from the events. */
export interface SportMaps {
  /** The markers to place (their keys are stored in maps). */
  markers: MarkerTool[];
  /** The maps a new match starts with, by name. */
  defaults: string[];
  /** The symbols its generated maps use (its code's `generatedMaps`), for their names in keys and labels. */
  generated: GenTool[];
}

/** A card on one of the web build's tagging tabs (ui/TagPanels.tsx): its
    event types' buttons (from the catalogue), each with its count. */
export interface WebCard {
  /** Its class, for styles.css. */
  cls?: string;
  title?: string;
  /** A short label after the title (KPAO). */
  tag?: string;
  types: string[];
  /** A card for one side: a type that's either side's gets only that side's buttons. */
  side?: 'us' | 'opp';
  tip?: string;
  /** Headed by that side's name and points, in place of a title (Scoring). */
  score?: 'us' | 'opp';
}
/** One of the web build's tagging tabs, by catalogue section. */
export interface WebPanel {
  cards: WebCard[];
  /** Its cards spread side by side (Scoring's two teams). */
  spread?: true;
}

/** How a sport reads its older files' event fields (sanitize.ts cleanEvent).
    Both are given the raw event as loaded (untrusted: what they return or
    set is still checked against the catalogue). */
export interface LegacyEvent {
  /** The outcome, when the event has none of its own. */
  outcome?: (type: string, raw: Record<string, unknown>) => unknown;
  /** Details (and the outcome they imply) from old fields, after today's are read. */
  attrs?: (type: string, given: Record<string, unknown>, e: {outcome?: string; attrs: Record<string, string>}) => void;
}

/** What one kind of a video source's marker means in this sport (beyond
    the halves, which are every sport's): the event Veo's engine suggests
    from it (engines/veo.ts), and its point in Trace's play, from its
    type's `restarts`, `stops` or `deadKick` (ext/cues.ts cueTrackMarks). */
export interface CueDef<T extends string = string> {
  /** The marker's label on the source (Veo's), matched without case. */
  label: string;
  /** Its markers' id group: veo-<group>-<Veo's tenth of a second>, stored
      (dismissed, accepted, veoTimes): keep it. Kinds may share one. */
  group: string;
  /** Seconds the marker sits ahead of the moment: its mark comes in later by this. */
  delay: number;
  /** The event it suggests. */
  type: T;
  /** Its suggestion's id: auto-<id>-<half>-<s>, stored: keep it. */
  id: string;
  /** An event of its type tagged within this many seconds already is it. */
  near: number;
  /** Its side from the end the camera faced (a score), else from who had
      the ball before; `after`: or at the marker of that kind before it (a
      conversion's try). Unknown, it's a question (`needs`). */
  side?: {after?: string};
  /** The outcome it's suggested with (a conversion: Veo marks the kick, not whether it went over). */
  outcome?: string;
  /** Details it's suggested with (rugby's conversion: a goal kick of kind Conversion). */
  attrs?: Record<string, string>;
}

export interface Sport<T extends string = string, S extends string = string> {
  key: string;
  name: string;
  /** Its periods (its data/periods.ts): how many a match has until its
      source says, the most it can have (extra time: a stored period past
      it is dropped, sanitize.ts cleanPeriod; the source's starts are
      capped there too), whether the ends change every period or only at
      half-time, and, if its periods aren't called halves, quarters or
      periods by their count (src/periods.ts), its own words for one. */
  periods: SportPeriods;
  /** What video sources call it, by source (Veo's match data: `sport: "football"`), lower case: a recording's sport (sportFromSource). */
  sources?: Record<string, string[]>;
  /** Every event type: its outcomes, details, buttons, which pass takes it. */
  catalogue: Record<T, Def>;
  /** Old files' type names, read as a type with an outcome and details. */
  legacy: Record<string, {type: T; outcome?: string; attrs?: Record<string, string>}>;
  /** Old files' event fields that no longer exist, read as today's. */
  legacyEvent?: LegacyEvent;
  /** The catalogue's sections, by name. */
  sections: Record<Section, string>;
  /** Types whose start and end are placed, for distances. */
  measured: T[];
  /** Its words in the shared screens (src/words.ts). */
  words: Record<WordKey, string>;
  /** The web build's tagging tabs, by section. */
  webPanels: Partial<Record<Section, WebPanel>>;
  /** For developing it: the dev harness's fake Veo markers (src/dev/harness.tsx), Veo's labels at video seconds. */
  dev?: {harnessMarkers?: {label: string; seconds: number}[]};
  /** Why the ball goes dead, and how play restarts after each by the laws,
      most likely first (Check, infer.ts deadReasons). */
  deadReasons: Record<S, DeadReason>;
  /** How play restarts, by a ball-live mark's `how` (catalogue.ts RestartHow). */
  restarts: Record<string, RestartHow>;
  /** Trace's zones along the pitch, from the end we attack. */
  zones: ZoneDef[];
  /** What each preset workflow captures (workflow.ts): its tabs, the types
      placed and named, the details left out. Functions, read once the
      catalogue is made. Custom starts from one of these. */
  workflows: Record<Preset, () => Capture>;
  /** The pitch: its markings, lines and calibration landmark. */
  pitch: SportPitch;
  /** Pitch maps drawn by hand: markers, and the maps a match starts with. */
  maps: SportMaps;
  /** Its keys, by action: the letters its catalogue's Tag buttons
      (`ptag.key`) and dead-ball reasons (`key`) name. Typed as shown (p
      and P are two keys); none may be the app's own (keys.ts APP_KEYS:
      a dev build says so). */
  keys: Record<string, string>;
  /** Per pass (its view key), the types it puts first: its tag pad's big
      buttons (`big`) and the types its list shows beside its own marks
      (`list`). Read by the passes that ask the sport (Check, Timing). */
  passes?: Partial<Record<string, {big?: T[]; list?: T[]}>>;
  /** What a video source's markers mean, by kind (a mark's `cue`), in the
      order they're matched. None: only the halves are read. */
  cues?: Record<string, CueDef<T>>;
}

/** A per-player number (players.ts playerStats): its field on a player's
    line, its words in the text export, its table heading, and the events
    of ours naming the player that count for it. */
export interface PlayerColumn { key: string; name: string; head: string; counts: (e: TagEvent) => boolean }

/** Its governing body's match card (the app's matchcard.ts keeps it on
    the match, sets our squad from our sheet and the names where blank,
    and checks the score against what was tagged). */
export interface MatchCardDef<S extends MatchStats = MatchStats> {
  /** What it is and does, in the Match card box's ⓘ. */
  tip: string;
  /** The files it reads, for the picker (`accept`), and their kind on its button ("PDF"). */
  accept: string;
  file: string;
  /** Reads it (rugby: the RFU's GMS PDF). Throws, with why, if it can't. */
  read: (bytes: Uint8Array) => Promise<MatchCard>;
  /** What a side's `tries` counts (a stored name), in the box. */
  scores: string;
  /** Words too common in its clubs' names to tell the sides apart ("rfc"). */
  noise?: string[];
  /** Where the card and what was tagged differ, besides the score: a phrase each. */
  check?: (s: S, us: CardTeam, them: CardTeam) => string[];
}

/* The sport's code (sportLogic(), sports/index.ts): its numbers, its
   reports, its suggestion engines and why the ball went dead. `S` is the
   sport's numbers (rugby's RugbyStats); shared code sees them as
   MatchStats, what every sport has. */
export interface SportLogic<S extends MatchStats = MatchStats> {
  /** Its numbers for a half's events (stats.ts adds Track's play, `flow`). */
  stats: (c: Counter) => Omit<S, 'flow'>;
  /** Its metrics: each of its numbers as every report shows it. */
  metrics: Metric<S>[];
  /** Its reports, templates over the metrics (report/types.ts). */
  reports: ReportDef[];
  /** How a side's points came, under its points. */
  scoreDetail: (s: S, side: 'us' | 'opp') => string;
  /** Observations drafted from the match's numbers and each period's, in order. */
  observations: (all: S, periods: S[]) => Observations;
  /** The observations' sections, headed (Report), and how the deck's
      observations slide groups them into its three columns. */
  observationSections: [string, string][];
  observationColumns: string[][];
  /** Each side's line under its name in the Stats window's head. */
  sideLine: (s: S, side: 'us' | 'opp') => string;
  /** The per-player numbers, in order. */
  players: PlayerColumn[];
  /** Its suggestion engines (beside Veo's, src/engines/veo.ts). */
  engines: Engine[];
  /** Why a dead ball went dead: every reason the evidence allows, likeliest first (Check). */
  deadReasons: (dead: TrackMark) => Why<Stoppage>[];
  /** The maps drawn from the events (maps/generated.ts). */
  generatedMaps: (evs: TagEvent[]) => PitchMap[];
  /** Blanks guessed on an event suggested from a source's marker (its
      `cues`), as it's made: rugby's set piece's put-in and winner. */
  cueGuess?: (e: TagEvent) => Guess | null;
  /** Its governing body's match card, if the app reads one. */
  matchCard?: MatchCardDef<S>;
}

/* A sport plugin: everything about one sport, from one module
   (sports/<sport>/index.ts), listed once in SPORTS (sports/index.ts).
   Its data is read as the app's modules load, so it's chosen first
   (useSport); its code reads the app, so it's loaded after them
   (activateSport, from startApp). `N` is its numbers. */
export interface SportPlugin<T extends string = string, S extends string = string, N extends MatchStats = MatchStats> extends Sport<T, S> {
  /** Its code: numbers, reports, engines and the rest (SportLogic). */
  logic: () => Promise<SportLogic<N>>;
}
