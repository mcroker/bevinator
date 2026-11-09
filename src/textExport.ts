import { oppName, state, teamName } from './state';
import { flash } from './flash';
import type { Half } from './types';
import { computeStats } from './stats';
import { playerStats, playerTag } from './players';
import { fmtDate } from './clock';
import { eventLabel } from './catalogue';
import { sportLogic } from './sports/logic';

export function buildExportText(): string {
  const team = teamName() || 'Team';
  const opp = oppName() || 'Opposition';
  const events = state.events;
  let out = 'MATCH TAGGING SUMMARY\n';
  out += team+' vs '+opp+(state.date ? ' · '+fmtDate(state.date)+(state.time ? ', '+state.time : '') : '')+'\n';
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

    out += sportLogic().halfText(s);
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
