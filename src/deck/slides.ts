import type PptxGenJS from 'pptxgenjs';
import { KICK_OUTCOMES } from '../constants';
import type { Half, HalfNum, KeyEntry, Stats } from '../types';
import { computeStats } from '../stats';
import { state } from '../state';
import { PITCH_H, PITCH_W } from '../maps/tools';
import { BRAND, BODY, HEAD, fmtPct, fmtVal } from './theme';
import { addNativeKey } from './key';

type PeriodKey = HalfNum | 'all';
type Tone = 'pos' | 'neg';
interface Section<R> { heading: string; rows: R[]; }
interface PeriodRow { label: string; value: string; sub?: string; tone?: Tone; dense?: boolean; tiny?: boolean; }
interface CompRow { label: string; sub?: string; v: (s: Stats) => string; tone?: Tone; dense?: boolean; tiny?: boolean; smallVal?: boolean; }
export interface RenderedMap { name: string; png: string; entries: KeyEntry[]; }

function periodLabelFor(key: PeriodKey){
  return key==='all' ? 'Full Match' : 'Half '+key;
}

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

const statColumns = function(s: Stats): Section<PeriodRow>[][] {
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

export function addPeriodSlide(pptx: PptxGenJS, periodKey: PeriodKey, _team: string, _opp: string){
  const key: Half = periodKey==='all' ? 'all' : (parseInt(String(periodKey)) as HalfNum);
  const s = computeStats(key);
  const label = periodLabelFor(periodKey);
  const slide = pptx.addSlide();
  slide.background = {color: BRAND.navy};

  // header
  slide.addText(label.toUpperCase(), {
    x:0.35, y:0.34, w:4.4, h:0.5, fontFace:HEAD, fontSize:30, bold:true,
    color:BRAND.white, charSpacing:1, margin:0
  });
  slide.addText(s.ourPoints+'  —  '+s.oppPoints, {
    x:4.6, y:0.55, w:5.05, h:0.48, fontFace:HEAD, fontSize:30, bold:true,
    color:BRAND.white, align:'right', margin:0
  });
  slide.addText(s.ourTry+'T '+s.ourConv+'C '+s.ourPen+'P   ·   opposition '+s.oppTry+'T '+s.oppConv+'C '+s.oppPen+'P', {
    x:4.6, y:1.02, w:5.05, h:0.24, fontFace:BODY, fontSize:9, color:BRAND.muted,
    align:'right', margin:0
  });

  // three columns
  const cols = statColumns(s);
  const colW = 2.966, gap = 0.2, startX = 0.35;
  const panelTop = 1.34, panelH = 3.76;
  const rowH = 0.40, headH = 0.34;

  cols.forEach((sections, ci) => {
    const x = startX + ci*(colW+gap);
    slide.addShape(pptx.ShapeType.rect, {
      x, y:panelTop, w:colW, h:panelH,
      fill:{color:BRAND.panel}, line:{color:BRAND.panelAlt, width:0.75}
    });

    let y = panelTop + 0.12;
    sections.forEach(section => {
      slide.addText(section.heading.toUpperCase(), {
        x:x+0.16, y, w:colW-0.32, h:headH-0.06, fontFace:HEAD, fontSize:12.5, bold:true,
        color:BRAND.amber, charSpacing:1.4, margin:0, valign:'middle'
      });
      y += headH;
      section.rows.forEach((r, ri) => {
        const h = r.tiny ? 0.20 : r.dense ? 0.32 : rowH;
        if(ri>0){
          slide.addShape(pptx.ShapeType.rect, {
            x:x+0.16, y:y-0.015, w:colW-0.32, h:0.008,
            fill:{color:BRAND.panelAlt}, line:{color:BRAND.panelAlt, width:0}
          });
        }
        slide.addText(r.label, {
          x:x+0.16, y:r.tiny ? y : y+0.02, w:colW-1.15, h:r.tiny ? h : 0.2,
          fontFace:BODY, fontSize:r.tiny ? 7.5 : r.dense ? 9.5 : 10,
          color:r.tiny ? BRAND.muted : BRAND.white, margin:0, valign:'middle', fit:'shrink'
        });
        if(!r.tiny){
          slide.addText(r.sub || '', {
            x:x+0.16, y:r.dense ? y+0.17 : y+0.2, w:colW-1.10, h:0.18,
            fontFace:BODY, fontSize:6.5, color:BRAND.muted, margin:0, valign:'middle', fit:'shrink'
          });
        }
        slide.addText(r.value, {
          x:x+colW-1.06, y:r.tiny ? y : y+0.03, w:0.9, h:r.tiny ? h : 0.33, fontFace:HEAD,
          fontSize:r.tiny ? 11 : r.dense ? 16 : 19, bold:true,
          color: periodKey==='all' ? BRAND.steel
               : r.tone==='pos' ? BRAND.positive : r.tone==='neg' ? BRAND.negative : BRAND.white,
          align:'right', margin:0, valign:'middle'
        });
        y += h;
      });
      y += 0.1;
    });
  });

  // footer
  slide.addText(label.toLowerCase(), {
    x:5.3, y:5.19, w:4.35, h:0.26, fontFace:BODY, fontSize:8.5, color:BRAND.muted,
    align:'right', margin:0
  });
}

/* --- H1 v H2 comparison: both halves on a single slide --- */

function comparisonColumns(): Section<CompRow>[][] {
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

export function addComparisonSlide(pptx: PptxGenJS, _team: string, _opp: string){
  const a = computeStats(1);
  const b = computeStats(2);
  const slide = pptx.addSlide();
  slide.background = {color: BRAND.navy};

  slide.addText('HALF 1 v HALF 2', {
    x:0.35, y:0.56, w:4.1, h:0.46, fontFace:HEAD, fontSize:25, bold:true,
    color:BRAND.white, charSpacing:1, margin:0, fit:'shrink'
  });
  slide.addText(
    'H1  '+a.ourPoints+' — '+a.oppPoints+'      H2  '+b.ourPoints+' — '+b.oppPoints, {
    x:4.6, y:0.52, w:5.05, h:0.48, fontFace:HEAD, fontSize:24, bold:true,
    color:BRAND.white, align:'right', margin:0
  });
  slide.addText(
    'full match '+(a.ourPoints+b.ourPoints)+' — '+(a.oppPoints+b.oppPoints), {
    x:4.6, y:1.0, w:5.05, h:0.24, fontFace:BODY, fontSize:9, color:BRAND.muted,
    align:'right', margin:0
  });

  const cols = comparisonColumns();
  const colW = 2.966, gap = 0.2, startX = 0.35;
  const panelTop = 1.34, panelH = 3.76;
  const rowH = 0.40, headH = 0.34, valW = 0.62;

  cols.forEach((sections, ci) => {
    const x = startX + ci*(colW+gap);
    const xB = x + colW - 0.16 - valW;
    const xA = xB - valW - 0.06;
    slide.addShape(pptx.ShapeType.rect, {
      x, y:panelTop, w:colW, h:panelH,
      fill:{color:BRAND.panel}, line:{color:BRAND.panelAlt, width:0.75}
    });

    let y = panelTop + 0.12;
    sections.forEach((section, si) => {
      slide.addText(section.heading.toUpperCase(), {
        x:x+0.16, y, w:(si===0 ? colW-1.6 : colW-0.32), h:headH-0.06, fontFace:HEAD,
        fontSize:12.5, bold:true, color:BRAND.amber, charSpacing:1.4, margin:0,
        valign:'middle', fit:'shrink'
      });
      if(si===0){
        slide.addText('H1', {
          x:xA, y, w:valW, h:headH-0.06, fontFace:HEAD, fontSize:9, bold:true,
          color:BRAND.muted, charSpacing:1, align:'right', margin:0, valign:'middle'
        });
        slide.addText('H2', {
          x:xB, y, w:valW, h:headH-0.06, fontFace:HEAD, fontSize:9, bold:true,
          color:BRAND.muted, charSpacing:1, align:'right', margin:0, valign:'middle'
        });
      }
      y += headH;
      section.rows.forEach((r, ri) => {
        if(ri>0){
          slide.addShape(pptx.ShapeType.rect, {
            x:x+0.16, y:y-0.015, w:colW-0.32, h:0.008,
            fill:{color:BRAND.panelAlt}, line:{color:BRAND.panelAlt, width:0}
          });
        }
        const tone = r.tone==='pos' ? BRAND.positive : r.tone==='neg' ? BRAND.negative : BRAND.white;
        const h = r.tiny ? 0.21 : r.dense ? 0.26 : rowH;
        slide.addText(r.label, {
          x:x+0.16, y:r.dense ? y : y+0.02, w:xA-x-0.21, h:r.dense ? h : 0.2,
          fontFace:BODY, fontSize:r.tiny ? 7.5 : r.dense ? 8.5 : 9,
          color:r.tiny ? BRAND.muted : BRAND.white, margin:0, valign:'middle', fit:'shrink'
        });
        if(!r.dense){
          slide.addText(r.sub || '', {
            x:x+0.16, y:y+0.2, w:xA-x-0.21, h:0.18, fontFace:BODY, fontSize:6,
            color:BRAND.muted, margin:0, valign:'middle', fit:'shrink'
          });
        }
        slide.addText(r.v(a), {
          x:xA, y:r.dense ? y : y+0.03, w:valW, h:r.dense ? h : 0.33, fontFace:HEAD,
          fontSize:r.tiny ? 11 : r.dense ? 13 : r.smallVal ? 11.5 : 15, bold:true,
          color:tone, align:'right', margin:0, valign:'middle'
        });
        slide.addText(r.v(b), {
          x:xB, y:r.dense ? y : y+0.03, w:valW, h:r.dense ? h : 0.33, fontFace:HEAD,
          fontSize:r.tiny ? 11 : r.dense ? 13 : r.smallVal ? 11.5 : 15, bold:true,
          color:tone, align:'right', margin:0, valign:'middle'
        });
        y += h;
      });
      y += 0.1;
    });
  });

  slide.addText('half 1 v half 2', {
    x:5.3, y:5.19, w:4.35, h:0.26, fontFace:BODY, fontSize:8.5, color:BRAND.muted,
    align:'right', margin:0
  });
}

/* --- Glossary: every metric defined on one slide --- */

const DEFINITIONS: { area: string; items: { term: string; text: string }[] }[] = [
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

export function addGlossarySlide(pptx: PptxGenJS, team: string, opp: string){
  const slide = pptx.addSlide();
  slide.background = {color: BRAND.navy};

  slide.addText('GLOSSARY', {
    x:0.35, y:0.34, w:4.4, h:0.5, fontFace:HEAD, fontSize:30, bold:true,
    color:BRAND.white, charSpacing:1, margin:0
  });
  slide.addText('WHAT EACH METRIC MEASURES', {
    x:4.6, y:0.7, w:5.05, h:0.3, fontFace:HEAD, fontSize:13, bold:true,
    color:BRAND.amber, charSpacing:2, align:'right', margin:0
  });

  const colW = 2.966, gap = 0.2, startX = 0.35;
  const panelTop = 1.28, panelH = 3.88;
  const entryH = 0.43, headH = 0.3;

  DEFINITIONS.forEach((group, ci) => {
    const x = startX + ci*(colW+gap);
    slide.addShape(pptx.ShapeType.rect, {
      x, y:panelTop, w:colW, h:panelH,
      fill:{color:BRAND.panel}, line:{color:BRAND.panelAlt, width:0.75}
    });
    slide.addText(group.area.toUpperCase(), {
      x:x+0.16, y:panelTop+0.08, w:colW-0.32, h:headH-0.05, fontFace:HEAD, fontSize:12,
      bold:true, color:BRAND.amber, charSpacing:1.4, margin:0, valign:'middle'
    });
    let y = panelTop + 0.08 + headH;
    group.items.forEach((it, i) => {
      if(i>0){
        slide.addShape(pptx.ShapeType.rect, {
          x:x+0.16, y:y-0.025, w:colW-0.32, h:0.008,
          fill:{color:BRAND.panelAlt}, line:{color:BRAND.panelAlt, width:0}
        });
      }
      slide.addText(it.term, {
        x:x+0.16, y, w:colW-0.32, h:0.17, fontFace:BODY, fontSize:9.5, bold:true,
        color:BRAND.white, margin:0, valign:'middle'
      });
      slide.addText(it.text, {
        x:x+0.16, y:y+0.165, w:colW-0.32, h:0.25, fontFace:BODY, fontSize:6.5,
        color:BRAND.muted, margin:0, valign:'top', lineSpacingMultiple:1.12
      });
      y += entryH;
    });
  });

  slide.addText(team+' v '+opp+'  \u00b7  glossary', {
    x:5.3, y:5.19, w:4.35, h:0.26, fontFace:BODY, fontSize:8.5, color:BRAND.muted,
    align:'right', margin:0
  });
}


/* --- Statistical observations: the qualitative read, drafted from the numbers --- */

export function addObservationsSlide(pptx: PptxGenJS, _team: string, _opp: string){
  const obs = state.observations;
  const slide = pptx.addSlide();
  slide.background = {color: BRAND.navy};

  slide.addText('STATISTICAL OBSERVATIONS', {
    x:0.35, y:0.34, w:6.2, h:0.5, fontFace:HEAD, fontSize:28, bold:true,
    color:BRAND.white, charSpacing:1, margin:0, fit:'shrink'
  });
  slide.addText('full match', {
    x:6.6, y:0.7, w:3.05, h:0.28, fontFace:BODY, fontSize:9.5, color:BRAND.muted,
    align:'right', margin:0
  });
  // The Report's summary, in the room between the title and the panels.
  if(state.summary.trim()) slide.addText(state.summary.trim().replace(/\s*\n\s*/g, ' · '), {
    x:0.35, y:0.92, w:9.3, h:0.36, fontFace:BODY, fontSize:10, color:BRAND.white,
    margin:0, valign:'middle', fit:'shrink'
  });

  const cols: { heading: string; bullets: string[] }[][] = [
    [{heading:'Defence', bullets:obs.defence}],
    [{heading:'Attack', bullets:obs.attack}],
    [{heading:'Set Piece', bullets:obs.setpiece}, {heading:'Kicking from Hand', bullets:obs.kicking}]
  ];

  const colW = 2.966, gap = 0.2, startX = 0.35;
  const panelTop = 1.34, panelH = 3.76;

  cols.forEach((sections, ci) => {
    const x = startX + ci*(colW+gap);
    slide.addShape(pptx.ShapeType.rect, {
      x, y:panelTop, w:colW, h:panelH,
      fill:{color:BRAND.panel}, line:{color:BRAND.panelAlt, width:0.75}
    });

    // Split the column between its sections so a two-section column still fits.
    const usable = panelH - 0.24;
    const weights = sections.map(sec => Math.max(1, sec.bullets.length));
    const total = weights.reduce((a,b)=>a+b, 0);
    let y = panelTop + 0.12;

    sections.forEach((sec, si) => {
      const share = sections.length === 1 ? usable : (usable - 0.08) * (weights[si]/total);
      slide.addText(sec.heading.toUpperCase(), {
        x:x+0.16, y, w:colW-0.32, h:0.28, fontFace:HEAD, fontSize:12.5, bold:true,
        color:BRAND.amber, charSpacing:1.4, margin:0, valign:'middle', fit:'shrink'
      });
      const bodyY = y + 0.32;
      const bodyH = Math.max(0.3, share - 0.32);
      const runs: PptxGenJS.TextProps[] = sec.bullets.length
        ? sec.bullets.map((b, i) => ({
            text: b,
            options: {bullet:{code:'2022'}, breakLine:true, paraSpaceAfter: i === sec.bullets.length-1 ? 0 : 5}
          }))
        : [{text:'Nothing flagged in this period.', options:{color:BRAND.muted, italic:true}}];
      slide.addText(runs, {
        x:x+0.16, y:bodyY, w:colW-0.32, h:bodyH, fontFace:BODY, fontSize:8.5,
        color:BRAND.white, margin:0, valign:'top', lineSpacingMultiple:1.06, fit:'shrink'
      });
      y += share + (si < sections.length-1 ? 0.08 : 0);
    });
  });

  slide.addText('statistical observations', {
    x:5.3, y:5.19, w:4.35, h:0.26, fontFace:BODY, fontSize:8.5, color:BRAND.muted,
    align:'right', margin:0
  });
}

/* --- Pitch maps: two portrait maps to a slide --- */

export function addMapSlides(pptx: PptxGenJS, rendered: RenderedMap[]){
  for(let i=0; i<rendered.length; i+=2){
    const pair = rendered.slice(i, i+2);
    const slide = pptx.addSlide();
    slide.background = {color: BRAND.navy};

    slide.addText(pair.length > 1 ? 'PITCH MAPS' : pair[0].name.toUpperCase(), {
      x:0.35, y:0.34, w:4.0, h:0.44, fontFace:HEAD, fontSize:24, bold:true,
      color:BRAND.white, charSpacing:1, margin:0, fit:'shrink'
    });

    // The slide is 10 x 5.625in. Height is the binding constraint on a
    // portrait pitch, so size from that and keep the 700:1200 ratio.
    // Each map sits beside its own key.
    const top = 1.30, imgH = 3.82, imgW = imgH * (PITCH_W/PITCH_H);
    const keyW = 1.42, keyGap = 0.14;
    const unitW = imgW + keyGap + keyW;
    const gapX = 0.5;
    const blockW = pair.length > 1 ? unitW*2 + gapX : unitW;
    const startX = (10 - blockW)/2;

    pair.forEach((m, k) => {
      const x = startX + k*(unitW + gapX);
      slide.addText(m.name.toUpperCase(), {
        x:x, y:top-0.30, w:unitW, h:0.26, fontFace:HEAD, fontSize:11, bold:true,
        color:BRAND.amber, charSpacing:1.2, margin:0, fit:'shrink'
      });
      slide.addImage({data:m.png, x:x, y:top, w:imgW, h:imgH});
      if(m.entries && m.entries.length){
        addNativeKey(pptx, slide, m.entries, x + imgW + keyGap, top + 0.04, keyW);
      }
    });

    slide.addText('pitch maps', {
      x:5.3, y:5.19, w:4.35, h:0.26, fontFace:BODY, fontSize:8.5, color:BRAND.muted,
      align:'right', margin:0
    });
  }
}
