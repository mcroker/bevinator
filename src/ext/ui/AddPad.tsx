/* The one set of buttons for adding events and marks at the video's
   time: the tag pad (`TagPad`), one box on every pass, holding the pass's
   own add buttons and Tag's (which are big is the pass's `bigTags`). Every
   event goes in it, never a pad of its own. What each pass offers is
   `tagButtons` (ext/passes.ts), beside the same pass's keys; this only
   draws it. (AddPad with `buttons` also draws an open item's choices in
   its box: Timing's.) */

import { state, type View } from '../../state';
import { useStore, useVideo } from '../../ui/hooks';
import { PASS_DEFS, addButtons, tagButtons, type AddBtn } from '../passes';

const Btn = ({b}: {b: AddBtn}) =>
  <button data-usage={b.usage ?? b.id} className={'tagbtn neutral'+(b.on ? ' on' : '')+(b.tone ? ' '+b.tone : '')} disabled={b.disabled}
    title={b.title ? b.title+(b.hint ? ' ('+b.hint+')' : '') : b.hint} onClick={b.run}>
    {b.label}{b.hint && <span className="kb">{b.hint}</span>}</button>;

export function AddPad({view = state.view, buttons, kind = view}: {view?: View; buttons?: AddBtn[]; kind?: string}){
  useStore();
  useVideo(); // what's lit or greyed follows the video
  const list = buttons ?? addButtons(view);
  if(!list.length) return null;
  const main = list.filter(b => b.row !== 'minor'), minor = list.filter(b => b.row === 'minor');
  return <div className={'lt-add lt-add-'+kind}>
    {main.length > 0 && <div className="lt-add-grid">{main.map(b => <Btn key={b.id} b={b}/>)}</div>}
    {minor.length > 0 && <div className="lt-add-minor">{minor.map(b => <Btn key={b.id} b={b}/>)}</div>}
  </div>;
}

/** Tag's buttons on a pass other than Tag: its own types big, the rest
    small. Folded away to start with where the pass says (`padFolded`):
    opened, it stays open while the panel is up. */
export function TagPad({view = state.view}: {view?: View}){
  const pad = <AddPad view={view} buttons={tagButtons(view)} kind="tags"/>;
  return PASS_DEFS[view].padFolded ? <details className="lt-tagpad-fold"><summary>Add or tag</summary>{pad}</details> : pad;
}
