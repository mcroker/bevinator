/* ---- map list ---- */

import { state } from '../state';
import { changed } from '../store';
import { newMap } from './tools';
import { activeMap, editableMap } from './pitch';
import { isGenerated } from './generated';
import { flashMapMsg } from './interaction';
import { deleteMap as deleteSharedMap, isSharing, patchMap, pushSettings, putMap } from '../sync/sync';

export function selectMap(id: string){
  state.activeMapId = id;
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
  changed();
}
