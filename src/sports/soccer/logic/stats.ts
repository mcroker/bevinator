/* Football's numbers: everything its reports show, worked out once from
   the period's events (stats.ts computeStats adds Trace's play, `flow`).
   Ratios that depend on an outcome count only events that have one. */

import { needsReview, type Counter, type FlowStats } from '../../../sport-sdk';

const pct = (a: number, b: number) => b ? Math.round((a / b) * 100) : null;

export function soccerStats({evs, count}: Counter){
  const us = {side: 'us'}, opp = {side: 'opp'};
  // Only goals score: a penalty kick or a shot that went in is tagged as a goal too.
  const goals = count('goal', undefined, us), oppGoals = count('goal', undefined, opp);

  const shots = count('shot', undefined, us), oppShots = count('shot', undefined, opp);
  const onTarget = count('shot', 'onTarget', us), oppOnTarget = count('shot', 'onTarget', opp);
  const shotsReviewed = onTarget + count('shot', 'offTarget', us) + count('shot', 'blocked', us);

  const passDone = count('pass', 'complete', us), passMissed = count('pass', 'incomplete', us);
  const passes = count('pass', undefined, us), oppPasses = count('pass', undefined, opp);
  const passPct = pct(passDone, passDone + passMissed);

  const crosses = count('cross', undefined, us), crossDone = count('cross', 'complete', us);
  const dribbles = count('dribble', undefined, us), dribbleWon = count('dribble', 'beat', us);

  const tackleWon = count('tackle', 'won', us), tackleLost = count('tackle', 'lost', us);
  const tackles = count('tackle', undefined, us), tacklePct = pct(tackleWon, tackleWon + tackleLost);
  const interceptions = count('interception', undefined, us);
  const clearances = count('clearance', undefined, us), saves = count('save', undefined, us);

  // Their passes per our defensive action (tackles, interceptions, fouls): low is a pressing defence.
  const defActions = tackles + interceptions + count('foul', undefined, us);
  const ppda = defActions ? (oppPasses / defActions).toFixed(1) : null;

  const fouls = count('foul', undefined, us), foulsWon = count('foul', undefined, opp);
  const offsides = count('offside', undefined, us), oppOffsides = count('offside', undefined, opp);
  const yellows = count('card', 'yellow', us), reds = count('card', 'red', us);
  const oppYellows = count('card', 'yellow', opp), oppReds = count('card', 'red', opp);

  const corners = count('corner', undefined, us), oppCorners = count('corner', undefined, opp);
  const freeKicks = count('freeKick', undefined, us), oppFreeKicks = count('freeKick', undefined, opp);
  const penalties = count('penalty', undefined, us), penScored = count('penalty', 'scored', us);
  const oppPenalties = count('penalty', undefined, opp);

  const toReview = evs.filter(needsReview).length;
  return {
    score: {us: goals, opp: oppGoals}, toReview,
    goals, oppGoals, shots, oppShots, onTarget, oppOnTarget, shotsReviewed, shotPct: pct(onTarget, shotsReviewed),
    passes, oppPasses, passDone, passMissed, passPct, crosses, crossDone, dribbles, dribbleWon,
    tackles, tackleWon, tackleLost, tacklePct, interceptions, clearances, saves, defActions, ppda,
    fouls, foulsWon, offsides, oppOffsides, yellows, reds, oppYellows, oppReds,
    corners, oppCorners, freeKicks, oppFreeKicks, penalties, penScored, oppPenalties,
  };
}

export type SoccerStats = ReturnType<typeof soccerStats> & {flow: FlowStats};
