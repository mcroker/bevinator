/* The sport SDK, data half: what a sport's data modules may import (its
   catalogue, reasons, zones, words, workflows, pitch, maps: everything
   sports/<sport>/index.ts loads with it). Types, and values from leaf
   modules only: the data is read as the app's modules load, so a runtime
   import of the app from here would be read before it was made.

   A sport imports from the app only through this and ./index.ts
   (test/unit/sdk.test.ts checks). */

export type {
  BarTone, CueDef, SportPeriods, GenTool, LegacyEvent, MatchCardDef, PlayerColumn, Sport, SportLogic, SportMaps, SportPitch, SportPlugin, WebCard, WebPanel, ZoneDef,
} from '../sports/types';
export type {
  AskField, AttrDef, DeadReason, Def, OutcomeDef, PTagDef, QuickDef, Rel, Restart, RestartHow, Section, Side, Step, Tone, When, WinnerDef,
} from '../catalogue';
export type { CardTeam, Capture, FlowStats, MarkerShape, MatchCard, PeriodNum, MapItem, MatchStats, Observations, PitchMap, Preset, Stoppage, TagEvent, TrackMark } from '../types';
export type { WordKey } from '../words';
export type { ReportDef, SectionDef } from '../report/types';
export type { Metric } from '../report/metric';
export type { MarkerTool } from '../maps/tools';

export { US_THEM } from '../sports/common';
