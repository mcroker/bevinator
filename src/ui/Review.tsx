/* Review (Details, pass 4, in the extension): one event at a time. The open event is a card at the
   top with everything about it, what it still needs marked, and ‹ Prev /
   Next › to step through; under it, every event in match order with
   Track's changes between them, in Track's list (LogList), to pick one
   from. review.ts does the work. */

import { useEffect, useRef } from 'react';
import { state } from '../state';
import type { TagEvent } from '../types';
import { useEnv, useStore, useVideo } from './hooks';
import { Msg } from './common';
import { ClipRow, ItemBox, PassCard } from './PassCard';
import { type LogRow } from './LogList';
import { FilterBox, ListFilter, MatchList, PlainItem, type Source } from './MatchList';
import { sourceById } from '../listFilter';
import { keyFor } from '../keys';
import {
  CATALOGUE, EVENT_TYPES, def, eventLabel, needsInfo, toneOf,
} from '../catalogue';
import { canSeek, fmtClock, videoPlaying } from '../clock';
import { deadSpans, eventContext, isExternal, markLabel, removeMark, zoneName } from '../track';
import {
  changeType, detailsSpec, followVideo, openEvent, ordered, reviewItems, reviewTodo, reviewAcceptAll, reviewDelete, toDetail,
  reviewKey, reviewAcceptNext, canAcceptNext, hasNextToReview, reviewClipOf, reviewOpenEvent, reviewPlayClip, reviewStep, reviewSuggest,
} from '../review';
import { videoNow } from '../session/video';
import { suggestionWhy } from '../infer';
import { EventFields } from './EventFields';

function Editor({e}: {e: TagEvent}){
  const d = def(e.type);
  // For a mis-tap: another type from the same tab. A follow-up flag can become anything.
  const same = d.section === 'other' ? EVENT_TYPES : EVENT_TYPES.filter(t => CATALOGUE[t].section === d.section);
  return <div className="rv-edit">
    {/* The shared card (EventFields): its put-in and first details, the
        outcome reading against them, the rest, and where it was (clicked
        on the video while it's open). */}
    <EventFields {...detailsSpec(e)} numbered/>
    <div className="rv-row rv-tools">
      <select title="Change the type" value={e.type} onChange={ev => changeType(ev.target.value)}>
        {same.map(t => <option key={t} value={t}>{CATALOGUE[t].name}</option>)}
      </select>
      <span className="rv-end">
        <button data-usage="reject" className="rv-del" onClick={reviewDelete}>Delete</button>
        <AcceptNext e={e}/>
      </span>
    </div>
  </div>;
}

/* Accept, and on to the next event still to review; just Accept when none is left. */
function AcceptNext({e}: {e: TagEvent}){
  const next = hasNextToReview();
  const tip = e.auto ? 'Take the suggestion ('+suggestionWhy(e)+')'+(next ? ', then go on to the next event still to review' : '')
    : next ? 'Go on to the next event still to review' : 'Nothing left to review';
  return <button data-usage="accept" className={'rv-next-todo'+(e.auto ? ' sug' : '')} onClick={reviewAcceptNext} disabled={!canAcceptNext()}
    title={tip+' · '+keyFor('accept')}>{next ? 'Accept and move to next ››' : 'Accept'}</button>;
}

const when = (half: number, time: string) => (state.currentHalf === 'all' ? 'H'+half+' ' : '')+time;

/* The open row (an event, or a mark the filter shows), and the steps
   either side of it in the tab's one list. */
function Current(){
  const list = reviewItems();
  const e = openEvent();
  const x = e ?? (state.reviewId ? sourceById(state.reviewId) : undefined);
  const at = x ? list.findIndex(y => y.id === x.id) : -1;
  return <ItemBox className={e ? 'tone-'+toneOf(e) : ''} todo={!!e && toDetail(e)} at={at} count={list.length} noun="event" step={reviewStep}
    empty={list.length ? 'Pick an event below, or step through with Next ›.' : state.events.length ? 'Nothing to show with these filters.' : 'Nothing tagged yet.'}>
    {!e && x && <PlainItem x={x} clip={reviewClipOf(x)} play={reviewPlayClip}/>}
    {e && <DetailsItem e={e}/>}
  </ItemBox>;
}

/** Details' open event, in its box (here, and the extension's discrete
    card): what it is, its clip, and everything about it. */
export function DetailsItem({e}: {e: TagEvent}){
  const ctx = eventContext(e);
  const where = ctx?.zone ? zoneName(ctx.zone)+(ctx.poss === 'opp' ? ' · theirs' : ctx.poss === 'us' ? ' · ours' : '') : '';
  return <>
    <div className="rv-line">
      <span className="rv-t">{when(e.half, e.time)}</span>
      <span className="rv-l">{eventLabel(e)}</span>
      {where && <span className="rv-ctx">{where}</span>}
      {toDetail(e) && <span className="rv-badge">{needsInfo(e) ? 'Review' : 'Place'}</span>}
    </div>
    {canSeek() && reviewClipOf(e) && <ClipRow id={e.id} base={reviewClipOf(e)!} play={reviewPlayClip}/>}
    <Editor e={e}/>
  </>;
}

/* Every event in match order, with Trace's changes between them (the
   dead-ball spans with how long they lasted), in the list every discrete
   pass shares (MatchList, with its filter). A tap on an event opens it in
   the card above. */
function ReviewList(){
  return <MatchList list="review" half={state.currentHalf} todo={reviewTodo} openId={state.reviewId} onOpen={x => reviewOpenEvent(x.id)} decorate={detailsDecorate()}
    title="Every event" empty="Nothing tagged yet."/>;
}

/** What Details adds to its list's rows: a dead spell's length, an
    event's tone and what it still wants. */
export function detailsDecorate(){
  const spans = new Map(deadSpans('all').map(d => [d.id, d]));
  return (x: Source): Partial<LogRow> => {
    if('kind' in x){
      const span = spans.get(x.id);
      return {label: markLabel(x)+(span && span.end !== null ? ' · '+fmtClock(span.end - span.start) : ''),
        buttons: !isExternal(x) && <button title="Remove" onClick={() => removeMark(x.id)}>✕</button>};
    }
    const ask = toDetail(x);
    return {cls: 'rv-ev tone-'+toneOf(x)+(x.auto ? ' unconfirmed' : '')+(eventContext(x)?.ball === 'dead' ? ' in-dead' : ''),
      badge: x.auto ? 'suggested' : needsInfo(x) ? 'Review' : ask ? 'Place' : '',
      todo: ask};
  };
}

/** Details' list buttons: work the suggestions out again, take them all. */
export const DetailsActions = () => <div className="rv-suggest rv-follow">
  <button onClick={reviewSuggest} title="Work out lineout, scrum and kick outcomes, penalty options and turnovers from Track's possession">Suggest from Track</button>
  <button onClick={reviewAcceptAll} title="Take every suggestion as it stands">Accept all</button>
  <Msg k="review"/>
</div>;

/** Follows the video while Review is on screen in this window. */
export function useFollow(){
  const v = useVideo();
  useEffect(() => { if(canSeek()) followVideo(videoNow(), videoPlaying()); }, [v]);
}

/* ⇧← ⇧→ or ↑ ↓ to step, 1–9 for the outcome, while Review is on
   screen on the web. (The extension runs them as Details' own keys,
   passes.ts.) */
function useReviewKeys(root: React.RefObject<HTMLElement | null>, on: boolean){
  useEffect(() => {
    const node = root.current?.getRootNode() as Document | ShadowRoot | undefined;
    if(!node || !on) return;
    const onKey = (ev: Event) => {
      const k = ev as KeyboardEvent;
      if(k.metaKey || k.ctrlKey || k.altKey) return;
      if((k.composedPath()[0] as Element)?.closest?.('input, textarea, select')) return;
      if(reviewKey(k.key, k.shiftKey)) k.preventDefault();
    };
    node.addEventListener('keydown', onKey);
    return () => node.removeEventListener('keydown', onKey);
  }, [root, on]);
}

export function ReviewPanel({active}: {active: boolean}){
  useStore();
  const ref = useRef<HTMLDivElement>(null);
  return <div className={'panel'+(active ? ' active' : '')} id="panel-review" ref={ref}>
    {active && <ReviewCard root={ref}/>}
  </div>;
}

function ReviewCard({root}: {root: React.RefObject<HTMLElement | null>}){
  useFollow();
  useReviewKeys(root, !useEnv().veo);
  const todo = ordered().filter(toDetail).length;
  return <PassCard className="review" title={<>Review — <span>{todo ? todo+' to review' : 'all reviewed'}</span></>} tip={REVIEW_TIP}
    head={<FilterBox><ListFilter list="review" half={state.currentHalf}/></FilterBox>} box={<Current/>}
    list={<><DetailsActions/><ReviewList/></>}/>;
}

export const REVIEW_TIP = `One event at a time. The card at the top is the open event, with everything about it; what it still needs is marked, and against a video where it was (a penalty, a kick, a goal kick, a restart, a set piece): click it on the video while it's open, as its Where row says. Answering the last of it saves it and opens the next to review. ‹ Prev and Next › (or ${keyFor('prevItem')} ${keyFor('nextItem')}, ${keyFor('up')} ${keyFor('down')}) step through the list (as the list's filter has them; Only to do, just those), 1–9 pick the outcome. Under it is every event in match order, with Track's changes between them: tap one to open it. Against a video, opening an event plays it from just before, and with Follow video on, the event the video reaches opens as it plays, jumping over the dead-ball spans marked in Track.`;
