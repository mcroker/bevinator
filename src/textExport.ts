import { $, oppName, teamName } from './dom';
import { state } from './state';
import { KICK_OUTCOMES } from './constants';
import type { Half } from './types';
import { computeStats } from './stats';
import { eventLabel } from './render';

function buildExportText(): string {
  const team = teamName() || 'Team';
  const opp = oppName() || 'Opposition';
  const events = state.events;
  let out = 'MATCH TAGGING SUMMARY\n';
  out += team+' vs '+opp+'\n';
  out += '================================\n\n';

  ['1','2','all'].forEach(h=>{
    const halfKey = (h==='all' ? 'all' : parseInt(h)) as Half;
    const label = h==='all' ? 'FULL MATCH' : 'HALF '+h;
    const hasEvents = h==='all' ? events.length>0 : events.some(e=>e.half===parseInt(h));
    if(!hasEvents) return;
    const s = computeStats(halfKey);
    out += '-- '+label+' --\n\n';

    out += 'SCORING\n';
    out += '  Score: '+s.ourPoints+' — '+s.oppPoints+'\n';
    out += '  Team: '+s.ourTry+' tries, '+s.ourConv+' conversions, '+s.ourPen+' penalties\n';
    out += '  Opposition: '+s.oppTry+' tries, '+s.oppConv+' conversions, '+s.oppPen+' penalties\n\n';

    out += 'DEFENCE\n';
    out += '  Tackle success: '+(s.tacklePct!==null? s.tacklePct+'% ('+s.tackleMade+'/'+s.tackleTotal+')':'n/a')+'\n';
    out += '  Opposition PAPDA: '+(s.papda!==null? s.papda : 'n/a')+'\n';
    out += '  Penalties conceded: '+s.penalties+'\n';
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
    out += '  Scrums won/lost: '+s.scrumWon+'/'+s.scrumLost+' (won against head: '+s.scrumAgainstHead+')\n\n';

    out += 'KICKING (from hand)\n';
    out += '  KPAO % (Kick with Positive Attacking Outcome): '+(s.kickAdvantage!==null? s.kickAdvantage+'% ('+s.kicksWithAdvantage+' of '+s.kicksTotal+' kicks)':'n/a')+'\n';
    out += '  Kicks from hand: '+s.kicksTotal+'\n';
    out += '  No advantage: '+(s.kicksTotal - s.kicksWithAdvantage)+(s.kicksTotal?' ('+Math.round(((s.kicksTotal-s.kicksWithAdvantage)/s.kicksTotal)*100)+'% of kicks from hand)':'')+'\n';
    out += '  Outcomes\n';
    KICK_OUTCOMES.forEach(o => {
      const c = s.kickOutcomes[o.key] || 0;
      out += '    '+o.name+': '+c+(s.kicksTotal?' ('+Math.round((c/s.kicksTotal)*100)+'%)':'')+'\n';
    });
    out += '\n';
  });

  out += '-- EVENT LOG --\n';
  events.forEach(e=>{
    out += '['+e.time+'] H'+e.half+' — '+eventLabel(e)+'\n';
  });

  return out;
}

export function copyExport(){
  const text = buildExportText();
  navigator.clipboard.writeText(text).then(()=>{
    const msg = $('copyMsg');
    msg.textContent = 'Copied ✓';
    setTimeout(()=>msg.textContent='', 2000);
  });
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
