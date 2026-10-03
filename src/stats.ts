/* ---------------------------------------------------------------
   STATS
---------------------------------------------------------------- */

import { state } from './state';
import { KICK_OUTCOMES } from './constants';
import type { EventType, Half, KickOutcomeKey } from './types';

function countType(type: EventType, half: Half): number {
  return state.events.filter(e=>e.type===type && (half==='all' || e.half===half)).length;
}
function countKickOutcome(outcome: KickOutcomeKey, half: Half): number {
  return state.events.filter(e=>e.type==='kick' && e.detail===outcome && (half==='all' || e.half===half)).length;
}

export function computeStats(half: Half){
  const tackleMade = countType('tackleMade', half);
  const tackleMissed = countType('tackleMissed', half);
  const tackleTotal = tackleMade + tackleMissed;
  const tacklePct = tackleTotal ? Math.round((tackleMade/tackleTotal)*100) : null;

  const turnoverWon = countType('turnoverWon', half);
  const turnoverLost = countType('turnoverLost', half);
  const penalties = countType('penaltyConceded', half);
  const oppPass = countType('oppPass', half);
  const tackleAttempts = tackleMade + tackleMissed;
  const papda = tackleAttempts ? (oppPass/tackleAttempts).toFixed(1) : null;

  const ourPass = countType('ourPass', half);
  const oppTackleAttempt = countType('oppTackleAttempt', half);
  const ourPapda = oppTackleAttempt ? (ourPass/oppTackleAttempt).toFixed(1) : null;

  const ourTry = countType('ourTry', half);
  const ourConv = countType('ourConv', half);
  const ourPen = countType('ourPen', half);
  const ourPoints = (ourTry*5) + (ourConv*2) + (ourPen*3);

  const oppTry = countType('oppTry', half);
  const oppConv = countType('oppConv', half);
  const oppPen = countType('oppPen', half);
  const oppPoints = (oppTry*5) + (oppConv*2) + (oppPen*3);

  const gainlineMade = countType('carryGainlineMade', half);
  const gainlineNo = countType('carryGainlineNo', half);
  const carries = gainlineMade + gainlineNo;
  const gainlinePct = carries ? Math.round((gainlineMade/carries)*100) : 0;

  const handlingErrors = countType('handlingError', half);
  const handlingPer100 = carries ? ((handlingErrors/carries)*100).toFixed(0) : null;

  const lineBreaks = countType('lineBreak', half);
  const lineBreakPct = carries ? Math.round((lineBreaks/carries)*100) : null;

  // 22m entries split by how the ball got there. Carries are tagged in Attack;
  // kicked entries come through as an outcome on a kick from hand. Older match
  // files used a single 'entry22' type, which is read as a carry.
  const entriesCarry = countType('entry22Carry', half) + countType('entry22', half);
  const entriesKick = countKickOutcome('entry22', half);
  const entries = entriesCarry + entriesKick;
  const pointsPer22 = entries ? (ourPoints/entries).toFixed(1) : null;
  const entriesSplit = entries ? (entriesCarry+' carry, '+entriesKick+' kick') : '';

  const gainlineConceded = countType('gainlineConceded', half);
  const oppNoGainline = countType('oppNoGainline', half);
  const oppCarries = gainlineConceded + oppNoGainline;
  const gainlineConcededPct = oppCarries ? Math.round((gainlineConceded/oppCarries)*100) : null;
  const oppLineBreak = countType('oppLineBreak', half);
  const oppLineBreakPct = oppCarries ? Math.round((oppLineBreak/oppCarries)*100) : null;
  const oppEntries = countType('oppEntry22', half);
  const oppPointsPer22 = oppEntries ? (oppPoints/oppEntries).toFixed(1) : null;

  const lineoutWon = countType('lineoutWon', half);
  const lineoutLost = countType('lineoutLost', half);
  const lineoutTotal = lineoutWon + lineoutLost;
  const lineoutPct = lineoutTotal ? Math.round((lineoutWon/lineoutTotal)*100) : null;

  const scrumWon = countType('scrumWon', half);
  const scrumLost = countType('scrumLost', half);
  const scrumAgainstHead = countType('scrumAgainstHead', half);

  const kicksTotal = countType('kick', half);
  const kicksWithAdvantage = state.events.filter(e=>e.type==='kick' && e.detail!==null && (half==='all'||e.half===half)).length;
  const kickAdvantage = kicksTotal ? Math.round((kicksWithAdvantage/kicksTotal)*100) : null;
  const kickTerritorial = countKickOutcome('territorialGain', half);
  const kickTerritorialPct = kicksTotal ? Math.round((kickTerritorial/kicksTotal)*100) : null;
  const kickOutcomes = {} as Record<KickOutcomeKey, number>;
  KICK_OUTCOMES.forEach(o => { kickOutcomes[o.key] = countKickOutcome(o.key, half); });

  return {tackleMade,tackleMissed,tackleTotal,tacklePct,turnoverWon,turnoverLost,penalties,oppPass,
    tackleAttempts,papda,gainlineMade,gainlineNo,carries,gainlinePct,entries,lineoutWon,lineoutLost,lineoutTotal,lineoutPct,
    scrumWon,scrumLost,scrumAgainstHead,kicksTotal,kicksWithAdvantage,kickAdvantage,kickTerritorial,kickTerritorialPct,
    lineBreaks,lineBreakPct,handlingErrors,handlingPer100,kickOutcomes,
    gainlineConceded,oppNoGainline,oppCarries,gainlineConcededPct,oppLineBreak,oppLineBreakPct,oppEntries,oppPointsPer22,
    ourPass,oppTackleAttempt,ourPapda,ourTry,ourConv,ourPen,ourPoints,oppTry,oppConv,oppPen,oppPoints,pointsPer22,
    entriesCarry,entriesKick,entriesSplit};
}
