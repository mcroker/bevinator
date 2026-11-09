/* What Veo's markers mean (Sport.cues). */

import type { CueDef } from '../../../src/sport-sdk/data';
import type { StubType } from './catalogue';

// Veo's Goal marker: a score, its side from the camera else who had the ball.
export const CUES: Record<string, CueDef<StubType>> = {goal: {label: 'Goal', group: 'goal', delay: 2, type: 'score', id: 'goal', near: 30, side: {}}};
