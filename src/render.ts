import { $, oppName, teamName } from './dom';
import { state } from './state';
import { KICK_OUTCOMES } from './constants';
import type { EventType, KickOutcomeKey, TagEvent } from './types';
import { computeStats } from './stats';
import { updateUndoBar } from './tagging';
import { saveState } from './persistence';
import { canSeek } from './clock';

function txt(id: string, v: string | number){
  $(id).textContent = String(v);
}

export function render(){
  // button counts reflect current half only
  const s = computeStats(state.currentHalf);
  txt('c-tackleMade', s.tackleMade);
  txt('c-tackleMissed', s.tackleMissed);
  txt('c-turnoverWon', s.turnoverWon);
  txt('c-turnoverLost', s.turnoverLost);
  txt('c-penaltyConceded', s.penalties);
  txt('c-oppPass', s.oppPass);
  txt('c-gainlineConceded', s.gainlineConceded);
  txt('c-oppNoGainline', s.oppNoGainline);
  txt('c-oppLineBreak', s.oppLineBreak);
  txt('c-oppEntry22', s.oppEntries);
  txt('c-ourPass', s.ourPass);
  txt('c-oppTackleAttempt', s.oppTackleAttempt);
  txt('c-ourTry', s.ourTry);
  txt('c-ourConv', s.ourConv);
  txt('c-ourPen', s.ourPen);
  txt('c-oppTry', s.oppTry);
  txt('c-oppConv', s.oppConv);
  txt('c-oppPen', s.oppPen);
  txt('scoreOurLabel', s.ourPoints);
  txt('scoreOppLabel', s.oppPoints);
  // Name the scoring panels so tagging the wrong side is obvious on the spot.
  txt('scoreOurTeam', teamName() || 'Your team');
  txt('scoreOppTeam', oppName() || 'Opposition');
  txt('c-carryGainlineMade', s.gainlineMade);
  txt('c-carryGainlineNo', s.gainlineNo);
  txt('c-lineBreak', s.lineBreaks);
  txt('c-handlingError', s.handlingErrors);
  txt('c-entry22Carry', s.entriesCarry);
  txt('c-lineoutWon', s.lineoutWon);
  txt('c-lineoutLost', s.lineoutLost);
  txt('c-scrumWon', s.scrumWon);
  txt('c-scrumLost', s.scrumLost);
  txt('c-scrumAgainstHead', s.scrumAgainstHead);
  txt('c-kickTotal', s.kicksTotal);

  // stats panel
  const halfLabel = state.currentHalf==='all' ? 'Full Match' : 'H'+state.currentHalf;
  txt('statHalfLabel', halfLabel);
  txt('logHalfLabel', halfLabel);

  // Defence
  txt('statTackle', s.tacklePct!==null ? s.tacklePct+'%' : '—');
  txt('statTackleSub', s.tackleTotal ? (s.tackleMade+'/'+s.tackleTotal+' made') : 'no tackles logged');
  txt('statPapda', s.papda!==null ? s.papda : '—');
  txt('statPapdaSub', s.tackleAttempts ? (s.oppPass+' passes / '+s.tackleAttempts+' tackle attempts') : 'no tackle attempts');
  txt('statPens', s.penalties);
  txt('statTurnovers', s.turnoverWon+'/'+s.turnoverLost);
  txt('statOppCarries', s.oppCarries);
  txt('statOppCarriesSub', s.oppCarries ? (s.gainlineConceded+' past the gainline, '+s.oppNoGainline+' stopped') : 'no opposition carries logged');
  txt('statGainlineConceded', s.gainlineConcededPct!==null ? s.gainlineConcededPct+'%' : '—');
  txt('statGainlineConcededSub', s.oppCarries ? (s.gainlineConceded+' of '+s.oppCarries+' opposition carries') : 'no opposition carries logged');
  txt('statOppLineBreak', s.oppLineBreak);
  txt('statOppLineBreakSub', s.oppLineBreakPct!==null ? (s.oppLineBreakPct+'% of opposition carries') : 'no opposition carries logged');
  txt('statOppEntries', s.oppEntries);
  txt('statOppEntriesSub', s.oppPointsPer22!==null ? (s.oppPointsPer22+' pts conceded per entry') : 'no opposition entries');

  // Attack
  txt('statGainlinePct', s.gainlinePct+'%');
  txt('statGainlineSub', s.carries ? (s.gainlineMade+' of '+s.carries+' carries') : 'no carries logged');
  txt('statCarries', s.carries);
  txt('statLineBreak', s.lineBreakPct!==null ? s.lineBreakPct+'%' : '—');
  txt('statLineBreakSub', s.carries ? (s.lineBreaks+' of '+s.carries+' carries') : 'no carries logged');
  txt('statHandling', s.handlingErrors);
  txt('statHandlingSub', s.handlingPer100!==null ? (s.handlingPer100+' per 100 carries') : 'no carries logged');
  txt('statEntries', s.entries);
  txt('statEntriesSub', s.entriesSplit || 'no entries yet');
  txt('statPointsPer22', s.pointsPer22!==null ? s.pointsPer22 : '—');
  txt('statPointsPer22Sub', s.entries ? (s.ourPoints+' pts / '+s.entries+' entries') : 'no 22m entries');
  txt('statOurPapda', s.ourPapda!==null ? s.ourPapda : '—');
  txt('statOurPapdaSub', s.oppTackleAttempt ? (s.ourPass+' team passes / '+s.oppTackleAttempt+' opp tackle attempts') : 'no opp tackle attempts');

  // Set piece
  txt('statLineouts', s.lineoutWon+'/'+s.lineoutLost);
  txt('statLineoutSub', 'including steals');
  txt('statScrums', s.scrumWon+'/'+s.scrumLost);
  txt('statScrumSub', s.scrumAgainstHead+' won against head');

  // Kicking
  txt('statKick', s.kickAdvantage!==null ? s.kickAdvantage+'%' : '—');
  txt('statKickSub', s.kicksTotal ? (s.kicksWithAdvantage+' of '+s.kicksTotal+' kicks from hand with positive outcome') : 'no kicks tagged yet');
  txt('statKicksTotal', s.kicksTotal);
  const outBox = $('statKickOutcomes');
  outBox.innerHTML = '';
  KICK_OUTCOMES.forEach(o => {
    const c = s.kickOutcomes[o.key] || 0;
    const sub = s.kicksTotal ? Math.round((c/s.kicksTotal)*100)+'% of kicks from hand' : 'no kicks tagged yet';
    const el = document.createElement('div');
    el.className = 'stat';
    el.innerHTML = '<div class="label"></div><div class="value"></div><div class="sub"></div>';
    el.children[0].textContent = o.name;
    el.children[1].textContent = String(c);
    el.children[2].textContent = sub;
    outBox.appendChild(el);
  });

  // Scoring
  txt('statOurPoints', s.ourPoints);
  txt('statOurPointsSub', s.ourTry+'T '+s.ourConv+'C '+s.ourPen+'P');
  txt('statOppPoints', s.oppPoints);
  txt('statOppPointsSub', s.oppTry+'T '+s.oppConv+'C '+s.oppPen+'P');

  const full = computeStats('all');
  txt('sbTeam', teamName() || 'Team');
  txt('sbOpp', oppName() || 'Opposition');
  txt('sbTeamScore', full.ourPoints);
  txt('sbOppScore', full.oppPoints);
  txt('sbHalf', 'running total · H1 '+computeStats(1).ourPoints+'-'+computeStats(1).oppPoints+' · H2 '+computeStats(2).ourPoints+'-'+computeStats(2).oppPoints);

  // event log (most recent first, current half)
  const logEl = $('eventLog');
  const halfEvents = state.events.filter(e=>state.currentHalf==='all' || e.half===state.currentHalf).slice().reverse();
  if(halfEvents.length===0){
    logEl.innerHTML = '<div class="empty">No events tagged yet.</div>';
  } else {
    logEl.innerHTML = halfEvents.map(e=>{
      const label = eventLabel(e);
      const hm = state.currentHalf==='all' ? '<span class="lh">H'+e.half+'</span>' : '';
      // Tagged against a recording: tapping the entry jumps the video there.
      const seek = e.videoTime != null && canSeek() ? ' class="seekable" data-action="seekEvent" data-arg="'+e.id+'" title="Play from here"' : '';
      return '<div class="log-item"><span'+seek+'><span class="lt">'+e.time+'</span>'+hm+label+'</span><button data-action="removeEvent" data-arg="'+e.id+'">✕</button></div>';
    }).join('');
  }

  updateUndoBar();
  saveState();
}

export const EVENT_NAMES: Record<EventType, string> = {
  tackleMade:'Tackle Made', tackleMissed:'Tackle Missed',
  turnoverWon:'Turnover Won', turnoverLost:'Turnover Lost',
  penaltyConceded:'Penalty Conceded', oppPass:'Opposition Pass',
  gainlineConceded:'Gainline Conceded', oppNoGainline:'Opposition Carry — No Gainline',
  oppLineBreak:'Opposition Line Break', oppEntry22:'Opposition 22m Entry',
  ourPass:'Team Pass', oppTackleAttempt:'Opp Tackle Attempt',
  ourTry:'Try — team (5)', ourConv:'Conversion — team (2)', ourPen:'Penalty goal — team (3)',
  oppTry:'Try — opposition (5)', oppConv:'Conversion — opposition (2)', oppPen:'Penalty goal — opposition (3)',
  carryGainlineMade:'Carry — Gainline', carryGainlineNo:'Carry — No Gainline', lineBreak:'Line Break', handlingError:'Handling Error',
  entry22Carry:'22m Entry — Carry', entry22:'22m Entry — Carry', lineoutWon:'Lineout Won', lineoutLost:'Lineout Lost',
  scrumWon:'Scrum Won', scrumLost:'Scrum Lost', scrumAgainstHead:'Scrum Won Against Head',
  kick:'Kick from Hand'
};

const OUTCOME_NAMES: Record<KickOutcomeKey, string> = {entry22:'22m Entry', territorialGain:'Territorial Gain', turnoverWon:'Turnover Won', points:'Points', penaltyFor:'Penalty For', oppError:'Opposition Error', ballRetained:'Ball Retained'};

export function eventLabel(e: TagEvent): string {
  let label = EVENT_NAMES[e.type] || e.type;
  if(e.type==='kick'){
    label += e.detail ? ' → '+OUTCOME_NAMES[e.detail] : ' (no advantage tagged)';
  }
  return label;
}
