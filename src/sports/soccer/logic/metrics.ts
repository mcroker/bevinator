/* Football's metrics: each of its numbers (stats.ts) as every report shows
   it, defined once (report/metric.ts says what a metric is). The score and
   Trace's play are every sport's (report/common.ts). */

import { or, pc, plural, type Metric as M } from '../../../sport-sdk';
import type { SoccerStats } from './stats';

type Metric = M<SoccerStats>;
const versus = (a: number, b: number) => a+' – '+b;

/** How each side's points came, under its points: goals are all there is. */
export const scoreDetail = (s: SoccerStats, side: 'us' | 'opp') => plural(side === 'us' ? s.goals : s.oppGoals, 'goal');
/** Each side's line under its name in the Stats window: its shots. */
export const sideLine = (s: SoccerStats, side: 'us' | 'opp') => plural(side === 'us' ? s.shots : s.oppShots, 'shot');

export const METRICS: Metric[] = [
  // Attack
  {key: 'shots', label: 'Shots', value: s => versus(s.shots, s.oppShots), sub: () => 'ours – theirs',
    about: 'ours – theirs', define: 'Shots by each side, on target or not.'},
  {key: 'onTarget', label: 'Shots on Target', tone: 'pos', value: s => pc(s.shotPct),
    sub: s => s.shotsReviewed ? s.onTarget+' of '+s.shotsReviewed+' (theirs '+s.oppOnTarget+')' : s.shots ? 'shots still to review' : 'no shots tagged',
    about: 'ours on target', define: 'Our shots on target as a share of our shots with an outcome.'},
  {key: 'passing', label: 'Pass Completion', tone: 'pos', value: s => pc(s.passPct),
    sub: s => s.passDone + s.passMissed ? s.passDone+'/'+(s.passDone + s.passMissed)+' complete' : s.passes ? 'passes still to review' : 'no passes tagged',
    about: 'completed of attempted', define: 'Our completed passes as a share of our passes with an outcome.'},
  {key: 'crosses', label: 'Crosses', value: s => s.crosses, sub: s => s.crossDone+' found a team-mate', minor: true,
    about: 'ours', define: 'Our crosses, and those that found a team-mate.'},
  {key: 'dribbles', label: 'Dribbles', value: s => s.dribbles, sub: s => s.dribbleWon+' beat a player', minor: true,
    about: 'ours', define: 'Our take-ons, and those that beat a player.'},
  {key: 'corners', label: 'Corners', value: s => versus(s.corners, s.oppCorners), sub: () => 'ours – theirs',
    about: 'ours – theirs', define: 'Corners taken by each side.'},

  // Defence
  {key: 'tackles', label: 'Tackles Won', tone: 'pos', value: s => pc(s.tacklePct),
    sub: s => s.tackleWon + s.tackleLost ? s.tackleWon+'/'+(s.tackleWon + s.tackleLost)+' won' : s.tackles ? 'tackles still to review' : 'no tackles tagged',
    about: 'won of attempted', define: 'Our tackles that won the ball, as a share of those with an outcome.'},
  {key: 'interceptions', label: 'Interceptions', value: s => s.interceptions, about: 'ours', define: 'Passes we cut out.'},
  {key: 'ppda', label: 'PPDA', value: s => or(s.ppda), sub: s => s.defActions ? s.oppPasses+' passes / '+s.defActions+' defensive actions' : 'no defensive actions',
    about: 'their passes per our defensive action', define: 'Their passes per tackle, interception or foul of ours. Low means a pressing defence.'},
  {key: 'clearances', label: 'Clearances & Saves', value: s => s.clearances+' / '+s.saves, sub: () => 'clearances / saves', minor: true,
    about: 'ours', define: 'Our clearances, and our keeper\'s saves.'},

  // Discipline
  {key: 'fouls', label: 'Fouls Committed', tone: 'neg', value: s => s.fouls, sub: s => s.foulsWon+' won',
    about: 'discipline', define: 'Fouls given against us, and those against them.'},
  {key: 'cards', label: 'Cards', tone: 'neg', value: s => s.yellows+'Y '+s.reds+'R', sub: s => 'theirs '+s.oppYellows+'Y '+s.oppReds+'R',
    about: 'ours', define: 'Yellow and red cards shown to us, and to them.'},
  {key: 'offsides', label: 'Offsides', value: s => versus(s.offsides, s.oppOffsides), sub: () => 'ours – theirs', minor: true,
    about: 'ours – theirs', define: 'Times each side was caught offside.'},
  {key: 'penalties', label: 'Penalty Kicks', value: s => versus(s.penalties, s.oppPenalties), sub: s => s.penScored+' of ours scored',
    about: 'ours – theirs', define: 'Penalty kicks taken by each side, and ours scored.'},
];
