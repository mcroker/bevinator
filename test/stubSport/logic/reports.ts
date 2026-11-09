/* Its reports (SportLogic.reports). */

import type { ReportDef } from '../../../src/sport-sdk';

export const REPORTS: ReportDef[] = [{id: 'match', name: 'Match report', tip: 'Every number.', outputs: ['view', 'window', 'text', 'deck'], blocks: [
  {kind: 'head', in: ['window', 'text']},
  {kind: 'stats', columns: [[{title: 'Scoring', metrics: ['points', 'oppPoints']}], [{title: 'Play', metrics: ['passes', 'possession']}]], in: ['view', 'window', 'text']},
  {kind: 'eventLog', in: ['text']},
  {kind: 'stats', period: 'all', columns: [[{title: 'Play', metrics: ['passes']}]], in: ['deck']},
]}];
