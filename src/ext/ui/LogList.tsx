/* The time-ordered list under the video, shared by Track (its changes)
   and Tag (the events tagged). Rows seek on a tap. With Follow video on,
   the latest row at or before the video's time is marked ▶ and kept in
   the middle; scrolling by hand holds off the follow for a moment. */

import { useEffect, useRef, type ReactNode } from 'react';
import { seekVideo } from '../../clock';
import { videoNow } from '../../session/video';
import { useVideo } from '../../ui/hooks';

export interface LogRow {
  id: string;
  t: number;          // video seconds: the order, the seek and the follow
  when: string;       // e.g. 'H1 12:34'
  label: string;
  cls?: string;       // extra classes on the row
  badge?: string;     // a short note after the label
  buttons?: ReactNode; // the row's own buttons
}

export function LogList({rows, empty, following}: {rows: LogRow[]; empty: string; following: boolean}){
  useVideo();
  const list = useRef<HTMLDivElement>(null);
  const holdUntil = useRef(0);
  const t = videoNow();
  let nowId: string | null = null;
  for(const r of rows){ if(r.t <= t + 0.05) nowId = r.id; else break; }
  const lastNow = useRef<string | null>(null);
  useEffect(() => {
    if(nowId === lastNow.current) return;
    lastNow.current = nowId;
    const el = list.current?.querySelector<HTMLElement>('.lt-mark.now');
    if(!el || !list.current || !following || Date.now() < holdUntil.current) return;
    list.current.scrollTop = Math.max(0, el.offsetTop - (list.current.clientHeight - el.offsetHeight) / 2);
  });
  const hold = () => { holdUntil.current = Date.now() + 4000; };
  return <div className="lt-track-log" ref={list} onWheel={hold} onTouchMove={hold}>
    {rows.length ? rows.map(r => <div key={r.id} className={'lt-mark'+(r.cls ? ' '+r.cls : '')+(r.id === nowId ? ' now' : '')}>
      <span className="lt">{r.when}</span>
      <span className="lm" title="Play from here" onClick={() => seekVideo(Math.max(0, r.t - 1))}>{r.label}</span>
      {r.badge && <span className="rv-badge">{r.badge}</span>}
      {r.buttons}
    </div>) : <div className="empty">{empty}</div>}
  </div>;
}
