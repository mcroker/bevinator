/* The open item's box, one component on every discrete pass of both
   builds (the extension's Confirm, Check, Details, Timing, Players, and
   the web's Review): ‹ Prev / Next › through the tab's list, and the item
   card. What differs per pass is its definition (ext/passes.ts PASS_DEFS:
   its discrete def's `own`, `fields`, `choices`, `row`, `clip`, and its
   keys for the foot), never a copy of the card. */

import { periodWords } from '../periods';
import type { ReactNode } from 'react';
import type { View } from '../state';
import type { TagEvent, TrackMark } from '../types';
import { changed } from '../store';
import { fmtClock } from '../clock';
import { isRejected, suggestedLabel } from '../catalogue';
import { restoreSuggestion, suggestionReason } from '../engines';
import { isExternal, markLabel } from '../track';
import {
  PASS_DEFS, eventSpec, decideEvent, decideKeys, type AddBtn, isMark, itemAdvantage, itemClip, itemKick, playAdvantage,
  itemNav, openItem, stepItem, veoName,
} from '../ext/passes';
import { ChoiceRow, ClipRow, DecideRow, ItemBox, ItemLine } from './PassCard';
import { EventFields } from './EventFields';
import { PlainItem } from './MatchList';
import { TypeSelect, eventWhere } from './Review';

type Item = TagEvent | TrackMark;

/* The box: the open item, ‹ Prev / Next › through the tab's list. */
export function DiscreteBox({view, className, empty, children}: {view: View; className?: string; empty: string; children: (x: Item) => ReactNode}){
  const n = itemNav(view);
  return <ItemBox className={className} todo={n.todo} at={n.at} count={n.list.length} noun={n.noun} step={dir => stepItem(view, dir)}
    empty={n.list.length ? 'Pick one below, or step through with Next ›.' : empty}>
    {n.open && children(n.open)}
  </ItemBox>;
}

/** The open item's clip: ▶ and its ends moved (ui/PassCard.tsx ClipRow). */
function PlayItem({view, x}: {view: View; x: Item}){
  const base = itemClip(view, x), adv = itemAdvantage(view, x), kick = itemKick(x);
  const also = adv?.videoTime != null && <button className="rv-clip" onClick={() => playAdvantage(view, x)}
    title={'Advantage may still have been in play: play from 3 s before it was signalled ('+fmtClock(adv.videoTime)+') to the clip\'s end'}>▶ Advantage</button>;
  return base ? <ClipRow id={x.id} base={base} play={() => openItem(view, x)} also={also} kick={kick}/> : null;
}

/* A mark that isn't the pass's own (the filter shows it): what it is and its clip. */
const Plain = ({view, x}: {view: View; x: Item}) => <PlainItem x={x} clip={itemClip(view, x)} play={() => openItem(view, x)}/>;

/* The box, the same on every discrete pass for every row it opens:
   - its line: when, what, where and whose (an event), and its status;
   - a suggestion's reason, and its clip;
   - the pass's own row of choices for its own kind of item (`row` and
     `choices` in PASS_DEFS: a dead ball's why, a half marker's time, a
     tackle's ruck, who's named), the same choices the pad offers;
   - an event's fields: what its stage asks (fields.ts: the catalogue's
     ask.confirm / ask.check, Details' outcome and details, and Where when
     its place is wanted), or the pass's own `fields` (a dead ball's
     offence, Details' everything);
   - the foot: what Esc and Enter do here just now (the pass's keys, as
     the pad's top-right keys are), Delete for an event tagged by hand,
     Reject for a suggestion with no key for it, Restore for a rejected
     one, and the type select.
   A mark that isn't the pass's own gets its line and clip (PlainItem). */
export function ItemCard({view, x}: {view: View; x: Item}){
  const d = PASS_DEFS[view].discrete!, own = d.own(x);
  if(isMark(x) && !own) return <Plain view={view} x={x}/>;
  const e = isMark(x) ? undefined : x, todo = d.todo(x);
  const spec = own ? d.fields?.(x) ?? null : eventSpec(view, e!);
  const choices = own ? d.choices?.(x) ?? [] : [];
  const [rej, acc] = decideKeys(view);
  const btn = (b: AddBtn | null, more: object = {}) => b && {label: b.label, run: b.run, title: b.title, hint: b.hint, disabled: b.disabled, usage: b.id, ...more};
  const foot = e && isRejected(e)
    ? [{label: 'Restore', sug: true, run: () => { restoreSuggestion(e); changed(); }, title: 'Not rejected after all: a suggestion again, to take or reject'}]
    : [e && !(e.auto && rej) && {label: e.auto ? 'Reject' : 'Delete', del: true, usage: 'reject', run: () => decideEvent(view, e, false),
        title: e.auto ? 'Not right: the suggestion goes, for good' : 'Delete this event'},
      btn(rej, {del: true}), btn(acc, {sug: !!e?.auto})];
  return <>
    <ItemLine t={periodWords(x.half).short+' '+x.time} label={e ? suggestedLabel(e) : isExternal(x as TrackMark) ? veoName(x as TrackMark) : markLabel(x as TrackMark)}
      ctx={e && eventWhere(e)} todo={todo}
      badge={e && isRejected(e) ? 'Rejected' : e?.auto ? 'Suggested' : todo ? 'To do' : 'Done'}/>
    {e?.auto && <div className="rv-why">{suggestionReason(e)}</div>}
    <PlayItem view={view} x={x}/>
    {d.row && own && <ChoiceRow label={d.row.label} note={d.row.note?.(x)} need={todo && !choices.some(c => c.on)}
      choices={choices.map(c => ({...c, usage: c.usage ?? c.id}))}/>}
    {spec && <EventFields {...spec} numbered={d.numbered}/>}
    <DecideRow left={e && <TypeSelect e={e}/>} buttons={foot}/>
  </>;
}
