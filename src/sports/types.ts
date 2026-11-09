/* A sport: everything about the game the app analyses, as config. The
   machinery (catalogue.ts, track.ts, infer.ts, stats.ts, …) is the same
   for every sport and reads what differs from here, through sport()
   (sports/index.ts). One module per sport (sports/rugby/, …). */

import type { DeadReason, Def, RestartHow, Section } from '../catalogue';
import type { WordKey } from '../words';
import type { Capture, Preset, ZoneKey } from '../types';
import type { MarkerTool } from '../maps/tools';

/** How a share is coloured in a bar (statRows.ts): ours, theirs, lighter. */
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

/** Pitch maps drawn by hand. */
export interface SportMaps {
  /** The markers to place (their keys are stored in maps). */
  markers: MarkerTool[];
  /** The maps a new match starts with, by name. */
  defaults: string[];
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

export interface Sport<T extends string = string, S extends string = string> {
  key: string;
  name: string;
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
}
