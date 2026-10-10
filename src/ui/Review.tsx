/* Review (pass 3): one event at a time. The open event is a card at the
   top with everything about it, what it still needs marked, and ‹ Prev /
   Next › to step through; under it, every event in match order with
   Track's changes between them, in Track's list (LogList), to pick one
   from. review.ts does the work. */

import { useEffect, useRef } from 'react';
import { state } from '../state';
import type { EventType, TagEvent } from '../types';
import { useStore, useVideo } from './hooks';
import { Info, Msg } from './common';
import { TimeLayoutSelect } from './timeLayout';
import { LogList, type LogRow, type RowKind } from './LogList';
import { keyFor } from '../keys';
import {
  CATALOGUE, EVENT_TYPES, SECTION_NAMES, def, eventLabel, liveAttrs, needsInfo, needsReview, openQuestions, toneOf, type Section,
} from '../catalogue';
import { canSeek, fmtClock, videoPlaying } from '../clock';
import { deadSpans, eventContext, eventSeconds, isExternal, markLabel, marksIn, removeMark, zoneName } from '../track';
import {
  changeType, followVideo, listed, openEvent, ordered, reviewAcceptAll, reviewAttr, reviewDelete,
  reviewKey, reviewAcceptNext, canAcceptNext, reviewOpenEvent, reviewOutcome, reviewPlayClip, reviewRetime, reviewStep, reviewSuggest,
} from '../review';
import { videoNow } from '../session/video';
import { changed } from '../store';
import { suggestionWhy } from '../infer';

/* Rows Review's list leaves out: where the ball is and whose it is
   (Track's position marks), which Review needn't step through. */
const REVIEW_HIDE: readonly RowKind[] = ['zone'];

/* A suggested answer (worked out from Track) shows dashed until taken. */
function Chip({label, on, tone = '', sug, onClick}: {label: string; on: boolean; tone?: string; sug?: string; onClick: () => void}){
  return <button className={'rv-chip '+tone+(on ? ' active' : '')+(sug && !on ? ' suggested' : '')}
    title={sug && !on ? sug : undefined} onClick={onClick}>{label}</button>;
}

/* A row still to be answered is marked, so it's clear what the event wants. */
const rowCls = (need: boolean) => 'rv-row'+(need ? ' need' : '');

function OutcomeRow({e}: {e: TagEvent}){
  return <div className={rowCls(needsReview(e))}><div className="gh">Outcome</div><div className="rv-chips">
    {def(e.type).outcomes.map((o, i) => <Chip key={o.key} label={(i < 9 ? (i+1)+' ' : '')+o.name} on={e.outcome === o.key}
      tone={o.tone} sug={e.auto?.outcome === o.key ? suggestionWhy(e) : undefined} onClick={() => reviewOutcome(o.key)}/>)}
  </div></div>;
}

function AttrRows({e, only}: {e: TagEvent; only: (key: string) => boolean}){
  const open = new Set(openQuestions(e).map(a => a.key));
  return <>{liveAttrs(e).filter(a => only(a.key)).map(a => <div key={a.key} className={rowCls(open.has(a.key))}><div className="gh">{a.name}</div><div className="rv-chips">
    {a.options.map(([k, name]) => <Chip key={k} label={name} on={e.attrs?.[a.key] === k} sug={e.auto?.attrs?.[a.key] === k ? suggestionWhy(e) : undefined}
      onClick={() => reviewAttr(a.key+'='+k)}/>)}
  </div></div>)}</>;
}

function Editor({e}: {e: TagEvent}){
  const d = def(e.type);
  // For a mis-tap: another type from the same tab. A follow-up flag can become anything.
  const same = d.section === 'other' ? EVENT_TYPES : EVENT_TYPES.filter(t => CATALOGUE[t].section === d.section);
  return <div className="rv-edit">
    {/* A set piece's throw or feed first: who came away with it reads against it. */}
    <AttrRows e={e} only={k => k === d.putIn}/>
    {d.outcomes.length > 0 && <OutcomeRow e={e}/>}
    <AttrRows e={e} only={k => k !== d.putIn}/>
    <div className="rv-row rv-tools">
      <select title="Change the type" value={e.type} onChange={ev => changeType(ev.target.value)}>
        {same.map(t => <option key={t} value={t}>{CATALOGUE[t].name}</option>)}
      </select>
      {e.videoTime != null && canSeek() && <>
        <button onClick={reviewRetime} title="Move this event to where the video is now: the offence itself, when advantage was played and the whistle came later">⟲ To video time</button>
      </>}
      <button className="rv-del" onClick={reviewDelete}>Delete</button>
    </div>
  </div>;
}

const when = (half: number, time: string) => (state.currentHalf === 'all' ? 'H'+half+' ' : '')+time;

/* The open event, and the steps either side of it. */
function Current(){
  const list = ordered().filter(listed);
  const e = openEvent();
  const at = e ? list.findIndex(x => x.id === e.id) : -1;
  const ctx = e && eventContext(e);
  const where = ctx?.zone ? zoneName(ctx.zone)+(ctx.poss === 'opp' ? ' · theirs' : ctx.poss === 'us' ? ' · ours' : '') : '';
  return <div className={'rv-current'+(e ? ' tone-'+toneOf(e)+(needsInfo(e) ? ' todo' : '') : '')}>
    <div className="rv-nav">
      <button onClick={() => reviewStep(-1)} disabled={!list.length || at === 0} title={keyFor('prevItem')+' · the event before'}>‹ Prev</button>
      <span className="rv-pos">{at >= 0 ? (at + 1)+' of '+list.length : list.length+' event'+(list.length === 1 ? '' : 's')}</span>
      <button onClick={() => reviewStep(1)} disabled={!list.length || at === list.length - 1} title={keyFor('nextItem')+' · the event after'}>Next ›</button>
      <button className={'rv-next-todo'+(e?.auto ? ' sug' : '')} onClick={reviewAcceptNext} disabled={!canAcceptNext()}
        title={(e?.auto ? 'Take the suggestion ('+suggestionWhy(e)+'), then go' : 'Go')+' on to the next event still to review · '+keyFor('accept')}>Accept and move to next ››</button>
    </div>
    {e ? <>
      <div className="rv-line">
        <span className="rv-t">{when(e.half, e.time)}</span>
        <span className="rv-l">{eventLabel(e)}</span>
        {where && <span className="rv-ctx">{where}</span>}
        {needsInfo(e) && <span className="rv-badge">Review</span>}
        {e.videoTime != null && canSeek() && <button className={'rv-clip'+(state.reviewClip === e.id ? ' on' : '')} onClick={reviewPlayClip}
          title="Play this event from just before it to just after, then pause">▶ Play clip</button>}
      </div>
      <Editor e={e}/>
    </> : <div className="empty">{list.length ? 'Pick an event below, or step through with Next ›.' : state.events.length ? 'Nothing to show with these filters.' : 'Nothing tagged yet.'}</div>}
  </div>;
}

/* Every event in match order, with Pass 1's changes between them: where
   the ball went, and the dead-ball spans with how long they lasted. A tap
   on an event opens it in the card above. */
function ReviewList(){
  const all = ordered();
  const rows = all.filter(listed);
  const openId = state.reviewId;
  const spans = new Map(deadSpans('all').map(d => [d.id, d]));
  const marks = state.reviewTodoOnly || state.reviewType ? [] : marksIn(state.currentHalf);
  const markRow = (m: (typeof marks)[number]): LogRow => {
    const span = spans.get(m.id);
    return {
      id: 'm'+m.id, kind: m.kind, t: m.t, when: when(m.half, m.time),
      label: markLabel(m)+(span && span.end !== null ? ' · '+fmtClock(span.end - span.start) : ''),
      cls: m.kind === 'ball' && m.value === 'dead' ? 'k-dead' : 'k-'+m.kind,
      buttons: !isExternal(m) && <button title="Remove" onClick={() => removeMark(m.id)}>✕</button>,
    };
  };
  const out: LogRow[] = [];
  let mi = 0;
  for(const r of rows){
    const k = eventSeconds(r);
    while(mi < marks.length && (marks[mi].half < r.half || (marks[mi].half === r.half && k !== null && marks[mi].t <= k))) out.push(markRow(marks[mi++]));
    const ask = needsInfo(r);
    out.push({
      id: r.id, kind: 'event', t: k ?? NaN, when: when(r.half, r.time), label: eventLabel(r),
      cls: 'rv-ev tone-'+toneOf(r)+(r.auto ? ' unconfirmed' : '')+(eventContext(r)?.ball === 'dead' ? ' in-dead' : ''),
      badge: r.auto ? 'suggested' : ask ? 'Review' : '',
      open: r.id === openId, todo: ask, onPick: () => reviewOpenEvent(r.id),
    });
  }
  while(mi < marks.length) out.push(markRow(marks[mi++]));
  return <LogList className="lt-track-log rv-log" rows={out} timed="review" hide={REVIEW_HIDE} following={canSeek() ? state.reviewFollow : undefined}
    empty={state.events.length ? 'Nothing to show with these filters.' : 'Nothing tagged yet.'}/>;
}

/** Follows the video while Review is on screen in this window. */
function useFollow(){
  const v = useVideo();
  useEffect(() => { if(canSeek()) followVideo(videoNow(), videoPlaying()); }, [v]);
}

/* ⇧← ⇧→ or ↑ ↓ to step, 1–9 for the outcome, while
   Review is on screen. */
function useReviewKeys(root: React.RefObject<HTMLElement | null>){
  useEffect(() => {
    const node = root.current?.getRootNode() as Document | ShadowRoot | undefined;
    if(!node) return;
    const onKey = (ev: Event) => {
      const k = ev as KeyboardEvent;
      if(k.metaKey || k.ctrlKey || k.altKey) return;
      if((k.composedPath()[0] as Element)?.closest?.('input, textarea, select')) return;
      if(reviewKey(k.key, k.shiftKey)) k.preventDefault();
    };
    node.addEventListener('keydown', onKey);
    return () => node.removeEventListener('keydown', onKey);
  }, [root]);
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
  useReviewKeys(root);
  const todo = ordered().filter(needsInfo).length;
  const sections = Object.keys(SECTION_NAMES) as Section[];
  const set = (f: () => void) => () => { f(); changed(); };
  return <div className="card review">
    <h3>Review — <span>{todo ? todo+' to review' : 'all reviewed'}</span> <Info tip={`One event at a time. The card at the top is the open event, with everything about it; what it still needs is marked. Answering the last of it saves it and opens the next to review. ‹ Prev and Next › (or ${keyFor('prevItem')} ${keyFor('nextItem')}, ${keyFor('up')} ${keyFor('down')}) step through the list (with Only to review, just those), 1–9 pick the outcome. Under it is every event in match order, with Track's changes between them: tap one to open it. Against a video, opening an event plays it from just before, and with Follow video on, the event the video reaches opens as it plays, jumping over the dead-ball spans marked in Track.`}/></h3>
    <div className="rv-filters">
      <select value={state.reviewType} onChange={ev => { const v = ev.target.value; state.reviewType = Object.hasOwn(CATALOGUE, v) ? v as EventType : ''; changed(); }}>
        <option value="">All types</option>
        {sections.map(s => <optgroup key={s} label={SECTION_NAMES[s]}>
          {EVENT_TYPES.filter(t => CATALOGUE[t].section === s).map(t => <option key={t} value={t}>{CATALOGUE[t].name}</option>)}
        </optgroup>)}
      </select>
      <label><input type="checkbox" checked={state.reviewTodoOnly} onChange={set(() => { state.reviewTodoOnly = !state.reviewTodoOnly; })}/> Only to review</label>
      <label className="rv-follow"><input type="checkbox" checked={state.reviewFollow} onChange={set(() => { state.reviewFollow = !state.reviewFollow; })}/> Follow video</label>
      <TimeLayoutSelect list="review"/>
    </div>
    <Current/>
    <div className="rv-suggest rv-follow">
      <button onClick={reviewSuggest} title="Work out lineout, scrum and kick outcomes, penalty options and turnovers from Track's possession">Suggest from Track</button>
      <button onClick={reviewAcceptAll} title="Take every suggestion as it stands">Accept all</button>
      <Msg k="review"/>
    </div>
    <ReviewList/>
  </div>;
}
