/* Pitch maps: the list of maps, the tools, and the pitch to draw on. The
   SVG itself is built as markup by maps/pitch.ts, which the deck shares. */

import { state } from '../state';
import { useStore } from './hooks';
import { Info, Msg, SharedInput } from './common';
import { LINE_TOOLS, MAP_COLOURS, MARKER_TOOLS, TEXT_TOOLS, markerGlyph, m_inDeck } from '../maps/tools';
import { activeMap, pitchSvg, PITCH_VIEWBOX } from '../maps/pitch';
import { generatedMaps, isGenerated } from '../maps/generated';
import { addMap, deleteMap, renameMap, selectMap, setMapInDeck } from '../maps/list';
import { clearMap, onPitchDown, onPitchLeave, onPitchUp, setMapColour, setMapTool, toolHint, undoMapItem } from '../maps/interaction';

type PaletteTool = {key: string; name: string; short?: string; colour?: string; shape?: (typeof MARKER_TOOLS)[number]['shape']; dash?: string};

function Tool({t, glyph}: {t: PaletteTool; glyph: boolean}){
  const c = t.colour || 'currentColor';
  const ring = t.colour === '#FFFF00' ? ' stroke="#8A7A00" stroke-width="1"' : '';
  const svg = glyph ? markerGlyph(t.shape, c, 15, ring)
    : t.dash !== undefined ? '<line x1="1" y1="12" x2="14" y2="3" stroke="'+c+'" stroke-width="2.2"'+(t.dash ? ' stroke-dasharray="'+t.dash.split(' ').map(n => Math.max(1, Math.round(Number(n)/5))).join(' ')+'"' : '')+'/>' : '';
  return <div className={'tool'+(state.mapTool === t.key ? ' active' : '')} onClick={() => setMapTool(t.key)}>
    {svg && <svg viewBox="0 0 15 15" dangerouslySetInnerHTML={{__html: svg}}/>}<span>{t.short || t.name}</span>
  </div>;
}

export function MapsPanel({active, children}: {active: boolean; children?: React.ReactNode}){
  useStore();
  const map = activeMap();
  const gen = isGenerated(state.activeMapId);
  return <div className={'panel'+(active ? ' active' : '')} id="panel-maps">
    <div className={'card'+(gen ? ' gen-map' : '')}>
      <h3>Pitch Maps <Info tip="Draw try origination and any other pitch map by hand, after the match. Maps save inside the match file and go into the deck two to a slide."/></h3>
      <div className="map-bar">
        {state.maps.map(m => <div key={m.id} className={'map-chip'+(m.id === state.activeMapId ? ' active' : '')} onClick={() => selectMap(m.id)}>
          {m.name+(m.items.length ? ' · '+m.items.length : '')}</div>)}
        <div className="map-chip add" onClick={addMap}>+ Add map</div>
        {/* Drawn from the events (maps/generated.ts): read-only. */}
        {generatedMaps().map(m => <div key={m.id} className={'map-chip gen'+(m.id === state.activeMapId ? ' active' : '')} onClick={() => selectMap(m.id)} title="Drawn from the tagged events">
          {m.name+' · '+m.items.length+' · auto'}</div>)}
      </div>
      <div className="map-meta">
        <SharedInput className="map-name-input" id="mapNameInput" placeholder="Map name" edit="mapName" value={map?.name ?? ''} onChange={renameMap}/>
        <label><input type="checkbox" checked={map ? !!m_inDeck(map) : false} onChange={e => setMapInDeck(e.target.checked)}/> Include in deck</label>
        <button className="secondary" data-action="deleteMap" onClick={deleteMap}>Delete map</button>
      </div>
      {children}
      <div className="map-layout">
        <div>
          <div className="tool-group"><div className="gh">Markers</div><div className="tool-grid">{MARKER_TOOLS.map(t => <Tool key={t.key} t={t} glyph/>)}</div></div>
          <div className="tool-group"><div className="gh">Lines</div><div className="tool-grid">{LINE_TOOLS.map(t => <Tool key={t.key} t={t} glyph={false}/>)}</div></div>
          <div className="tool-group"><div className="gh">Text</div><div className="tool-grid">{TEXT_TOOLS.map(t => <Tool key={t.key} t={t} glyph={false}/>)}</div></div>
          <div className="tool-group"><div className="gh">Colour</div><div className="swatches" id="swatches">
            {MAP_COLOURS.map(c => <div key={c} className={'swatch'+(state.mapColour === c ? ' active' : '')} style={{background: c}} onClick={() => setMapColour(c)}/>)}
          </div></div>
        </div>
        <div className="pitch-wrap">
          <svg id="pitchSvg" viewBox={PITCH_VIEWBOX} xmlns="http://www.w3.org/2000/svg"
            onPointerDown={e => onPitchDown(e.nativeEvent, e.currentTarget)} onPointerUp={e => onPitchUp(e.nativeEvent, e.currentTarget)} onPointerLeave={onPitchLeave}
            dangerouslySetInnerHTML={{__html: pitchSvg(map)}}/>
          <div className="pitch-actions">
            <button className="secondary" onClick={undoMapItem}>Undo last</button>
            <button className="secondary" onClick={clearMap}>Clear map</button>
            <Info tip={toolHint()}/>
            <Msg k="map" style={{fontSize: 12, color: 'var(--muted)', alignSelf: 'center'}}/>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
