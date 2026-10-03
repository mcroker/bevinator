import PptxGenJS from 'pptxgenjs';
import { $, oppName, teamName } from '../dom';
import { keyEntries } from '../maps/pitch';
import { decksMaps, mapToPng } from '../maps/raster';
import { addComparisonSlide, addMapSlides, addObservationsSlide, addPeriodSlide } from './slides';

function buildDeck(){
  const team = teamName() || 'Team';
  const opp = oppName() || 'Opposition';

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = team+' v '+opp+' — match analysis';

  addComparisonSlide(pptx, team, opp);
  addPeriodSlide(pptx, 'all', team, opp);
  addObservationsSlide(pptx, team, opp);

  const safeTeam = team.replace(/[^a-zA-Z0-9]+/g,'-');
  const safeOpp = opp.replace(/[^a-zA-Z0-9]+/g,'-');
  const forDeck = decksMaps();

  return Promise.all(forDeck.map(m => mapToPng(m).then(png => ({name:m.name, png:png, entries:keyEntries(m)}))))
    .then(rendered => {
      if(rendered.length) addMapSlides(pptx, rendered);
      return pptx.writeFile({fileName:safeTeam+'-v-'+safeOpp+'.pptx'});
    });
}

export function exportDeck(){
  const msg = $('deckMsg');
  msg.textContent = 'Building…';
  buildDeck().then(()=>{
    msg.textContent = 'Deck downloaded ✓';
    setTimeout(()=>msg.textContent='', 2500);
  }).catch((err: Error)=>{
    msg.textContent = 'Export failed — '+err.message;
  });
}
