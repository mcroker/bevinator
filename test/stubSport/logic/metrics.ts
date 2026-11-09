/* Its metrics (SportLogic.metrics), its score's detail and each side's line. */

import type { Metric } from '../../../src/sport-sdk';
import type { StubStats } from './stats';

export const METRICS: Metric<StubStats>[] = [{key: 'passes', label: 'Passes', value: s => s.passes}];
export const scoreDetail = () => '';
export const sideLine = (s: StubStats) => s.score.us+' scores';
