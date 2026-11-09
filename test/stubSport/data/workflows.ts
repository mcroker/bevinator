/* What each preset workflow captures (Sport.workflows). */

import type { Capture, Preset } from '../../../src/sport-sdk/data';

const capture = (): Capture => ({passes: ['setup', 'tag', 'review', 'stats'], locate: [], players: ['score'], off: []});

export const WORKFLOWS: Record<Preset, () => Capture> = {simple: capture, default: capture, full: capture};
