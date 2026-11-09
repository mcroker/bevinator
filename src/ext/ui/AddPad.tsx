/* The one set of buttons for adding events and marks at the video's
   time: the tag pad (`TagPad`), one box on every pass, holding the pass's
   own add buttons and Tag's (which are big is the pass's `bigTags`). Every
   event goes in it, never a pad of its own. What each pass offers is
   `tagButtons` (ext/passes.ts), beside the same pass's keys; this only
   draws it. (AddPad with `buttons` also draws an open item's choices in
   its box: Timing's.) On Trace and Tag its big buttons are on the card,
   the rest behind More…; on a discrete pass, and Setup, all of it is
   behind Add event. Both are one pop-up (`TagPopup`), which pauses the
   video while it's open. */

import { state, type View } from '../../state';
import { useStore, useVideo } from '../../ui/hooks';
import { addButtons, closeAdd, inlineTags, openAdd, popupTags, type AddBtn } from '../passes';

const Btn = ({b, onDone}: {b: AddBtn; onDone?: () => void}) =>
  <button data-usage={b.usage ?? b.id} className={'tagbtn neutral'+(b.on ? ' on' : '')+(b.tone ? ' '+b.tone : '')} disabled={b.disabled}
    title={b.title ? b.title+(b.hint ? ' ('+b.hint+')' : '') : b.hint} onClick={() => { b.run?.(); onDone?.(); }}>
    {b.label}{b.hint && <span className="kb">{b.hint}</span>}</button>;

/** `onDone`: after a button has run (the pop-up closes). */
export function AddPad({view = state.view, buttons, kind = view, onDone}: {view?: View; buttons?: AddBtn[]; kind?: string; onDone?: () => void}){
  useStore();
  useVideo(); // what's lit or greyed follows the video
  const list = buttons ?? addButtons(view);
  if(!list.length) return null;
  const main = list.filter(b => b.row !== 'minor'), minor = list.filter(b => b.row === 'minor');
  return <div className={'lt-add lt-add-'+kind}>
    {main.length > 0 && <div className="lt-add-grid">{main.map(b => <Btn key={b.id} b={b} onDone={onDone}/>)}</div>}
    {minor.length > 0 && <div className="lt-add-minor">{minor.map(b => <Btn key={b.id} b={b} onDone={onDone}/>)}</div>}
  </div>;
}

/** The tag pad on the card (Trace, Tag): the big buttons, then More…
    for the rest, in the pop-up; with the list beside the panel, the rest
    on the card, small and grey, and no More…. */
export function TagPad({view = state.view}: {view?: View}){
  useStore();
  const more = popupTags(view).length > 0;
  return <div className="lt-tagpad">
    <AddPad view={view} buttons={inlineTags(view)} kind="tags"/>
    {more && <TagPopup view={view} label="More…" head="More events" className="lt-more-btn"
      title="The rest of the events, full size (the video pauses while you choose). Their keys work without opening this."/>}
  </div>;
}

/** + Add event on a discrete pass and Setup: the whole tag pad, in the pop-up. */
export const AddEvent = ({view = state.view}: {view?: View}) =>
  <TagPopup view={view} label="+ Add event" head="Add event" className="lt-addevent-btn"
    title="Tag an event at the video's time (the video pauses while you choose). Every tag key works without opening this."/>;

/** A button, and the pop-up over the panel while it's open (`popupTags`:
    what isn't on the card). One controller (`openAdd` / `closeAdd`,
    `state.addOpen`) for it and the StreamDock pad: the video pauses while
    it's up; one tag, Cancel, Esc or a tap outside closes it and plays on
    if it was playing. The keys tag as ever, open or not. */
function TagPopup({view, label, head, className, title}: {view: View; label: string; head: string; className: string; title: string}){
  useStore();
  return <div className="lt-addevent">
    <button className={className+(state.addOpen ? ' on' : '')} onClick={() => state.addOpen ? closeAdd() : openAdd()} title={title}>{label}</button>
    {state.addOpen && <>
      <div className="lt-pop-shade" onClick={closeAdd}/>
      <div className="lt-pop lt-addpop" role="dialog" aria-label={head}>
        <div className="lt-addpop-head"><span>{head}{state.addResume ? ' · paused' : ''}</span>
          <button onClick={closeAdd} title="Close without tagging (Esc)">Cancel</button></div>
        <AddPad view={view} buttons={popupTags(view)} kind="tags" onDone={closeAdd}/>
      </div>
    </>}
  </div>;
}
