/* The pitch (Sport.pitch): no markings, one line, a landmark for calibration. */

import type { SportPitch } from '../../../src/sport-sdk/data';

export const PITCH: SportPitch = {markings: () => '', lines: {across: [600], along: []}, landmark: {name: 'Line', metres: 20, y: [400, 800]}};
