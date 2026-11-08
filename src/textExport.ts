import { oppName, state, teamName } from './state';
import { flash } from './flash';
import { KICK_OUTCOMES } from './constants';
import type { Half } from './types';
import { computeStats } from './stats';
import { playerStats, playerTag } from './players';
import { fmtClock, fmtDate } from './clock';
import { ZONES } from './track';
import { eventLabel, optionName } from './catalogue';

export function buildExportText(): string {
  const team = teamName() || 'Team';
  const opp = oppName() || 'Opposition';
  const events = state.events;
  let out = 'MATCH TAGGING SUMMARY\n';
  out += team+' vs '+opp+(state.date ? ' · '+fmtDate(state.date) : '')+'\n';
  out += '================================\n\n';
  if(state.summary.trim()) out += 'SUMMARY\n'+state.summary.trim()+'\n\n';

  ['1','2','all'].forEach(h=>{
    const halfKey = (h==='all' ? 'all' : parseInt(h)) as Half;
    const label = h==='all' ? 'FULL MATCH' : 'HALF '+h;
    const hasEvents = h==='all' ? events.length>0 : events.some(e=>e.half===parseInt(h));
    if(!hasEvents) return;
    const s = computeStats(halfKey);
    out += '-- '+label+' --\n\n';
    if(s.toReview) out += '('+s.toReview+' event'+(s.toReview===1?'':'s')+' still to review: percentages count reviewed events only)\n\n';

    out += 'SCORING\n';
    out += '  Score: '+s.ourPoints+' — '+s.oppPoints+'\n';
    out += '  Team: '+s.ourTry+' tries, '+s.ourConv+' conversions, '+s.ourPen+' penalties\n';
    out += '  Opposition: '+s.oppTry+' tries, '+s.oppConv+' conversions, '+s.oppPen+' penalties\n';
    if(s.goalsTried) out += '  Goal kicking: '+s.goalsMade+' of '+s.goalsTried+' ('+s.goalPct+'%)\n';
    const pc = Object.entries(s.penChoices);
    if(pc.length) out += '  Our penalties taken as: '+pc.map(([k, n]) => n+' '+optionName('penalty', 'option', k).toLowerCase()).join(', ')+'\n';
    out += '\n';

    out += 'DEFENCE\n';
    out += '  Tackle success: '+(s.tacklePct!==null? s.tacklePct+'% ('+s.tackleMade+'/'+s.tackleTotal+')':'n/a')+'\n';
    out += '  Opposition PAPDA: '+(s.papda!==null? s.papda : 'n/a')+'\n';
    out += '  Penalties conceded: '+s.penalties+'\n';
    Object.entries(s.penaltyReasons).sort((a, b) => b[1]-a[1]).forEach(([k, n]) => {
      out += '    '+optionName('penalty', 'reason', k)+': '+n+'\n';
    });
    out += '  Turnovers won/lost: '+s.turnoverWon+'/'+s.turnoverLost+'\n';
    out += '  Opposition carries: '+s.oppCarries+(s.oppCarries?' ('+s.gainlineConceded+' past the gainline, '+s.oppNoGainline+' stopped)':'')+'\n';
    out += '  Gainline conceded: '+(s.gainlineConcededPct!==null? s.gainlineConcededPct+'% ('+s.gainlineConceded+' of '+s.oppCarries+' opposition carries)':'n/a')+'\n';
    out += '  Opposition line breaks: '+s.oppLineBreak+(s.oppLineBreakPct!==null?' ('+s.oppLineBreakPct+'% of opposition carries)':'')+'\n';
    out += '  Opposition 22m entries: '+s.oppEntries+(s.oppPointsPer22!==null?' ('+s.oppPointsPer22+' pts conceded per entry)':'')+'\n\n';

    out += 'ATTACK\n';
    out += '  Gainline success: '+s.gainlinePct+'% ('+s.gainlineMade+' of '+s.carries+' carries)\n';
    out += '  Carries: '+s.carries+'\n';
    out += '  Line break %: '+(s.lineBreakPct!==null? s.lineBreakPct+'% ('+s.lineBreaks+' of '+s.carries+' carries)':'n/a')+'\n';
    out += '  Handling errors: '+s.handlingErrors+(s.handlingPer100!==null?' ('+s.handlingPer100+' per 100 carries)':'')+'\n';
    out += '  22m entries: '+s.entries+(s.entriesSplit?' ('+s.entriesSplit+')':'')+'\n';
    out += '  Points per 22m entry: '+(s.pointsPer22!==null? s.pointsPer22 : 'n/a')+'\n';
    out += '  Team PAPDA: '+(s.ourPapda!==null? s.ourPapda : 'n/a')+'\n\n';

    out += 'SET PIECE\n';
    out += '  Lineouts won/lost: '+s.lineoutWon+'/'+s.lineoutLost+(s.lineoutPct!==null?' ('+s.lineoutPct+'% retained)':'')+'\n';
    Object.entries(s.lineoutByZone).forEach(([z, n]) => {
      out += '    Our throw, '+optionName('lineout', 'zone', z).toLowerCase()+': '+n.won+' won, '+n.lost+' lost\n';
    });
    out += '  Scrums won/lost: '+s.scrumWon+'/'+s.scrumLost+' (won against head: '+s.scrumAgainstHead+')\n\n';

    const f = s.flow;
    if(f.tracked){
      out += 'MATCH FLOW (tracked)\n';
      if(f.total) out += '  Ball in play: '+fmtClock(f.live)+' ('+f.livePct+'% of '+fmtClock(f.total)+')\n';
      if(f.possPct !== null) out += '  Possession: '+f.possPct+'%\n';
      if(f.territoryPct !== null) out += '  Territory (time in their half): '+f.territoryPct+'%\n';
      ZONES.forEach(z => {
        const n = f.zones[z.key];
        if(n.pct !== null) out += '    '+z.name+': '+n.pct+'%'+(n.usPct !== null ? ' (our ball '+n.usPct+'%)' : '')+'\n';
      });
      out += '  22m entries from position: '+f.entries+' ours, '+f.oppEntries+' theirs\n\n';
    }

    const ms = s.measured;
    if(ms.carries || ms.kicks || ms.rucks){
      out += 'DISTANCE & RUCK SPEED (measured)\n';
      if(ms.carries) out += '  Carry distance: '+Math.round(ms.carryGainTotal)+' m gained, '+ms.carryGainAvg!.toFixed(1)+' m per carry ('+ms.carries+' carries)\n';
      if(ms.kicks){
        out += '  Kick distance: '+Math.round(ms.kickLengthAvg!)+' m on average, territory '+ms.kickGainAvg!.toFixed(1)+' m each, '+Math.round(ms.kickGainTotal)+' m in all ('+ms.kicks+' kicks)\n';
        out += '  Kick target: '+ms.outside15+' landed outside the 15s, '+ms.inside15+' inside ('+ms.outside15Pct+'% wide)\n';
      }
      if(ms.rucks) out += '  Ruck speed (ours): '+ms.ruckAvg!.toFixed(1)+' s on average, '+ms.ruckQuickPct+'% inside 3 s ('+ms.rucks+' rucks)\n';
      out += '\n';
    }

    out += 'KICKING (from hand)\n';
    out += '  KPAO % (Kick with Positive Attacking Outcome): '+(s.kickAdvantage!==null? s.kickAdvantage+'% ('+s.kicksWithAdvantage+' of '+s.kicksTotal+' kicks)':'n/a')+'\n';
    out += '  Kicks from hand: '+s.kicksTotal+'\n';
    out += '  No advantage: '+s.kicksNoAdvantage+(s.kicksTotal?' ('+s.kicksNoAdvantagePct+'% of kicks from hand)':'')+'\n';
    out += '  Outcomes\n';
    KICK_OUTCOMES.forEach(o => {
      const c = s.kickOutcomes[o.key] || 0;
      out += '    '+o.name+': '+c+(s.kicksTotal?' ('+s.kickOutcomePct[o.key]+'%)':'')+'\n';
    });
    out += '\n';
  });

  const pl = playerStats('all');
  if(pl.length){
    out += '-- PLAYERS (full match) --\n';
    out += '  Player: tackles / missed / carries / kicks / line breaks / turnovers won / handling errors\n';
    pl.forEach(p => { out += '  '+playerTag(p.num)+': '+[p.tackles, p.missed, p.carries, p.kicks, p.lineBreaks, p.turnovers, p.errors].join(' / ')+'\n'; });
    out += '\n';
  }

  out += '-- EVENT LOG --\n';
  events.forEach(e=>{
    out += '['+e.time+'] H'+e.half+' — '+eventLabel(e)+'\n';
  });

  return out;
}

export function copyExport(){
  const text = buildExportText();
  navigator.clipboard.writeText(text).then(() => flash('copy', 'Copied ✓', false, 2000));
}

export function downloadExport(){
  const text = buildExportText();
  const blob = new Blob([text], {type:'text/plain'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'tagging-summary.txt';
  a.click();
  URL.revokeObjectURL(url);
}
