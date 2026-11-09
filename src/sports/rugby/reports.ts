/* Rugby's reports: templates of blocks over its metrics (metrics.ts) and
   every sport's (report/common.ts). report/types.ts says what a block is. */

import type { ReportDef, SectionDef } from '../../report/types';
import { KICK_OUTCOMES } from '../../constants';

const KICK_ROWS = KICK_OUTCOMES.map(o => 'kick-'+o.key);

// The stats views' sections (Report's tiles, the Stats window, the text export).
const FLOW: SectionDef = {title: 'Match Flow', note: 'from Trace', metrics: ['possession', 'territory', 'zoneBall', 'inPlay', 'entriesTracked']};
const SCORING: SectionDef = {title: 'Scoring', metrics: ['tries', 'points', 'oppPoints', 'goals', 'penChoices']};
const DEFENCE: SectionDef = {title: 'Defence', metrics: ['tackles', 'papda', 'penalties', 'turnovers', 'oppCarries', 'gainlineConceded', 'oppLineBreaks', 'oppEntries']};
const ATTACK: SectionDef = {title: 'Attack', metrics: ['gainline', 'carries', 'lineBreaks', 'handling', 'entries', 'pointsPer22', 'ourPapda']};
const SET_PIECE: SectionDef = {title: 'Set Piece', metrics: ['lineouts', 'lineoutZones', 'scrums']};
const KICKING: SectionDef = {title: 'Kicking', metrics: ['kpao', 'kicks', ...KICK_ROWS, 'kick-none']};
const MEASURED: SectionDef = {title: 'Distance & Ruck Speed', note: 'from Details and Timing', metrics: ['carryDist', 'kickDist', 'kickTarget', 'ruckSpeed']};
export const STATS_SECTIONS = [FLOW, SCORING, DEFENCE, ATTACK, SET_PIECE, KICKING, MEASURED];

// The deck's slides: three columns, set piece and kicking sharing the third.
const DECK_COLUMNS: SectionDef[][] = [
  [DEFENCE],
  [ATTACK],
  [{title: 'Set Piece', metrics: ['lineouts', 'scrums']}, {title: 'Kicking from Hand', dense: true, metrics: ['kicks', 'kpao', ...KICK_ROWS]}],
];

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
