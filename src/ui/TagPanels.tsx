/* The tagging tabs: the sport's, one per catalogue section (rugby's:
   Defence, Attack, Set Piece & Kicking, Scoring). Each card names its event types; its buttons come from the catalogue
   (tagging.ts tagButtons), each with how many are tagged in the half. */

import { state } from '../state';
import type { EventType } from '../types';
import { useStore } from './hooks';
import { Info } from './common';
import { def, fits, isEventType, isSuggested, needsReview, roleKey, type Section } from '../catalogue';
import { word } from '../words';
import { sport } from '../sports';
import { logArg, startPrompt, resolvePrompt, dismissPrompt, promptType, tagButtons, type TagButton } from '../tagging';
import { computeStats } from '../stats';

type Team = 'us' | 'opp';

/* With `side` (a card for one side), a type that's either side's gets only
   that side's buttons, and its Detailed button logs it as that side's. */
function sided(b: TagButton, side?: Team): TagButton[] {
  const k = side && isEventType(b.arg.split(':')[0]) ? roleKey(b.arg.split(':')[0] as EventType, 'side') : undefined;
  if(!k) return [b];
  if(b.arg.includes(':'+k+'=')) return b.arg.includes(':'+k+'='+side) ? [b] : [];
  return [{...b, arg: b.arg+(b.arg.includes(':') ? '' : ':')+':'+k+'='+side}];
}

function Grid({types, side}: {types: string; side?: Team}){
  const list = types.split(' ').filter(isEventType) as EventType[];
  const evs = state.events.filter(e => (state.currentHalf === 'all' || e.half === state.currentHalf) && !isSuggested(e));
  return <div className="btn-grid">
    {tagButtons(list).flatMap(b => sided(b, side)).map(b => {
      const [type, outcome, ...kv] = b.arg.split(':');
      const attrs = kv.length ? Object.fromEntries(kv.map(p => p.split('='))) : undefined;
      const count = isEventType(type) ? evs.filter(e => fits(e, type, outcome || undefined, attrs)).length : 0;
      const todo = b.todo && isEventType(type) ? evs.filter(e => fits(e, type, undefined, attrs) && needsReview(e)).length : 0;
      const tap = () => { if(state.currentHalf === 'all') return; if(b.action === 'askOutcome') startPrompt(b.arg); else logArg(b.arg); };
      return <div key={b.arg+(b.only ?? '')} data-arg={b.arg} onClick={tap}
        className={'tagbtn '+b.tone+(b.only ? ' '+b.only+'-only' : '')}>
        {b.label}<span className="count">{count}</span>
        {b.todo && <span className="todo">{todo ? todo+' to review' : ''}</span>}
      </div>;
    })}
  </div>;
}

function TagCard({cls, title, tip, types, side, children}: {cls?: string; title: React.ReactNode; tip?: string; types: string; side?: Team; children?: React.ReactNode}){
  return <div className={'card'+(cls ? ' '+cls : '')}>
    <h3>{title}{tip && <> <Info tip={tip}/></>}</h3>
    <Grid types={types} side={side}/>
    {children}
  </div>;
}

/* Quick mode's outcome prompt (tagging.ts startPrompt): the type's good
   results (its `multi` outcomes), and its other one as Dismiss. Shown on
   the card of the type it's for. */
function OutcomePrompt({types}: {types: string[]}){
  const t = promptType();
  if(!state.pendingKickId || !t || !types.includes(t)) return null;
  const outs = def(t).outcomes, other = outs.find(o => !o.multi);
  return <div className="kick-outcome" style={{display: 'block'}}>
    <p>{word('tag.askOutcome')}</p>
    <div className="outcome-grid">
      {outs.filter(o => o.multi).map(o => <button key={o.key} onClick={() => resolvePrompt(o.key)}>{o.name}</button>)}
    </div>
    <div className="outcome-grid" style={{marginTop: 6}}>
      <button onClick={() => dismissPrompt()} style={{borderColor: 'var(--negative)', color: 'var(--negative)'}}>{(other ? other.name+' / ' : '')+'Dismiss'}</button>
    </div>
  </div>;
}

/* One tagging tab: the sport's cards for a section (sports/rugby/webPanels.ts). */
export function TagPanel({section, active}: {section: Section; active: boolean}){
  useStore();
  const panel = sport().webPanels[section];
  if(!panel) return null;
  const s = computeStats(state.currentHalf);

  return <div className={'panel'+(panel.spread ? ' spread' : '')+(active ? ' active' : '')} id={'panel-'+section}>
    {panel.cards.map((c, i) => <TagCard key={i} cls={c.cls} tip={c.tip} types={c.types.join(' ')} side={c.side}
      title={c.score ? <><span>{(c.score === 'us' ? state.team : state.opp) || (c.score === 'us' ? 'Your team' : 'Opposition')}</span> — <span>{s.score[c.score]}</span> pts</>
        : c.tag ? <>{c.title} — <span className="tag">{c.tag}</span></> : c.title}>
      <OutcomePrompt types={c.types}/>
    </TagCard>)}
  </div>;
}

/** Every tagging tab the sport has, the one on show active. */
export function TagPanels(){
  return <>{(Object.keys(sport().webPanels) as Section[]).map(sec => <TagPanel key={sec} section={sec} active={state.tab === sec}/>)}</>;
}
