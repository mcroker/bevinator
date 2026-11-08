/* The keys pane: the shortcuts that do something just now, on the pass on
   show, from the same tables the keys run from (passes.ts, review.ts). It
   follows the context: a question's keys only while it's up, the ⇆
   slider's while it's open, Review's 1–9 as the open event's outcomes. It
   floats over the panel (Keys ⌨ or ?), or has a window of its own
   (panel.tsx with ?kind=keys), which follows the pass the session is on. */

import { state } from '../../state';
import { useStore, useVideo } from '../../ui/hooks';
import { liveRows } from '../../keys';
import { passName, PANE_KEY, toggleKeys, viewKeys } from '../passes';
import { mountWindow } from './Panel';

function KeyList({window: own}: {window?: boolean}){
  useStore();
  useVideo();
  const v = state.view;
  // ? does nothing in a window of its own.
  const groups = liveRows(viewKeys(v).filter(b => !own || b !== PANE_KEY));
  return <>
    {groups.map(([group, rows]) => <div key={group} className="lt-keys-group">
      <h4>{group}</h4>
      {rows.map(([keys, label], i) => <div key={i} className="lt-key"><kbd>{keys}</kbd><span>{label}</span></div>)}
    </div>)}
    {!groups.length && <p className="lt-keys-note">No keys on this view.</p>}
  </>;
}

const viewName = () => passName(state.view);

/** Over the panel, top right. */
export function KeysPane({detach}: {detach?: () => void}){
  return <div className="lt-keys" role="dialog" aria-label="Keyboard shortcuts">
    <div className="lt-keys-head"><span>Keys · {viewName()}</span><span>
      {detach && <button onClick={() => { toggleKeys(); detach(); }} title="Open the keys in a window of their own, following the pass on show">⧉</button>}
      <button onClick={toggleKeys} title="Close (?)">✕</button>
    </span></div>
    <KeyList/>
  </div>;
}

function KeysWindow(){
  useStore();
  document.title = 'Live Tag keys · '+viewName();
  return <div className="lt-body lt-keys-window">
    <div className="lt-keys-head"><span>Keys · {viewName()}</span></div>
    <KeyList window/>
  </div>;
}

export function mountKeys(host: HTMLElement){
  mountWindow(host, <KeysWindow/>);
}
