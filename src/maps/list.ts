/* ---- map list ---- */

import { $, $input, appRoot } from '../dom';
import { state } from '../state';
import { saveState } from '../persistence';
import { escapeXml, m_inDeck, newMap } from './tools';
import { activeMap, drawPitch } from './pitch';
import { flashMapMsg } from './interaction';

export function paintMapChips(){
  const box = $('mapChips');
  box.innerHTML = state.maps.map(m =>
    '<div class="map-chip'+(m.id===state.activeMapId?' active':'')+'" data-action="selectMap" data-arg="'+escapeXml(m.id)+'">'+
      escapeXml(m.name)+(m.items.length?' · '+m.items.length:'')+
    '</div>').join('') +
    '<div class="map-chip add" data-action="addMap">+ Add map</div>';
  const map = activeMap();
  $input('mapNameInput').value = map ? map.name : '';
  $input('mapInDeck').checked = map ? !!m_inDeck(map) : false;
}

export function selectMap(id: string){
  state.activeMapId = id;
  paintMapChips();
  drawPitch();
  saveState();
}

export function addMap(){
  const name = prompt('Name for the new map', 'Map '+(state.maps.length+1));
  if(name === null || !name.trim()) return;
  const m = newMap(name.trim());
  state.maps.push(m);
  selectMap(m.id);
}

export function renameMap(value: string){
  const map = activeMap();
  if(!map) return;
  map.name = value;
  const chip = appRoot().querySelector('.map-chip.active');
  if(chip) chip.textContent = value + (map.items.length ? ' · '+map.items.length : '');
  saveState();
}

export function setMapInDeck(on: boolean){
  const map = activeMap();
  if(!map) return;
  map.inDeck = !!on;
  saveState();
}

export function deleteMap(){
  const map = activeMap();
  if(!map) return;
  if(state.maps.length === 1){ flashMapMsg('Keep at least one map'); return; }
  if(!confirm('Delete the map "'+map.name+'"?')) return;
  state.maps = state.maps.filter(m => m.id !== map.id);
  state.activeMapId = state.maps[0].id;
  paintMapChips();
  drawPitch();
  saveState();
}
