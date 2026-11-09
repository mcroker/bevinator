/* Every test file: ids are counted rather than random, and the date is
   fixed, so a match played twice gives the same snapshots. */

import { beforeEach, vi } from 'vitest';
import { activateSport } from '../src/sports';

let n = 0;
export const resetIds = () => { n = 0; };

vi.mock('../src/ids', async orig => ({
  ...await orig<typeof import('../src/ids')>(),
  newId: () => 'id'+String(++n).padStart(4, '0'),
}));

// The sport's code, as startApp loads it in the builds.
await activateSport();

beforeEach(() => {
  resetIds();
  vi.useFakeTimers({toFake: ['Date']});
  vi.setSystemTime(new Date('2026-11-08T15:00:00Z'));
});
