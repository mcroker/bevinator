/* A sport: everything about the game the app analyses, as config. The
   machinery (catalogue.ts, track.ts, infer.ts, stats.ts, …) is the same
   for every sport and reads what differs from here, through sport()
   (sports/index.ts). One module per sport (sports/rugby/, …). */

import type { DeadReason, Def, Section } from '../catalogue';
import type { Capture, Preset, ZoneKey } from '../types';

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

export interface Sport<T extends string = string, S extends string = string> {
  key: string;
  name: string;
  /** Every event type: its outcomes, details, buttons, which pass takes it. */
  catalogue: Record<T, Def>;
  /** Old files' type names, read as a type with an outcome and details. */
  legacy: Record<string, {type: T; outcome?: string; attrs?: Record<string, string>}>;
  /** The catalogue's sections, by name. */
  sections: Record<Section, string>;
  /** Types whose start and end are placed, for distances. */
  measured: T[];
  /** Why the ball goes dead, and how play restarts after each by the laws,
      most likely first (Check, infer.ts deadReasons). */
  deadReasons: Record<S, DeadReason>;
  /** Trace's zones along the pitch, from the end we attack. */
  zones: ZoneDef[];
  /** What each preset workflow captures (workflow.ts): its tabs, the types
      placed and named, the details left out. Functions, read once the
      catalogue is made. Custom starts from one of these. */
  workflows: Record<Preset, () => Capture>;
}
