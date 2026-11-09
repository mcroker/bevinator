/* Every tab's event list, the one component (Confirm, Trace, Check, Tag,
   Details, Timing, Players, and the web's Review): every event and Trace /
   Veo mark in match order, through the tab's filter (ListFilter,
   listFilter.ts), which is also what ‹ › step through. Each pass adds its
   own to the rows it works on (`decorate`: a badge, buttons, its label).
   A discrete pass opens a tapped row in its box (`onOpen`); without one,
   a tap seeks. Every list has its time layout (Stacked / Time, in its head),
   one per list (`state.listTime`). */

import { periodWords } from '../periods';
import { createContext, useContext, type ReactNode } from 'react';
import { state } from '../state';
import { changed } from '../store';
import type { Half, TrackMark } from '../types';
import { TimeLayoutSelect } from './timeLayout';
import { isRejected, suggestedLabel, toneOf } from '../catalogue';
import { restoreSuggestion } from '../engines';
import { eventSeconds, markLabel, withTrackCache } from '../track';
import { canSeek } from '../clock';
import { Info } from './common';
import { LogList, type LogRow } from './LogList';
import { ClipRow } from './PassCard';
import type { Span } from '../clip';
import {
  faintCls, keyName, keyOrder, listItems, rowKey, setTodoOnly, showAll, showDefaults, shown, sources, suggestionKeys, todoOnly, toggleShown, type Item, type ListId,
} from '../listFilter';

export type Source = Item;

/* The buttons that move the list (the extension's ListPane: beside /
   below the panel, close, back from its window), in its head after the
   pass's own. None on the web. */
const ListToolsContext = createContext<ReactNode>(null);
export const ListTools = ListToolsContext.Provider;
const isMark = (x: Source): x is TrackMark => 'kind' in x;

/** A rejected suggestion's row, in any list (shown only with the filter's
    Rejected chip): struck through, with Restore in place of the pass's buttons. */
export const rejectedRow = (x: Source): Partial<LogRow> => isMark(x) || !isRejected(x) ? {} : {
  cls: 'rv-ev rejected', badge: 'rejected',
  buttons: <button onClick={() => { restoreSuggestion(x); changed(); }} title="Not rejected after all: a suggestion again, to take or reject">Restore</button>,
};

/** A row as every list shows it, before the pass adds its own. */
function baseRow(x: Source): LogRow {
  if(isMark(x)) return {id: 'm'+x.id, t: x.t, when: periodWords(x.half).short+' '+x.time, label: markLabel(x),
    cls: x.kind === 'ball' && x.value === 'dead' ? 'k-dead' : 'k-'+x.kind};
  return {id: x.id, t: eventSeconds(x) ?? NaN, when: periodWords(x.half).short+' '+x.time,
    label: suggestedLabel(x), cls: 'rv-ev tone-'+toneOf(x)+(x.auto ? ' unconfirmed' : '')};
}

/** An open row that isn't the pass's own kind: what it is and its clip. */
export function PlainItem({x, clip, play}: {x: Source; clip: Span | null; play: () => void}){
  const r = baseRow(x);
  return <>
    <div className="rv-line"><span className="rv-t">{r.when}</span><span className="rv-l">{r.label}</span></div>
    {canSeek() && clip && <ClipRow id={x.id} base={clip} play={play}/>}
  </>;
}

/** The tab's one filter, at its top: a chip per key in the match (shown
    lit, hidden greyed out), All / None / Default, and Only to do. It
    picks the list under the box and what ‹ › step through. */
export function ListFilter({list, half = 'all'}: {list: ListId; half?: Half}){
  const ordered = [...new Set(sources(half).map(rowKey))].sort((a, b) => keyOrder(a) - keyOrder(b));
  const sug = suggestionKeys(half);
  const chip = (k: string) => <button key={k} className={'lt-ltype'+(shown(list, k) ? '' : ' off')} onClick={() => toggleShown(list, k)}
    title={(shown(list, k) ? 'Hide ' : 'Show ')+keyName(k).toLowerCase()+' on this tab'}>{keyName(k)}</button>;
  return <div className="lt-listfilter">
    <div className="lt-filters-gh">List <Info tip="What the list shows, and what ‹ Prev / Next ›, Next to do and the Queue go through. A type you tag on this tab is shown whatever this says."/></div>
    <div className="lt-layers-types">{ordered.map(chip)}</div>
    {sug.length > 0 && <>
      <div className="lt-filters-gh">Suggestions <Info tip="Whose suggestions this tab shows, by what made them (an event taken, or tagged, shows by its type above). Rejected ones are kept so they aren't suggested again: show them to Restore one."/></div>
      <div className="lt-layers-types">{sug.map(chip)}</div>
    </>}
    <div className="lt-listfilter-row">
      <button className="lt-lf-btn" onClick={() => showAll(list, ordered, true)}>All</button>
      <button className="lt-lf-btn" onClick={() => showAll(list, ordered, false)}>None</button>
      <button className="lt-lf-btn" onClick={() => showDefaults(list)} title="This tab's own selection">Default</button>
      <label><input type="checkbox" checked={todoOnly(list)} onChange={e => setTodoOnly(list, e.target.checked)}/> Only to do</label>
    </div>
  </div>;
}

/** Every filter on a tab (what plays, what's listed, …), behind one
    button: open, they show under it; shut, the button says what's on. Per
    window. */
export function FilterBox({summary, children}: {summary?: string; children: ReactNode}){
  const open = state.filtersOpen;
  return <div className={'lt-filters'+(open ? ' open' : '')}>
    <button className="lt-filters-btn" onClick={() => { state.filtersOpen = !open; changed(); }} aria-expanded={open}
      title="What this tab plays and lists">Filters {open ? '▴' : '▾'}{summary && <small>{summary}</small>}</button>
    {open && <div className="lt-filters-body">{children}</div>}
  </div>;
}

/** What a tab's list filter hides, for the Filters button: "3 hidden", "to do only". */
export function listSummary(list: ListId, half: Half = 'all'): string {
  const keys = [...new Set(sources(half).map(rowKey))];
  const hidden = keys.filter(k => !shown(list, k)).length;
  return [hidden ? hidden+' of '+keys.length+' kinds hidden' : '', todoOnly(list) ? 'to do only' : ''].filter(Boolean).join(' · ');
}

export function MatchList({list, half = 'all', todo, openId = null, onOpen, decorate, follow = canSeek() && state.listFollow, setFollow = on => { state.listFollow = on; changed(); }, actions, above, className = 'lt-track-log rv-log', title, empty}: {
  list: ListId; half?: Half;
  /** Still wanting something on this pass (Only to do, and the row's mark). */
  todo: (x: Source) => boolean;
  /** The row open in the box, and opening one (a tap). Without, a tap seeks. */
  openId?: string | null; onOpen?: (x: Source) => void;
  /** What this pass adds to a row (for the rows it works on). */
  decorate: (x: Source) => Partial<LogRow>;
  /** The list keeps pace with the video (every list's own Follow video, by default). */
  follow?: boolean; setFollow?: (on: boolean) => void;
  /** Buttons in the list's head (Accept all, Delete all…). */
  actions?: ReactNode;
  /** Between the head and the rows (Trace's and Tag's ⇆ slider). */
  above?: ReactNode;
  /** Details' look (`rv-log`: events stand out, Trace's frame muted) by default. */
  className?: string;
  title: ReactNode; empty: string;
}){
  const tools = useContext(ListToolsContext);
  const any = sources(half).length > 0;
  // Rendering only reads: Trace's play worked out once for every row.
  const rows = withTrackCache(() => listItems(list, half, todo).map(x => {
    const r: LogRow = {...baseRow(x), open: openId != null && x.id === openId, todo: todo(x), onPick: onOpen && (() => onOpen(x)), ...decorate(x), ...rejectedRow(x)};
    return {...r, cls: (r.cls ?? '')+faintCls(list, x)};
  }));
  return <>
    <div className="lt-track-head">
      <span>{title}</span>
      {canSeek() && <label><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)}/> Follow video</label>}
      <TimeLayoutSelect list={list}/>
      {actions}
      {tools}
    </div>
    {above}
    <LogList className={className} rows={rows} following={follow} timed={list} empty={any ? 'Nothing to show with this filter.' : empty}/>
  </>;
}
