/* Review (pass 3): every event in match order with Track's changes
   between them; the open one shows everything, the others still wanting
   something show just the buttons that answer them. review.ts does the
   work. */

import { useEffect, useLayoutEffect, useRef } from 'react';
import { state } from '../state';
import type { EventType, TagEvent, TrackMark } from '../types';
import { useStore, useVideo } from './hooks';
import { Info, Msg } from './common';
import { TimeLayoutSelect, useTimeLayout } from './timeLayout';
import { keyFor } from '../keys';
import {
  CATALOGUE, EVENT_TYPES, SECTION_NAMES, def, eventLabel, liveAttrs, needsInfo, openQuestions, toneOf, type Section,
} from '../catalogue';
import { canSeek, fmtClock, seekVideo, videoPlaying } from '../clock';
import { deadSpans, eventContext, eventSeconds, isExternal, markLabel, marksIn, removeMark, zoneName } from '../track';
import {
  changeType, followVideo, holdFollow, listed, openEvent, ordered, reviewAccept, reviewAcceptAll, reviewAttr, reviewDelete,
  reviewKey, reviewNext, reviewOpenEvent, reviewOutcome, reviewReplay, reviewRetime, reviewSuggest, takeScroll, followHeld,
} from '../review';
import { videoNow } from '../session/video';
import { changed } from '../store';
import { suggestionWhy } from '../infer';

/* A suggested answer (worked out from Track) shows dashed until taken. */
function Chip({label, on, tone = '', sug, onClick}: {label: string; on: boolean; tone?: string; sug?: string; onClick: () => void}){
  return <button className={'rv-chip '+tone+(on ? ' active' : '')+(sug && !on ? ' suggested' : '')}
    title={sug && !on ? sug : undefined} onClick={e => { e.stopPropagation(); onClick(); }}>{label}</button>;
}

function OutcomeRow({e, keys, id}: {e: TagEvent; keys: boolean; id?: string}){
  return <div className="rv-row"><div className="gh">Outcome</div><div className="rv-chips">
    {def(e.type).outcomes.map((o, i) => <Chip key={o.key} label={(keys && i < 9 ? (i+1)+' ' : '')+o.name} on={e.outcome === o.key}
      tone={o.tone} sug={e.auto?.outcome === o.key ? suggestionWhy(e) : undefined} onClick={() => reviewOutcome(o.key, id)}/>)}
  </div></div>;
}

function AttrRows({e, attrs, id}: {e: TagEvent; attrs: ReturnType<typeof liveAttrs>; id?: string}){
  return <>{attrs.map(a => <div key={a.key} className="rv-row"><div className="gh">{a.name}</div><div className="rv-chips">
    {a.options.map(([k, name]) => <Chip key={k} label={name} on={e.attrs?.[a.key] === k} sug={e.auto?.attrs?.[a.key] === k ? suggestionWhy(e) : undefined}
      onClick={() => reviewAttr(a.key+'='+k, id)}/>)}
  </div></div>)}</>;
}

const AcceptBtn = ({e, id}: {e: TagEvent; id?: string}) => e.auto
  ? <button className="rv-accept" title={suggestionWhy(e)+'. Take it ('+keyFor('accept')+')'} onClick={ev => { ev.stopPropagation(); reviewAccept(id); }}>✓ Accept</button> : null;

/* An event still wanting something stays open on what it needs (its
   outcome, and the questions that raised) until all of it is answered:
   answered from the list, without opening it. */
function Ask({e}: {e: TagEvent}){
  return <div className="rv-ask">
    {def(e.type).outcomes.length > 0 && <OutcomeRow e={e} keys={false} id={e.id}/>}
    <AttrRows e={e} attrs={openQuestions(e)} id={e.id}/>
    <AcceptBtn e={e} id={e.id}/>
  </div>;
}

function Editor({e}: {e: TagEvent}){
  const d = def(e.type);
  // For a mis-tap: another type from the same tab. A follow-up flag can become anything.
  const same = d.section === 'other' ? EVENT_TYPES : EVENT_TYPES.filter(t => CATALOGUE[t].section === d.section);
  return <div className="rv-edit">
    <AcceptBtn e={e}/>
    {d.outcomes.length > 0 && <OutcomeRow e={e} keys={true}/>}
    <AttrRows e={e} attrs={liveAttrs(e)}/>
    <div className="rv-row rv-tools">
      <select title="Change the type" value={e.type} onChange={ev => changeType(ev.target.value)}>
        {same.map(t => <option key={t} value={t}>{CATALOGUE[t].name}</option>)}
      </select>
      {e.videoTime != null && canSeek() && <>
        <button onClick={reviewReplay}>▶ Replay</button>
        <button onClick={reviewRetime} title="Move this event to where the video is now: the offence itself, when advantage was played and the whistle came later">⟲ To video time</button>
      </>}
      <button onClick={reviewNext}>Next to review ›</button>
      <button className="rv-del" onClick={reviewDelete}>Delete</button>
    </div>
  </div>;
}

function EventRow({r, open}: {r: TagEvent; open: boolean}){
  const ask = needsInfo(r);
  const ctx = eventContext(r);
  const cls = 'rv-item tone-'+toneOf(r)+(ask ? ' todo' : '')+(open ? ' open' : '')+(r.id === state.reviewNowId ? ' now' : '')+(ctx?.ball === 'dead' ? ' in-dead' : '');
  const where = ctx?.zone ? zoneName(ctx.zone)+(ctx.poss === 'opp' ? ' · theirs' : ctx.poss === 'us' ? ' · ours' : '') : '';
  return <div className={cls} data-id={r.id} data-t={eventSeconds(r) ?? undefined}>
    <div className="rv-line" onClick={() => reviewOpenEvent(r.id)}>
      <When half={r.half} time={r.time}/>
      <span className="rv-l">{eventLabel(r)}</span>
      {where && <span className="rv-ctx">{where}</span>}
      {ask && <span className="rv-badge">Review</span>}
    </div>
    {open ? <Editor e={r}/> : ask ? <Ask e={r}/> : null}
  </div>;
}

const When = ({half, time}: {half: number; time: string}) =>
  <span className="rv-t">{(state.currentHalf === 'all' ? 'H'+half+' ' : '')+time}</span>;

/* Pass 1's changes, between the events: where the ball went, and the
   dead-ball spans with how long they lasted. */
function MarkRow({m, span}: {m: TrackMark; span?: {end: number | null; start: number}}){
  const label = markLabel(m)+(span && span.end !== null ? ' · '+fmtClock(span.end - span.start) : '');
  return <div className={'rv-mark k-'+m.kind+(m.kind === 'ball' && m.value === 'dead' ? ' dead' : '')} data-t={m.t}>
    <When half={m.half} time={m.time}/>
    <span className="rv-ml" onClick={canSeek() ? () => seekVideo(m.t - 1) : undefined}>{label}</span>
    {!isExternal(m) && <button title="Remove" onClick={() => removeMark(m.id)}>✕</button>}
  </div>;
}

function ReviewList(){
  const listRef = useRef<HTMLDivElement>(null);
  useTimeLayout(listRef, state.listTime.review, () => state.reviewFollow && !followHeld());
  const all = ordered();
  const rows = all.filter(listed);
  const e = openEvent();

  // Bring the open event (else the one the video has reached) to the
  // middle of the list (not the page: that would also scroll Veo's).
  // Instant: a repaint mid-animation would leave a smooth scroll short.
  useLayoutEffect(() => {
    // Timed against a video and following, the time line is kept in the
    // middle instead (an opened event seeks, which moves the line).
    if(!takeScroll() || followHeld() || (state.listTime.review && state.reviewFollow && canSeek())) return;
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>('.rv-item.open') ?? list?.querySelector<HTMLElement>('.rv-item.now');
    if(list && el) list.scrollTop = Math.max(0, el.offsetTop - (list.clientHeight - el.offsetHeight) / 2);
  });

  if(!rows.length) return <div className="rv-list" ref={listRef}>
    <div className="empty">{state.events.length ? 'Nothing to show with these filters.' : 'Nothing tagged yet.'}</div>
  </div>;
  const spans = new Map(deadSpans('all').map(d => [d.id, d]));
  const marks = state.reviewTodoOnly || state.reviewType ? [] : marksIn(state.currentHalf);
  const out: React.ReactNode[] = [];
  let mi = 0;
  for(const r of rows){
    const k = eventSeconds(r);
    while(mi < marks.length && (marks[mi].half < r.half || (marks[mi].half === r.half && k !== null && marks[mi].t <= k))){
      const m = marks[mi++];
      out.push(<MarkRow key={'m'+m.id} m={m} span={spans.get(m.id)}/>);
    }
    out.push(<EventRow key={r.id} r={r} open={r.id === e?.id}/>);
  }
  while(mi < marks.length){ const m = marks[mi++]; out.push(<MarkRow key={'m'+m.id} m={m} span={spans.get(m.id)}/>); }
  return <div className="rv-list" ref={listRef} onWheel={holdFollow} onTouchMove={holdFollow}>{out}</div>;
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
    <h3>Review — <span>{todo ? todo+' to review' : 'all reviewed'}</span> <Info tip={`Every event in match order. The ones marked Review still need something, and stay open on the buttons they need until it's all answered, so you can answer straight from the list; complete ones close. Tap an event to open it for all its details: answering it there saves it and moves on to the next to review. ${keyFor('prevItem')} ${keyFor('nextItem')} (or ${keyFor('up')} ${keyFor('down')}) step through (with Only to review, just those), 1–9 pick the outcome. Against a video, opening an event plays it from just before, and while the video plays the list keeps pace with it, jumping over the dead-ball spans marked in Track.`}/></h3>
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
    <div className="rv-suggest rv-follow">
      <button onClick={reviewSuggest} title="Work out lineout, scrum and kick outcomes, penalty options and turnovers from Track's possession">Suggest from Track</button>
      <button onClick={reviewAcceptAll} title="Take every suggestion as it stands">Accept all</button>
      <Msg k="review"/>
    </div>
    <ReviewList/>
  </div>;
}
