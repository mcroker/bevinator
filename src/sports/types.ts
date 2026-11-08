/* A sport: everything about the game the app analyses, as config. The
   machinery (catalogue.ts, track.ts, infer.ts, stats.ts, …) is the same
   for every sport and reads what differs from here, through sport()
   (sports/index.ts). One module per sport (sports/rugby/, …). */

import type { DeadReason, Def, Section } from '../catalogue';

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
}
