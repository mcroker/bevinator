import type PptxGenJS from 'pptxgenjs';
import type { Half, PeriodNum, KeyEntry, MatchStats } from '../types';
import type { ShownSection } from '../report';
import type { Metric } from '../report/metric';
import { period } from '../report/periods';
import { computeStats } from '../stats';
import { state } from '../state';
import { PITCH_H, PITCH_W } from '../maps/tools';
import { BRAND, BODY, HEAD } from './theme';
import { addNativeKey } from './key';
import { sportLogic } from '../sports';

/* The slides' layout. What's on them is a report's blocks (report/deck.ts):
   its sections of metrics in three columns, the observations, the maps. */

type Tone = 'pos' | 'neg';
interface Section<R> { heading: string; rows: R[]; }
interface PeriodRow { label: string; value: string; sub?: string; tone?: Tone; dense?: boolean; tiny?: boolean; }
interface CompRow { label: string; sub?: string; v: (s: MatchStats) => string; tone?: Tone; dense?: boolean; tiny?: boolean; }
export interface RenderedMap { name: string; png: string; entries: KeyEntry[]; }

/* A metric as a slide's row: a breakdown (minor) tiny, a dense section's
   rows compact. */
const periodRow = (m: Metric, s: MatchStats, dense?: boolean): PeriodRow =>
  ({label: m.label, value: String(m.value(s)), sub: m.sub?.(s) || m.about, tone: m.tone, dense: dense && !m.minor, tiny: m.minor});
const compRow = (m: Metric, dense?: boolean): CompRow =>
  ({label: m.short ?? m.label, sub: m.about, v: s => String(m.value(s)), tone: m.tone, dense: dense || m.minor, tiny: m.minor});

/** How both sides' points came, under the score. */
const scoreDetail = (s: MatchStats) =>
  sportLogic().scoreDetail(s, 'us')+'   ·   opposition '+sportLogic().scoreDetail(s, 'opp');

export function addPeriodSlide(pptx: PptxGenJS, periodKey: Half, sections: ShownSection[][]){
  const s = computeStats(periodKey);
  const label = period(periodKey).name;
  const slide = pptx.addSlide();
  slide.background = {color: BRAND.navy};

  // header
  slide.addText(label.toUpperCase(), {
    x:0.35, y:0.34, w:4.4, h:0.5, fontFace:HEAD, fontSize:30, bold:true,
    color:BRAND.white, charSpacing:1, margin:0
  });
  slide.addText(s.score.us+'  —  '+s.score.opp, {
    x:4.6, y:0.55, w:5.05, h:0.48, fontFace:HEAD, fontSize:30, bold:true,
    color:BRAND.white, align:'right', margin:0
  });
  slide.addText(scoreDetail(s), {
    x:4.6, y:1.02, w:5.05, h:0.24, fontFace:BODY, fontSize:9, color:BRAND.muted,
    align:'right', margin:0
  });

  // three columns
  const cols: Section<PeriodRow>[][] = sections.map(c => c.map(sec =>
    ({heading: sec.title, rows: sec.metrics.map(m => periodRow(m, s, sec.dense))})));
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


export function addComparisonSlide(pptx: PptxGenJS, periods: [PeriodNum, PeriodNum], sections: ShownSection[][]){
  const [pa, pb] = periods.map(period);
  const a = computeStats(pa.key);
  const b = computeStats(pb.key);
  const slide = pptx.addSlide();
  slide.background = {color: BRAND.navy};

  slide.addText(pa.name.toUpperCase()+' v '+pb.name.toUpperCase(), {
    x:0.35, y:0.56, w:4.1, h:0.46, fontFace:HEAD, fontSize:25, bold:true,
    color:BRAND.white, charSpacing:1, margin:0, fit:'shrink'
  });
  slide.addText(
    pa.short+'  '+a.score.us+' — '+a.score.opp+'      '+pb.short+'  '+b.score.us+' — '+b.score.opp, {
    x:4.6, y:0.52, w:5.05, h:0.48, fontFace:HEAD, fontSize:24, bold:true,
    color:BRAND.white, align:'right', margin:0
  });
  slide.addText(
    'full match '+(a.score.us+b.score.us)+' — '+(a.score.opp+b.score.opp), {
    x:4.6, y:1.0, w:5.05, h:0.24, fontFace:BODY, fontSize:9, color:BRAND.muted,
    align:'right', margin:0
  });

  const cols: Section<CompRow>[][] = sections.map(c => c.map(sec =>
    ({heading: sec.title, rows: sec.metrics.map(m => compRow(m, sec.dense))})));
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
        slide.addText(pa.short, {
          x:xA, y, w:valW, h:headH-0.06, fontFace:HEAD, fontSize:9, bold:true,
          color:BRAND.muted, charSpacing:1, align:'right', margin:0, valign:'middle'
        });
        slide.addText(pb.short, {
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
          fontSize:r.tiny ? 11 : r.dense ? 13 : 15, bold:true,
          color:tone, align:'right', margin:0, valign:'middle'
        });
        slide.addText(r.v(b), {
          x:xB, y:r.dense ? y : y+0.03, w:valW, h:r.dense ? h : 0.33, fontFace:HEAD,
          fontSize:r.tiny ? 11 : r.dense ? 13 : 15, bold:true,
          color:tone, align:'right', margin:0, valign:'middle'
        });
        y += h;
      });
      y += 0.1;
    });
  });

  slide.addText(pa.name.toLowerCase()+' v '+pb.name.toLowerCase(), {
    x:5.3, y:5.19, w:4.35, h:0.26, fontFace:BODY, fontSize:8.5, color:BRAND.muted,
    align:'right', margin:0
  });
}

/* --- Glossary: every metric defined on one slide, a column per column of sections --- */


export function addGlossarySlide(pptx: PptxGenJS, team: string, opp: string, sections: ShownSection[][]){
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

  const glossary = sections.map(c => ({area: c.map(sec => sec.title).join(' & '),
    items: c.flatMap(sec => sec.metrics).filter(m => m.define && !m.minor).map(m => ({term: m.label, text: m.define!}))}));
  glossary.forEach((group, ci) => {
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

export function addObservationsSlide(pptx: PptxGenJS){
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

  // The sport's sections, in its columns (rugby: set piece and kicking share the third).
  const { observationSections: names, observationColumns } = sportLogic();
  const cols: { heading: string; bullets: string[] }[][] = observationColumns.map(keys =>
    keys.map(k => ({heading: names.find(([n]) => n === k)?.[1] ?? k, bullets: obs[k] ?? []})));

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
