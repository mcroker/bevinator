/* What a report or a metric needs the match's workflow to capture
   (workflow.ts capture()), so a report shows only what the workflow can
   answer: Match Flow needs Trace, ruck speed Timing, a player report
   players named. A report that needs what isn't captured isn't offered;
   a metric isn't shown, and a section left empty goes with it. */

import { capture } from '../workflow';
import type { Capture } from '../types';

export interface Needs {
  /** Passes (tabs) the workflow must have, by key (`track`, `rucks`, `players`, …). */
  passes?: string[];
  /** Players named for at least one type. */
  players?: boolean;
  /** Types it must place (Details' Where). */
  locate?: string[];
  /** Details it mustn't leave out, as 'type.key'. */
  details?: string[];
}

export function meetsNeeds(n: Needs | undefined, c: Capture = capture()): boolean {
  if(!n) return true;
  return (n.passes ?? []).every(p => c.passes.includes(p))
    && (!n.players || c.players.length > 0)
    && (n.locate ?? []).every(t => c.locate.includes(t))
    && (n.details ?? []).every(d => !c.off.includes(d));
}
