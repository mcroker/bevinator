/* A report as a PowerPoint deck: a slide (or more) per block for the deck
   (report/types.ts), laid out by slides.ts. */

import PptxGenJS from 'pptxgenjs';
import { oppName, teamName } from '../state';
import { flash, say } from '../flash';
import { keyEntries } from '../maps/pitch';
import { decksMaps, mapToPng } from '../maps/raster';
import { blocksFor, columnsShown, reportById } from '../report';
import type { ReportDef } from '../report/types';
import { addComparisonSlide, addMapSlides, addObservationsSlide, addPeriodSlide, type RenderedMap } from './slides';

/** The deck's slides, but the maps (which need drawing first); test/outputs.ts reads them. */
export function addReportSlides(pptx: PptxGenJS, r: ReportDef, maps: RenderedMap[] = []){
  for(const b of blocksFor(r, 'deck')){
    if(b.kind === 'compare') addComparisonSlide(pptx, b.periods, columnsShown(b.columns));
    else if(b.kind === 'stats') addPeriodSlide(pptx, b.period ?? 'all', columnsShown(b.columns));
    else if(b.kind === 'observations') addObservationsSlide(pptx);
    else if(b.kind === 'maps' && maps.length) addMapSlides(pptx, maps);
  }
}

function buildDeck(r: ReportDef){
  const team = teamName() || 'Team';
  const opp = oppName() || 'Opposition';

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = team+' v '+opp+' — '+r.name.toLowerCase();

  const safeTeam = team.replace(/[^a-zA-Z0-9]+/g,'-');
  const safeOpp = opp.replace(/[^a-zA-Z0-9]+/g,'-');
  const forDeck = blocksFor(r, 'deck').some(b => b.kind === 'maps') ? decksMaps() : [];

  return Promise.all(forDeck.map(m => mapToPng(m).then(png => ({name:m.name, png:png, entries:keyEntries(m)}))))
    .then(rendered => {
      addReportSlides(pptx, r, rendered);
      return pptx.writeFile({fileName:safeTeam+'-v-'+safeOpp+'.pptx'});
    });
}

/** A report's deck (the match report's unless said). */
export function exportDeck(id?: string){
  say('deck', 'Building…');
  buildDeck(reportById(id)).then(() => flash('deck', 'Deck downloaded ✓', false, 2500))
    .catch((err: Error) => say('deck', 'Export failed — '+err.message, true));
}
