/* Rugby's per-player numbers: what each named player's events count for
   (players.ts playerStats), and how the reports head them. Keys are the
   lines' fields (and the snapshots'): keep them. */

import { attrOf } from '../../catalogue';
import type { PlayerColumn } from '../types';

export const PLAYER_COLUMNS: PlayerColumn[] = [
  {key: 'tackles', name: 'tackles', head: 'Tackles', counts: e => e.type === 'tackle' && e.outcome !== 'missed'},
  {key: 'missed', name: 'missed', head: 'Missed', counts: e => e.type === 'tackle' && e.outcome === 'missed'},
  {key: 'carries', name: 'carries', head: 'Carries', counts: e => e.type === 'carry'},
  {key: 'kicks', name: 'kicks', head: 'Kicks', counts: e => e.type === 'kick'},
  // A carry's line break outcome is one, as a Line Break tagged is.
  {key: 'lineBreaks', name: 'line breaks', head: 'Breaks', counts: e => (e.type === 'carry' && e.outcome === 'lineBreak') || e.type === 'lineBreak'},
  {key: 'turnovers', name: 'turnovers won', head: 'T/O won', counts: e => e.type === 'turnover' && e.outcome === 'won'},
  {key: 'errors', name: 'handling errors', head: 'Errors', counts: e => e.type === 'handlingError' && attrOf(e, 'side') === 'us'},
];
