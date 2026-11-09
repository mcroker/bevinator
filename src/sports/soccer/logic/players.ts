/* Football's per-player numbers: what each named player's events count for
   (players.ts playerStats), and how the reports head them. Keys are the
   lines' fields: keep them. */

import type { PlayerColumn } from '../../../sport-sdk';

export const PLAYER_COLUMNS: PlayerColumn[] = [
  {key: 'goals', name: 'goals', head: 'Goals', counts: e => e.type === 'goal'},
  {key: 'shots', name: 'shots', head: 'Shots', counts: e => e.type === 'shot'},
  {key: 'passes', name: 'passes', head: 'Passes', counts: e => e.type === 'pass' || e.type === 'cross'},
  {key: 'tackles', name: 'tackles won', head: 'Tackles', counts: e => e.type === 'tackle' && e.outcome !== 'lost'},
  {key: 'fouls', name: 'fouls', head: 'Fouls', counts: e => e.type === 'foul'},
];
