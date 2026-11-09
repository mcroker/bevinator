/* Golden tests on match files: each in test/fixtures is loaded as a match
   file and run through the suggestion rules, and what the app works out
   from it is snapshotted (outputs.ts). A refactor that shouldn't change
   behaviour must leave every snapshot as it is.

   A fixture is a match file saved from Report (<name>.json), optionally with
   Veo's markers as Trace's marks (<name>.veo.json: an array of TrackMarks,
   state.external), which match files don't keep. */

import { describe, test } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { applySnapshot } from '../../../persistence';
import { suggestFromTrack } from '../../../engines';
import { setExternalMarks } from '../../../track';
import { snapshotOutputs } from '../../../../test/outputs';
import type { TrackMark } from '../../../types';

const DIR = join(__dirname, 'fixtures');
const fixtures = readdirSync(DIR).filter(f => f.endsWith('.json') && !f.endsWith('.veo.json')).map(f => f.slice(0, -5));

describe.each(fixtures)('%s', name => {
  test('outputs', async () => {
    applySnapshot(JSON.parse(readFileSync(join(DIR, name+'.json'), 'utf8')));
    const veo = join(DIR, name+'.veo.json');
    setExternalMarks(existsSync(veo) ? JSON.parse(readFileSync(veo, 'utf8')) as TrackMark[] : []);
    // As the Veo tab does on every change, until the rules settle.
    for(let i = 0; i < 10 && suggestFromTrack(); i++);
    await snapshotOutputs(join(__dirname, '__snapshots__'), name);
  });
});
