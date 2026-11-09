/* A report as plain text (the text summary: copied, downloaded). Every
   block of every report, for every sport: what it says is the metrics'
   words (report/metric.ts) and the sport's hooks. A metric with no value
   yet is left out, and a section with none left. */

import { periodNums } from '../periods';
import { oppName, state, teamName } from '../state';
import { computeStats } from '../stats';
import { fmtDate } from '../clock';
import { eventLabel } from '../catalogue';
import { sportLogic } from '../sports';
import { namedPlayers, playerEvents, playerNum, playerStats, playerTag } from '../players';
import { blocksFor, columnsShown, type ShownSection } from './index';
import { NONE, plural } from './format';
import { reportPeriods, period } from './periods';
import type { Half, MatchStats, TagEvent } from '../types';
import type { Block, ReportDef, SectionDef } from './types';

const hasEvents = (h: Half) => h === 'all' ? state.events.length > 0 : state.events.some(e => e.half === h);
const eventLine = (e: TagEvent) => '['+e.time+'] H'+e.half+' — '+eventLabel(e)+'\n';

function sectionText(sec: ShownSection, s: MatchStats): string {
  let rows = '';
  for(const m of sec.metrics){
    const v = String(m.value(s));
    if(v === NONE || v === '') continue;
    const sub = m.sub?.(s);
    rows += (m.minor ? '    ' : '  ')+m.label+': '+v+(sub ? ' ('+sub+')' : '')+'\n';
  }
  return rows ? sec.title.toUpperCase()+(sec.note ? ' ('+sec.note+')' : '')+'\n'+rows+'\n' : '';
}

function periodText(h: Half, cols: SectionDef[][]): string {
  const s = computeStats(h);
  let out = '-- '+period(h).name.toUpperCase()+' --\n\n';
  if(s.toReview) out += '('+plural(s.toReview, 'event')+' still to review: percentages count reviewed events only)\n\n';
  for(const sec of columnsShown(cols).flat()) out += sectionText(sec, s);
  return out;
}

function playerText(num: number): string {
  const cols = sportLogic().players;
  let out = '-- '+playerTag(num).toUpperCase()+' --\n';
  for(const p of reportPeriods()){
    const l = playerStats(p.key).find(x => x.num === num);
    if(l) out += '  '+p.short+': '+cols.map(c => c.name+' '+playerNum(l, c.key)).join(', ')+'\n';
  }
  const evs = playerEvents(num);
  if(evs.length) out += '  Events\n'+evs.map(e => '    '+eventLine(e)).join('');
  return out+'\n';
}

function blockText(b: Block, player?: number): string {
  switch(b.kind){
    case 'head': return '';
    case 'summary': return state.summary.trim() ? 'SUMMARY\n'+state.summary.trim()+'\n\n' : '';
    case 'stats': return (b.period ? [b.period] : [...periodNums(), 'all'] as Half[]).filter(hasEvents).map(h => periodText(h, b.columns)).join('');
    case 'compare': {
      const [a, z] = b.periods.map(h => computeStats(h));
      let out = '-- '+period(b.periods[0]).name.toUpperCase()+' v '+period(b.periods[1]).name.toUpperCase()+' --\n\n';
      for(const sec of columnsShown(b.columns).flat())
        out += sec.title.toUpperCase()+'\n'+sec.metrics.map(m => '  '+m.label+': '+m.value(a)+' | '+m.value(z)+'\n').join('')+'\n';
      return out;
    }
    case 'players': {
      const pl = playerStats('all');
      if(!pl.length) return '';
      const cols = sportLogic().players;
      return '-- PLAYERS (full match) --\n  Player: '+cols.map(c => c.name).join(' / ')+'\n'
        +pl.map(p => '  '+playerTag(p.num)+': '+cols.map(c => playerNum(p, c.key)).join(' / ')+'\n').join('')+'\n';
    }
    case 'player': return (player != null ? [player] : namedPlayers()).map(playerText).join('') || 'No players named yet.\n\n';
    case 'observations': {
      const obs = state.observations;
      return sportLogic().observationSections.map(([k, name]) => obs[k]?.length ? name.toUpperCase()+'\n'+obs[k].map(b => '  • '+b+'\n').join('')+'\n' : '').join('');
    }
    case 'maps': return '';
    case 'eventLog': return '-- EVENT LOG --\n'+state.events.map(eventLine).join('');
  }
}

/** A report as text; `player` picks the player report's player. */
export function reportText(r: ReportDef, player?: number): string {
  const blocks = blocksFor(r, 'text');
  let out = '';
  if(blocks.some(b => b.kind === 'head')){
    out += r.name.toUpperCase()+'\n';
    out += (teamName() || 'Team')+' vs '+(oppName() || 'Opposition')+(state.date ? ' · '+fmtDate(state.date)+(state.time ? ', '+state.time : '') : '')+'\n';
    out += '================================\n\n';
  }
  return out+blocks.map(b => blockText(b, player)).join('');
}
