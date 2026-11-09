/* Football's reports: templates of blocks over its metrics (metrics.ts) and
   every sport's (report/common.ts). report/types.ts says what a block is. */

import type { ReportDef, SectionDef } from '../../../sport-sdk';

const FLOW: SectionDef = {title: 'Match Flow', note: 'from Trace', metrics: ['possession', 'territory', 'zoneBall', 'inPlay', 'entriesTracked']};
const SCORING: SectionDef = {title: 'Scoring', metrics: ['points', 'oppPoints', 'shots', 'onTarget']};
const ATTACK: SectionDef = {title: 'Attack', metrics: ['passing', 'crosses', 'dribbles', 'corners']};
const DEFENCE: SectionDef = {title: 'Defence', metrics: ['tackles', 'interceptions', 'ppda', 'clearances']};
const DISCIPLINE: SectionDef = {title: 'Discipline', metrics: ['fouls', 'cards', 'offsides', 'penalties']};
export const STATS_SECTIONS = [FLOW, SCORING, ATTACK, DEFENCE, DISCIPLINE];

// The deck: three columns.
const DECK_COLUMNS: SectionDef[][] = [[SCORING], [ATTACK, DEFENCE], [DISCIPLINE]];

export const REPORTS: ReportDef[] = [
  {id: 'match', name: 'Match report', outputs: ['view', 'window', 'text', 'deck'],
    tip: 'Every number for the match and each half: the tiles here and the Stats window; the text summary (each half, the match, the players, the event log); and the deck (half 1 against half 2, the full match, the observations, the maps).',
    blocks: [
      {kind: 'head', in: ['window', 'text']},
      {kind: 'summary', in: ['text']},
      {kind: 'stats', columns: STATS_SECTIONS.map(s => [s]), in: ['view', 'window', 'text']},
      {kind: 'players', in: ['view', 'text']},
      {kind: 'eventLog', in: ['text']},
      {kind: 'compare', periods: [1, 2], columns: DECK_COLUMNS, in: ['deck']},
      {kind: 'stats', period: 'all', columns: DECK_COLUMNS, in: ['deck']},
      {kind: 'observations', in: ['deck']},
      {kind: 'maps', in: ['deck']},
    ]},
  {id: 'player', name: 'Player report', outputs: ['view', 'text'], needs: {players: true, passes: ['players']},
    tip: 'One player\'s numbers for the match and each half, and every event naming them. With no player chosen, the text has every named player in turn.',
    blocks: [
      {kind: 'head', in: ['text']},
      {kind: 'player'},
    ]},
];
