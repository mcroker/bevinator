/* The sport's reports (sportLogic().reports), as the workflow allows,
   and what of each goes to an output. */

import { sportLogic } from '../sports/logic';
import { meetsNeeds } from './needs';
import { shown, type Metric } from './metric';
import type { Block, Output, ReportDef, SectionDef } from './types';

/** The sport's reports the match's workflow can answer. */
export const availableReports = (): ReportDef[] => sportLogic().reports.filter(r => meetsNeeds(r.needs));

/** A report by id, else the first available (the match report). */
export const reportById = (id: string | undefined): ReportDef =>
  availableReports().find(r => r.id === id) ?? availableReports()[0] ?? sportLogic().reports[0];

/** A report's blocks for an output, in order. */
export const blocksFor = (r: ReportDef, out: Output): Block[] =>
  r.outputs.includes(out) ? r.blocks.filter(b => !b.in || b.in.includes(out)) : [];

/** A section as shown: its metrics the workflow can answer. */
export type ShownSection = Omit<SectionDef, 'metrics'> & {metrics: Metric[]};

/** A section's metrics the workflow can answer; null when none are. */
export function sectionShown(sec: SectionDef): ShownSection | null {
  const metrics = shown(sec.metrics);
  return metrics.length ? {...sec, metrics} : null;
}
/** Columns of sections, each left with what the workflow can answer. */
export const columnsShown = (cols: SectionDef[][]): ShownSection[][] =>
  cols.map(c => c.map(sectionShown).filter((s): s is ShownSection => s !== null)).filter(c => c.length);
