/* Football's observations: a rules engine, not a language model. It reads
   the numbers (the match, and each half) and drafts bullets to edit rather
   than a blank page. */

import type { Observations } from '../../../sport-sdk';
import type { SoccerStats as Stats } from './stats';

/** The observations' sections, headed (Report), and how the deck's slide groups them into its three columns. */
export const OBSERVATION_SECTIONS: [string, string][] = [['attack', 'Attack'], ['defence', 'Defence'], ['setpiece', 'Set Pieces'], ['discipline', 'Discipline']];
export const OBSERVATION_COLUMNS: string[][] = [['attack'], ['defence'], ['setpiece', 'discipline']];

/* Football has two halves: the first period's numbers against the second's. */
export function soccerObservations(s: Stats, [a, b]: Stats[]): Observations {
  const A: string[] = [], D: string[] = [], S: string[] = [], X: string[] = [];
  if(s.shots){
    A.push(s.shots+' shots, '+s.onTarget+' on target'+(s.shotPct != null ? ' ('+s.shotPct+'%)' : '')+', for '+s.goals+' goal'+(s.goals === 1 ? '' : 's')+'.');
    if(s.oppShots > s.shots) A.push('They had more shots ('+s.oppShots+' to '+s.shots+'): where did ours come from, and theirs?');
  }
  if(s.passPct != null) A.push('Pass completion '+s.passPct+'%'+(a && b && a.passPct != null && b.passPct != null && a.passPct !== b.passPct
    ? ', '+a.passPct+'% in the first half and '+b.passPct+'% in the second.' : '.'));
  if(s.tacklePct != null) D.push('Tackles won '+s.tacklePct+'% ('+s.tackleWon+' of '+(s.tackleWon + s.tackleLost)+').');
  if(s.ppda) D.push('PPDA '+s.ppda+': '+(Number(s.ppda) < 8 ? 'a pressing defence.' : Number(s.ppda) > 15 ? 'they had time on the ball.' : 'a mid block.'));
  if(s.corners || s.oppCorners) S.push('Corners '+s.corners+' – '+s.oppCorners+'.');
  if(s.fouls) X.push(s.fouls+' foul'+(s.fouls === 1 ? '' : 's')+' committed'+(s.yellows || s.reds ? ', '+s.yellows+' yellow and '+s.reds+' red' : '')+'.');
  return {attack: A, defence: D, setpiece: S, discipline: X};
}
