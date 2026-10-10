/* The one set of buttons for adding events and marks at the video's
   time, on every pass that adds anything: Track's marks, Tag's events,
   Rucks' timings. What each pass offers is `addButtons` (ext/passes.ts),
   beside the same pass's keys; this only draws it. */

import { state, type View } from '../../state';
import { useStore, useVideo } from '../../ui/hooks';
import { addButtons, type AddBtn } from '../passes';

const Btn = ({b}: {b: AddBtn}) =>
  <button className={'tagbtn neutral'+(b.on ? ' on' : '')+(b.tone ? ' '+b.tone : '')} disabled={b.disabled}
    title={b.title ? b.title+(b.hint ? ' ('+b.hint+')' : '') : b.hint} onClick={b.run}>
    {b.label}{b.hint && <span className="kb">{b.hint}</span>}</button>;

export function AddPad({view = state.view}: {view?: View}){
  useStore();
  useVideo(); // what's lit or greyed follows the video
  const list = addButtons(view);
  if(!list.length) return null;
  const main = list.filter(b => b.row !== 'minor'), minor = list.filter(b => b.row === 'minor');
  return <div className={'lt-add lt-add-'+view}>
    {main.length > 0 && <div className="lt-add-grid">{main.map(b => <Btn key={b.id} b={b}/>)}</div>}
    {minor.length > 0 && <div className="lt-add-minor">{minor.map(b => <Btn key={b.id} b={b}/>)}</div>}
  </div>;
}
