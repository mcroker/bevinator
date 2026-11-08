/* ---------------------------------------------------------------
   STATS
   The one place the match's numbers come from: the tagged events and
   Track's play (flowStats). Every view and report reads them from here
   and works nothing out for itself. Per-player numbers are players.ts's
   playerStats. Each is worked out once per change (perVersion).
---------------------------------------------------------------- */

import { state } from './state';
import { perVersion } from './store';
import { KICK_OUTCOMES } from './constants';
import { attrOf, def, fits, isSuggested, metresGained, metresLong, needsReview } from './catalogue';
import { awardedAt, ballTracked, isSetPieceRestart, marksIn, setPieceWinner, setPieceZone, trackedEntries, ZONES, type Context } from './track';
import type { EventType, Half, HalfNum, KickOutcomeKey, TagEvent, ZoneKey } from './types';

const pct = (a: number, b: number) => b ? Math.round((a / b) * 100) : null;

/* Time between Track's marks, attributed to what held, up to the half's
   end (marked in Track). Without an end, a half's last span has nothing
   to close it and isn't counted. */
function flowStats(half: Half){
  const halves: HalfNum[] = half === 'all' ? [1, 2] : [half];
  let total = 0, live = 0, clockOff = 0;
  const poss = {us: 0, opp: 0, none: 0};
  const zone = Object.fromEntries(ZONES.map(z => [z.key, {us: 0, opp: 0, none: 0}])) as Record<ZoneKey, {us: number; opp: number; none: number}>;
  let zoneUnknown = 0;
  for(const h of halves){
    const ms = marksIn(h);
    // Dead before kick-off where the ball is tracked; else all of it counts.
    const c: Context = {ball: ballTracked(h) ? 'dead' : 'live', clock: 'on'};
    for(let i = 0; i < ms.length; i++){
      const m = ms[i];
      if(m.kind === 'zone'){ c.zone = m.value as ZoneKey; c.poss = m.poss; c.ball = 'live'; c.clock = 'on'; }
      else if(m.kind === 'ball'){
        c.ball = m.value === 'dead' ? 'dead' : 'live';
        // As contextAt: unknown after a stoppage, a set piece's confirmed winner's, where it was.
        if(m.value === 'dead' || isSetPieceRestart(m)) c.poss = setPieceWinner(m);
        const z = setPieceZone(m);
        if(z) c.zone = z;
        if(awardedAt(m)) c.ball = 'dead';
      }
      else if(m.kind === 'clock') c.clock = m.value === 'off' ? 'off' : 'on';
      // After the final whistle nothing more counts towards the half.
      else if(m.value === 'end') break;
      const next = ms[i + 1];
      if(!next) break;
      const d = next.t - m.t;
      total += d;
      if(c.clock === 'off') clockOff += d;
      if(c.ball !== 'live') continue;
      live += d;
      const who = c.poss ?? 'none';
      poss[who] += d;
      if(c.zone && zone[c.zone]) zone[c.zone][who] += d; else zoneUnknown += d;
    }
  }
  // Each zone's share of the ball-in-play time whose zone is known, and our share of the ball there.
  const placed = live - zoneUnknown;
  const zones = Object.fromEntries(ZONES.map(z => {
    const t = zone[z.key], secs = t.us + t.opp + t.none;
    return [z.key, {secs, us: t.us, opp: t.opp, pct: pct(secs, placed), usPct: pct(t.us, t.us + t.opp)}];
  })) as Record<ZoneKey, {secs: number; us: number; opp: number; pct: number | null; usPct: number | null}>;
  const ent = halves.flatMap(h => trackedEntries(h));
  return {
    tracked: state.marks.some(m => halves.includes(m.half)),
    total, live, livePct: pct(live, total),
    possSecs: poss,
    possPct: pct(poss.us, poss.us + poss.opp),
    oppPossPct: pct(poss.opp, poss.us + poss.opp),
    zones, zoneUnknownSecs: zoneUnknown,
    // Time in the zones that count as territory (rugby: their half), whoever had the ball.
    territoryPct: pct(ZONES.filter(z => z.territory).reduce((n, z) => n + zone[z.key].us + zone[z.key].opp + zone[z.key].none, 0), placed),
    clockOff,
    entries: ent.filter(x => x.side === 'us').length,
    oppEntries: ent.filter(x => x.side === 'opp').length,
  };
}

/* Ratios that depend on an outcome count only events that have one, so a
   match tagged in Detailed mode reads right as it's reviewed. Counts that
   don't depend on the outcome (tackle attempts for PAPDA, kicks tagged)
   take every event. */
function inHalf(half: Half): TagEvent[] {
  return state.events.filter(e => (half==='all' || e.half===half) && !isSuggested(e));
}

export const computeStats = perVersion((half: Half) => {
  const evs = inHalf(half);
  const count = (type: EventType, outcome?: string, attrs?: Record<string, string>) =>
    evs.filter(e => fits(e, type, outcome, attrs)).length;
  const countBy = (type: EventType, key: string, outcome?: string, attrs?: Record<string, string>) => {
    const out: Record<string, number> = {};
    for(const e of evs) if(fits(e, type, outcome, attrs)){ const v = attrOf(e, key); if(v) out[v] = (out[v] || 0) + 1; }
    return out;
  };

  // Our tackles; theirs (from the extension's possession-aware Tag pane) count as their tackle attempts.
  const tackleMade = count('tackle', 'made', {side:'us'});
  const tackleMissed = count('tackle', 'missed', {side:'us'});
  const tackleTotal = tackleMade + tackleMissed;
  const tacklePct = tackleTotal ? Math.round((tackleMade/tackleTotal)*100) : null;

  const turnoverWon = count('turnover', 'won');
  const turnoverLost = count('turnover', 'lost');
  // Ours only: the other side's (from Track's stoppages) are counted apart.
  const penalties = count('penalty', undefined, {side:'us'});
  const penaltiesWon = count('penalty', undefined, {side:'opp'});
  const freeKicks = count('freeKick', undefined, {side:'us'});
  const oppPass = count('oppPass');
  // Every tackle tagged, reviewed or not: PAPDA doesn't need the outcome.
  const tackleAttempts = count('tackle', undefined, {side:'us'});
  const papda = tackleAttempts ? (oppPass/tackleAttempts).toFixed(1) : null;

  const ourPass = count('ourPass');
  const oppTackleAttempt = count('oppTackleAttempt') + count('tackle', undefined, {side:'opp'});
  const ourPapda = oppTackleAttempt ? (ourPass/oppTackleAttempt).toFixed(1) : null;

  const ourTry = count('try', undefined, {side:'us'});
  const ourConv = count('conversion', 'made', {side:'us'});
  const ourPen = count('ourPen');
  const ourDrop = count('dropGoal', 'made', {side:'us'});
  const ourPoints = (ourTry*5) + (ourConv*2) + (ourPen*3) + (ourDrop*3);

  const oppTry = count('try', undefined, {side:'opp'});
  const oppConv = count('conversion', 'made', {side:'opp'});
  const oppPen = count('oppPen');
  const oppDrop = count('dropGoal', 'made', {side:'opp'});
  const oppPoints = (oppTry*5) + (oppConv*2) + (oppPen*3) + (oppDrop*3);

  // A carry's Line Break outcome (Pass 2's one Carry button) is past the
  // gainline too, and a line break alongside the separate Line Break type.
  const carryBreaks = count('carry', 'lineBreak');
  const gainlineMade = count('carry', 'gainline') + carryBreaks;
  const gainlineNo = count('carry', 'noGainline');
  const carries = gainlineMade + gainlineNo;
  const gainlinePct = carries ? Math.round((gainlineMade/carries)*100) : 0;

  const handlingErrors = count('handlingError', undefined, {side:'us'});
  const oppHandlingErrors = count('handlingError', undefined, {side:'opp'});
  const handlingPer100 = carries ? ((handlingErrors/carries)*100).toFixed(0) : null;

  const lineBreaks = count('lineBreak') + carryBreaks;
  const lineBreakPct = carries ? Math.round((lineBreaks/carries)*100) : null;

  // 22m entries split by how the ball got there: the entry events
  // (suggested from Track's positions by infer.ts, counted once accepted),
  // carried or kicked (`via`), and our kicks with the entry outcome.
  const entriesCarry = count('entry22', undefined, {side:'us', via:'carry'});
  const entriesKick = count('entry22', undefined, {side:'us', via:'kick'}) + count('kick', 'entry22', {by:'us'});
  const oppEntries = count('entry22', undefined, {side:'opp'});
  const entries = entriesCarry + entriesKick;
  const pointsPer22 = entries ? (ourPoints/entries).toFixed(1) : null;
  const entriesSplit = entries ? (entriesCarry+' carry, '+entriesKick+' kick') : '';

  const oppCarryBreaks = count('oppCarry', 'lineBreak');
  const gainlineConceded = count('oppCarry', 'gainline') + oppCarryBreaks;
  const oppNoGainline = count('oppCarry', 'noGainline');
  const oppCarries = gainlineConceded + oppNoGainline;
  const gainlineConcededPct = oppCarries ? Math.round((gainlineConceded/oppCarries)*100) : null;
  const oppLineBreak = count('oppLineBreak') + oppCarryBreaks;
  const oppLineBreakPct = oppCarries ? Math.round((oppLineBreak/oppCarries)*100) : null;
  const oppPointsPer22 = oppEntries ? (oppPoints/oppEntries).toFixed(1) : null;

  // Won includes steals on their throw; lost is our own ball lost.
  const lineoutWon = count('lineout', 'won');
  const lineoutLost = count('lineout', 'lost', {throw:'us'});
  const lineoutTotal = lineoutWon + lineoutLost;
  const lineoutPct = lineoutTotal ? Math.round((lineoutWon/lineoutTotal)*100) : null;
  const lineoutSteals = count('lineout', 'won', {throw:'opp'});
  const lineoutPensFor = count('lineout', 'won', {award:'penalty'});
  const lineoutPensAgainst = count('lineout', 'lost', {award:'penalty'});
  const lineoutFKsFor = count('lineout', 'won', {award:'freeKick'});
  const lineoutFKsAgainst = count('lineout', 'lost', {award:'freeKick'});
  const lineoutByZone: Record<string, {won: number; lost: number}> = {};
  for(const [zone] of def('lineout').attrs.find(a => a.key === 'zone')!.options){
    const won = evs.filter(e => fits(e, 'lineout', 'won', {throw:'us', zone})).length;
    const lost = evs.filter(e => fits(e, 'lineout', 'lost', {throw:'us', zone})).length;
    if(won || lost) lineoutByZone[zone] = {won, lost};
  }

  // A penalty or free kick at the scrum is won by the side awarded it, so
  // it's in won / lost; Awarded says which.
  const scrumWon = count('scrum', 'won', {feed:'us'});
  const scrumLost = count('scrum', 'lost', {feed:'us'});
  const scrumTotal = scrumWon + scrumLost;
  const scrumAgainstHead = count('scrum', 'won', {feed:'opp'});
  const scrumPensFor = count('scrum', 'won', {award:'penalty'});
  const scrumPensAgainst = count('scrum', 'lost', {award:'penalty'});
  const scrumFKsFor = count('scrum', 'won', {award:'freeKick'});
  const scrumFKsAgainst = count('scrum', 'lost', {award:'freeKick'});

  // Kicks with an outcome. A kick still to review isn't counted either way.
  // Our kicks from hand only.
  const ourKick = (e: TagEvent) => e.type==='kick' && attrOf(e, 'by') !== 'opp';
  const kicksTagged = count('kick', undefined, {by:'us'});
  const kicksTotal = evs.filter(e => ourKick(e) && e.outcome).length;
  const kicksWithAdvantage = evs.filter(e => ourKick(e) && e.outcome && e.outcome!=='none').length;
  const kickAdvantage = kicksTotal ? Math.round((kicksWithAdvantage/kicksTotal)*100) : null;
  const kickTerritorial = count('kick', 'territorialGain', {by:'us'});
  const kickTerritorialPct = kicksTotal ? Math.round((kickTerritorial/kicksTotal)*100) : null;
  const kicksNoAdvantage = kicksTotal - kicksWithAdvantage;
  const kicksNoAdvantagePct = pct(kicksNoAdvantage, kicksTotal);
  const kickOutcomes = {} as Record<KickOutcomeKey, number>;
  // Each outcome's share of kicks from hand with an outcome.
  const kickOutcomePct = {} as Record<KickOutcomeKey, number | null>;
  KICK_OUTCOMES.forEach(o => { kickOutcomes[o.key] = count('kick', o.key, {by:'us'}); kickOutcomePct[o.key] = pct(kickOutcomes[o.key], kicksTotal); });

  // Pass 4: distances and ruck speed, from whatever has been measured.
  const avg = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const carryGains = evs.filter(e => e.type === 'carry').map(metresGained).filter((m): m is number => m !== null);
  const kicked = evs.filter(e => ourKick(e) && e.pos && e.end);
  // Our rucks: timed on their tackles on us (and older builds' ruck events).
  const ruckTimes = evs.filter(e => e.dur != null && ((e.type === 'ruck' && attrOf(e, 'side') === 'us') || (e.type === 'tackle' && attrOf(e, 'side') === 'opp'))).map(e => e.dur!);
  // Where kicks land: in a wide channel, outside the 15m lines (15 m in from
  // each touchline: map x 150 and 550), or inside them.
  const outside15 = kicked.filter(e => e.end!.x < 150 || e.end!.x > 550).length;
  const measured = {
    carries: carryGains.length, carryGainAvg: avg(carryGains), carryGainTotal: carryGains.reduce((a, b) => a + b, 0),
    kicks: kicked.length, kickLengthAvg: avg(kicked.map(e => metresLong(e)!)), kickGainAvg: avg(kicked.map(e => metresGained(e)!)),
    kickLengthTotal: kicked.reduce((a, e) => a + metresLong(e)!, 0), kickGainTotal: kicked.reduce((a, e) => a + metresGained(e)!, 0),
    outside15, inside15: kicked.length - outside15,
    outside15Pct: kicked.length ? Math.round(outside15 / kicked.length * 100) : null,
    rucks: ruckTimes.length, ruckAvg: avg(ruckTimes),
    // Quick ball: out inside 3 seconds.
    ruckQuickPct: ruckTimes.length ? Math.round(ruckTimes.filter(t => t < 3).length / ruckTimes.length * 100) : null,
  };

  const penaltyReasons = countBy('penalty', 'reason', undefined, {side:'us'});
  // Goal kicking, from the locations pass's goal kicks.
  const goalsMade = count('goalKick', 'made', {side:'us'});
  const goalsTried = goalsMade + count('goalKick', 'missed', {side:'us'});
  const goalPct = goalsTried ? Math.round(goalsMade/goalsTried*100) : null;
  // What we did with the penalties we were given.
  const penChoices = countBy('penalty', 'option', undefined, {side:'opp'});
  const toReview = evs.filter(needsReview).length;

  return {tackleMade,tackleMissed,tackleTotal,tacklePct,turnoverWon,turnoverLost,penalties,oppPass,
    tackleAttempts,papda,gainlineMade,gainlineNo,carries,gainlinePct,entries,lineoutWon,lineoutLost,lineoutTotal,lineoutPct,
    lineoutSteals,lineoutByZone,
    scrumWon,scrumLost,scrumAgainstHead,scrumPensFor,scrumPensAgainst,scrumFKsFor,scrumFKsAgainst,lineoutPensFor,lineoutPensAgainst,lineoutFKsFor,lineoutFKsAgainst,kicksTagged,kicksTotal,kicksWithAdvantage,kickAdvantage,kickTerritorial,kickTerritorialPct,
    lineBreaks,lineBreakPct,handlingErrors,handlingPer100,kickOutcomes,
    gainlineConceded,oppNoGainline,oppCarries,gainlineConcededPct,oppLineBreak,oppLineBreakPct,oppEntries,oppPointsPer22,
    ourPass,oppTackleAttempt,ourPapda,ourTry,ourConv,ourPen,ourPoints,oppTry,oppConv,oppPen,oppPoints,pointsPer22,
    entriesCarry,entriesKick,entriesSplit,penaltyReasons,toReview,measured,penaltiesWon,freeKicks,oppHandlingErrors,
    goalsMade,goalsTried,goalPct,penChoices,kicksNoAdvantage,kicksNoAdvantagePct,kickOutcomePct,scrumTotal,
    flow: flowStats(half)};
});
