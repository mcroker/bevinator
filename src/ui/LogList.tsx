/* The time-ordered list under the video, shared by Track (its changes),
   Tag (the events tagged), Review (every event, with Track's changes
   between) and Timing and Players (their queues).
   A tap on a row seeks to it, or picks it where the pass has its own
   pick. In a list that follows the video, the latest row at or before
   the video's time is marked ▶, and with Follow video on kept in the
   middle; the open row is kept in the middle as it moves. Scrolling by
   hand holds off both for a moment.
   Each list can leave out kinds of row (`hide`, against each row's
   `kind`), set in code where the list is used: Review's leaves out
   Track's position / possession marks. */

import { useEffect, useRef, type ReactNode } from 'react';
import { seekVideo } from '../clock';
import { videoNow } from '../session/video';
import { useVideo } from './hooks';
import { useTimeLayout } from './timeLayout';
import { state, type ListId } from '../state';
import type { TrackMark } from '../types';

export interface LogRow {
  id: string;
  kind?: RowKind;     // what the row is, for the list's `hide`
  t: number;          // video seconds: the order, the seek and the follow (NaN: not known)
  when: string;       // e.g. 'H1 12:34'
  label: string;
  cls?: string;       // extra classes on the row
  badge?: string;     // a short note after the label
  badgeTip?: string;  // and its tip
  buttons?: ReactNode; // the row's own buttons
  open?: boolean;     // the one being worked on
  todo?: boolean;     // still wants something
  onPick?: () => void; // a tap on the label, in place of the seek
}

/** An event, or a Track mark of that kind. */
export type RowKind = 'event' | TrackMark['kind'];

/** `following` left out: the list doesn't follow the video (no ▶).
    `timed`: which list's time layout it takes (`state.listTime`).
    `hide`: kinds of row left out. */
export function LogList({rows: all, empty, following, timed, hide, className = 'lt-track-log'}: {rows: LogRow[]; empty: string; following?: boolean; timed?: ListId; hide?: readonly RowKind[]; className?: string}){
  const rows = hide?.length ? all.filter(r => !r.kind || !hide.includes(r.kind)) : all;
  useVideo();
  const list = useRef<HTMLDivElement>(null);
  const holdUntil = useRef(0);
  const scale = timed ? state.listTime[timed] ?? 0 : 0;
  useTimeLayout(list, scale, () => !!following && Date.now() >= holdUntil.current);
  let nowId: string | null = null;
  if(following !== undefined){
    const t = videoNow();
    for(const r of rows){ if(isNaN(r.t)) continue; if(r.t <= t + 0.05) nowId = r.id; else break; }
  }
  const openId = rows.find(r => r.open)?.id ?? null;
  const last = useRef<{now: string | null; open: string | null}>({now: null, open: null});
  useEffect(() => {
    const was = last.current;
    last.current = {now: nowId, open: openId};
    const sel = openId !== was.open && openId ? '.lt-mark.open' : nowId !== was.now && following && !scale ? '.lt-mark.now' : null; // timed, the line is followed instead
    const el = sel && list.current?.querySelector<HTMLElement>(sel);
    if(!el || !list.current || Date.now() < holdUntil.current) return;
    list.current.scrollTop = Math.max(0, el.offsetTop - (list.current.clientHeight - el.offsetHeight) / 2);
  });
  const hold = () => { holdUntil.current = Date.now() + 4000; };
  return <div className={className} ref={list} onWheel={hold} onTouchMove={hold}>
    {rows.length ? rows.map(r => <div key={r.id} data-t={isNaN(r.t) ? undefined : r.t} className={'lt-mark'+(r.cls ? ' '+r.cls : '')+(r.id === nowId ? ' now' : '')+(r.open ? ' open' : '')+(r.todo ? ' todo' : '')}>
      <span className="lt">{r.when}</span>
      {r.onPick
        ? <span className="lm" data-action="pick" onClick={r.onPick}>{r.label}</span>
        : <span className="lm" title="Play from here" onClick={() => { if(!isNaN(r.t)) seekVideo(Math.max(0, r.t - 1)); }}>{r.label}</span>}
      {r.badge && <span className="rv-badge" title={r.badgeTip}>{r.badge}</span>}
      {r.buttons}
    </div>) : <div className="empty">{empty}</div>}
  </div>;
}
