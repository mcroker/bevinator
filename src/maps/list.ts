/* ---- map list ---- */

import { $, $input, appRoot } from '../dom';
import { state } from '../state';
import { changed } from '../store';
import { escapeXml, m_inDeck, newMap } from './tools';
import { activeMap, drawPitch, editableMap } from './pitch';
import { generatedMaps, isGenerated } from './generated';
import { flashMapMsg } from './interaction';
import { deleteMap as deleteSharedMap, isSharing, patchMap, pushSettings, putMap } from '../sync/sync';

export function paintMapChips(){
  const box = $('mapChips');
  box.innerHTML = state.maps.map(m =>
    '<div class="map-chip'+(m.id===state.activeMapId?' active':'')+'" data-action="selectMap" data-arg="'+escapeXml(m.id)+'">'+
      escapeXml(m.name)+(m.items.length?' · '+m.items.length:'')+
    '</div>').join('') +
    '<div class="map-chip add" data-action="addMap">+ Add map</div>' +
    // Drawn from the events (maps/generated.ts): read-only.
    generatedMaps().map(m =>
      '<div class="map-chip gen'+(m.id===state.activeMapId?' active':'')+'" data-action="selectMap" data-arg="'+escapeXml(m.id)+'" title="Drawn from the tagged events">'+
        escapeXml(m.name)+' · '+m.items.length+' · auto</div>').join('');
  appRoot().querySelector('.app')?.classList.toggle('gen-map', isGenerated(state.activeMapId));
  const map = activeMap();
  // Don't fight someone typing a new name as another device's change lands.
  const nameInput = $input('mapNameInput');
  if(appRoot().activeElement !== nameInput) nameInput.value = map ? map.name : '';
  $input('mapInDeck').checked = map ? !!m_inDeck(map) : false;
}

export function selectMap(id: string){
  state.activeMapId = id;
  paintMapChips();
  drawPitch();
  changed();
}

export function addMap(){
  const name = prompt('Name for the new map', 'Map '+(state.maps.length+1));
  if(name === null || !name.trim()) return;
  const m = newMap(name.trim());
  state.maps.push(m);
  putMap(m);
  selectMap(m.id);
}

export function renameMap(value: string){
  const map = editableMap();
  if(!map) return;
  map.name = value;
  const chip = appRoot().querySelector('.map-chip.active');
  if(chip) chip.textContent = value + (map.items.length ? ' · '+map.items.length : '');
  patchMap(map);
  changed();
}

export function setMapInDeck(on: boolean){
  if(isGenerated(state.activeMapId)){ state.genInDeck = {...state.genInDeck, [state.activeMapId!]: !!on}; pushSettings(); changed(); return; }
  const map = activeMap();
  if(!map) return;
  map.inDeck = !!on;
  patchMap(map);
  changed();
}

export function deleteMap(){
  const map = editableMap();
  if(!map) return;
  if(state.maps.length === 1){ flashMapMsg('Keep at least one map'); return; }
  if(!confirm('Delete the map "'+map.name+'"'+(isSharing() ? ' for everyone on this match' : '')+'?')) return;
  state.maps = state.maps.filter(m => m.id !== map.id);
  deleteSharedMap(map);
  state.activeMapId = state.maps[0].id;
  paintMapChips();
  drawPitch();
  changed();
}
