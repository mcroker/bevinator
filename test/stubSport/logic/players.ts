/* Its per-player numbers (SportLogic.players). */

import type { PlayerColumn } from '../../../src/sport-sdk';

export const PLAYER_COLUMNS: PlayerColumn[] = [{key: 'scores', name: 'scores', head: 'Sc', counts: e => e.type === 'score'}];
