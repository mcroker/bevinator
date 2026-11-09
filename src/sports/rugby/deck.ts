/* Rugby's slides' content: each period slide's columns, the H1 v H2
   table and the glossary, over rugby's numbers. deck/slides.ts lays them
   out. */

import { KICK_OUTCOMES } from '../../constants';
import type { Stats } from '../../types';
import { fmtPct, fmtVal } from '../../deck/theme';
import type { CompRow, PeriodRow, Section } from '../../deck/slides';

/** Under the score: how each side's points came. */
export const scoreDetail = (s: Stats) =>
  s.ourTry+'T '+s.ourConv+'C '+s.ourPen+'P   ·   opposition '+s.oppTry+'T '+s.oppConv+'C '+s.oppPen+'P';

function kickOutcomeRows(s: Stats): PeriodRow[] {
  return KICK_OUTCOMES.map(o => {
    const c = s.kickOutcomes[o.key] || 0;
    return {
      label:o.name,
      value: s.kicksTotal ? c+' ('+s.kickOutcomePct[o.key]+'%)' : String(c),
      tiny:true
    };
  });
}

export const statColumns = function(s: Stats): Section<PeriodRow>[][] {
  return [
    [{
      heading:'Defence',
      rows:[
        {label:'Tackle Success', value:fmtPct(s.tacklePct), sub:s.tackleTotal ? s.tackleMade+'/'+s.tackleTotal+' made' : 'none logged', tone:'pos'},
        {label:'Opposition PAPDA', value:fmtVal(s.papda), sub:'passes per tackle attempt'},
        {label:'Turnovers Won/Lost', value:s.turnoverWon+'/'+s.turnoverLost, sub:'breakdown contest'},
        {label:'Penalties Conceded', value:String(s.penalties), sub:'discipline', tone:'neg'},
        {label:'Opposition Carries', value:String(s.oppCarries), sub:s.oppCarries ? s.gainlineConceded+' past the gainline, '+s.oppNoGainline+' stopped' : 'none logged'},
        {label:'Gainline Conceded', value:fmtPct(s.gainlineConcededPct), sub:s.oppCarries ? s.gainlineConceded+' of '+s.oppCarries+' opposition carries' : 'no opposition carries', tone:'neg'},
        {label:'Opposition Line Breaks', value:String(s.oppLineBreak), sub:s.oppLineBreakPct!==null ? s.oppLineBreakPct+'% of opposition carries' : 'no opposition carries', tone:'neg'},
        {label:'Opposition 22m Entries', value:String(s.oppEntries), sub:s.oppPointsPer22!==null ? s.oppPointsPer22+' pts conceded per entry' : 'no entries', tone:'neg'}
      ]
    }],
    [{
      heading:'Attack',
      rows:[
        {label:'Gainline Success', value:s.gainlinePct+'%', sub:s.carries ? s.gainlineMade+' of '+s.carries+' carries' : 'no carries logged', tone:'pos'},
        {label:'Carries', value:String(s.carries), sub:'ball carries logged'},
        {label:'Line Break %', value:fmtPct(s.lineBreakPct), sub:s.carries ? s.lineBreaks+' of '+s.carries+' carries' : 'no carries logged', tone:'pos'},
        {label:'Handling Errors', value:String(s.handlingErrors), sub:s.handlingPer100!==null ? s.handlingPer100+' per 100 carries' : 'no carries logged', tone:'neg'},
        {label:'22m Entries', value:String(s.entries), sub:s.entriesSplit},
        {label:'Points per 22m Entry', value:fmtVal(s.pointsPer22), sub:s.entries ? s.ourPoints+' pts / '+s.entries+' entries' : 'no entries'},
        {label:'Team PAPDA', value:fmtVal(s.ourPapda), sub:'passes per opposition tackle attempt'}
      ]
    }],
    [{
      heading:'Set Piece',
      rows:[
        {label:'Lineouts Won/Lost', value:s.lineoutWon+'/'+s.lineoutLost, sub:'including steals'},
        {label:'Scrums Won/Lost', value:s.scrumWon+'/'+s.scrumLost, sub:s.scrumAgainstHead+' won against head'}
      ]
    },{
      heading:'Kicking from Hand',
      rows:(<PeriodRow[]>[
        {label:'Kicks from Hand', value:String(s.kicksTotal), sub:'open play only', dense:true},
        {label:'KPAO %', value:fmtPct(s.kickAdvantage), sub:'positive attacking outcome', dense:true, tone:'pos'}
      ]).concat(kickOutcomeRows(s))
    }]
  ];
};

export function comparisonColumns(): Section<CompRow>[][] {
  const kickRows: CompRow[] = [
    {label:'Kicks from Hand', v:(s: Stats)=>String(s.kicksTotal), dense:true},
    {label:'KPAO %', v:(s: Stats)=>fmtPct(s.kickAdvantage), dense:true, tone:'pos'}
  ];
  KICK_OUTCOMES.forEach(o => {
    kickRows.push({label:o.name, v:(s: Stats)=>String(s.kickOutcomes[o.key]||0), dense:true, tiny:true});
  });

  return [
    [{
      heading:'Defence',
      rows:[
        {label:'Tackle Success', sub:'completed of attempted', v:(s: Stats)=>fmtPct(s.tacklePct), tone:'pos'},
        {label:'Opp PAPDA', sub:'passes per tackle attempt', v:(s: Stats)=>fmtVal(s.papda)},
        {label:'Turnovers W/L', sub:'breakdown contest', v:(s: Stats)=>s.turnoverWon+'/'+s.turnoverLost},
        {label:'Penalties Conceded', sub:'discipline', v:(s: Stats)=>String(s.penalties), tone:'neg'},
        {label:'Opp Carries', sub:'carries into contact', v:(s: Stats)=>String(s.oppCarries)},
        {label:'Gainline Conceded', sub:'share of opposition carries', v:(s: Stats)=>fmtPct(s.gainlineConcededPct), tone:'neg'},
        {label:'Opp Line Breaks', sub:'defensive line breached', v:(s: Stats)=>String(s.oppLineBreak), tone:'neg'},
        {label:'Opp 22m Entries', sub:'entries into our 22', v:(s: Stats)=>String(s.oppEntries), tone:'neg'}
      ]
    }],
    [{
      heading:'Attack',
      rows:[
        {label:'Gainline Success', sub:'share of carries', v:(s: Stats)=>s.gainlinePct+'%', tone:'pos'},
        {label:'Carries', sub:'ball carries logged', v:(s: Stats)=>String(s.carries)},
        {label:'Line Break %', sub:'share of carries', v:(s: Stats)=>fmtPct(s.lineBreakPct), tone:'pos'},
        {label:'Handling Errors', sub:'knock-ons and forward passes', v:(s: Stats)=>String(s.handlingErrors), tone:'neg'},
        {label:'22m Entries', sub:'carried and kicked combined', v:(s: Stats)=>String(s.entries)},
        {label:'Points per Entry', sub:'territory converted', v:(s: Stats)=>fmtVal(s.pointsPer22)},
        {label:'Team PAPDA', sub:'passes per opposition tackle', v:(s: Stats)=>fmtVal(s.ourPapda)}
      ]
    }],
    [{
      heading:'Set Piece',
      rows:[
        {label:'Lineouts W/L', sub:'including steals', v:(s: Stats)=>s.lineoutWon+'/'+s.lineoutLost},
        {label:'Scrums W/L', sub:'own feed (against head)', smallVal:true, v:(s: Stats)=>s.scrumWon+'/'+s.scrumLost+(s.scrumAgainstHead?' ('+s.scrumAgainstHead+')':'')}
      ]
    },{
      heading:'Kicking from Hand',
      rows:kickRows
    }]
  ];
}

export const DEFINITIONS: { area: string; items: { term: string; text: string }[] }[] = [
  {area:'Defence', items:[
    {term:'Tackle Success', text:'Completed tackles as a share of all tackle attempts.'},
    {term:'Opposition PAPDA', text:'Opposition passes per team tackle attempt. A low figure means the defence forces contact early.'},
    {term:'Turnovers Won / Lost', text:'Possession won back, or given away, at the breakdown or in the tackle.'},
    {term:'Penalties Conceded', text:'All penalties awarded against the team.'},
    {term:'Opposition Carries', text:'Every opposition carry into contact, split by whether it got past the gainline.'},
    {term:'Gainline Conceded', text:'Opposition carries that get past the point of contact, as a share of all opposition carries.'},
    {term:'Opposition Line Breaks', text:'Opposition carrier breaches the defensive line entirely into open space.'},
    {term:'Opposition 22m Entries', text:'Times the opposition brings the ball into the team\u2019s 22.'}
  ]},
  {area:'Attack', items:[
    {term:'Gainline Success', text:'Carries that get past the point of contact, as a share of all carries.'},
    {term:'Carries', text:'Every ball carry into contact logged for the team.'},
    {term:'Line Break %', text:'Carries that breach the defensive line entirely, as a share of all carries.'},
    {term:'Handling Errors', text:'Ball lost through knock-ons and forward passes. Also shown per 100 carries.'},
    {term:'22m Entries', text:'Times the team brings the ball into the opposition 22, split by whether the ball was carried or kicked in.'},
    {term:'Points per 22m Entry', text:'Points scored divided by all 22m entries, carried and kicked \u2014 territory converted into score.'},
    {term:'Team PAPDA', text:'Team passes per opposition tackle attempt. A high figure means time and space on the ball.'}
  ]},
  {area:'Set Piece & Kicking', items:[
    {term:'Lineouts Won / Lost', text:'Own throw retained or lost, including steals against the opposition throw.'},
    {term:'Scrums Won / Lost', text:'Own feed retained or lost. Scrums won against the head are shown separately.'},
    {term:'Kicks from Hand', text:'Open play kicks only \u2014 place kicks and restarts are excluded.'},
    {term:'KPAO %', text:'Kick with Positive Attacking Outcome \u2014 share of kicks that gained an advantage.'},
    {term:'Kick Outcomes', text:'22m entry, territorial gain, turnover won, points, penalty for, opposition error, ball retained.'}
  ]}
];
