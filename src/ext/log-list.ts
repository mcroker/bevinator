/* The time-ordered list under the video, shared by Track (its changes)
   and Tag (the events tagged). Rows seek on a tap. With Follow video on,
   the latest row at or before the video's time is marked ▶ and kept in
   the middle. The list is rebuilt only when its rows change, so a row
   isn't swapped out from under a click; scrolling by hand holds off the
   follow for a moment. */
import { escapeXml } from '../maps/tools';

export interface LogRow {
  id: string;
  t: number;          // video seconds: the order, the seek and the follow
  when: string;       // e.g. 'H1 12:34'
  label: string;
  cls?: string;       // extra classes on the row
  badge?: string;     // a short note after the label, plain text
  buttons?: string;   // trusted HTML: the row's own buttons
}

export interface LogList {
  paint(rows: LogRow[]): void;
  follow(t: number): void;
}

export function createLogList(list: HTMLElement, opts: {empty: string; following: () => boolean}): LogList {
  let sig = '', lastNow: HTMLElement | null = null, holdUntil = 0;
  const hold = () => { holdUntil = Date.now() + 4000; };
  list.addEventListener('wheel', hold, {passive: true});
  list.addEventListener('touchmove', hold, {passive: true});
  return {
    paint(rows){
      const next = rows.map(r => r.id+'\u0001'+r.t+'\u0001'+r.when+'\u0001'+r.label+'\u0001'+(r.cls ?? '')+'\u0001'+(r.badge ?? '')+'\u0001'+(r.buttons ?? '')).join('\u0002');
      if(next === sig) return;
      sig = next;
      list.innerHTML = rows.length ? rows.map(r =>
        '<div class="lt-mark'+(r.cls ? ' '+r.cls : '')+'" data-id="'+escapeXml(r.id)+'" data-t="'+r.t+'">'+
          '<span class="lt">'+escapeXml(r.when)+'</span>'+
          '<span class="lm" data-action="seekTo" data-arg="'+r.t+'" title="Play from here">'+escapeXml(r.label)+'</span>'+
          (r.badge ? '<span class="rv-badge">'+escapeXml(r.badge)+'</span>' : '')+
          (r.buttons ?? '')+
        '</div>').join('')
        : '<div class="empty">'+escapeXml(opts.empty)+'</div>';
      lastNow = null;
    },
    follow(t){
      let now: HTMLElement | null = null;
      for(const el of list.querySelectorAll<HTMLElement>('.lt-mark')){
        if(Number(el.dataset.t) <= t + 0.05) now = el; else break;
      }
      if(now === lastNow) return;
      lastNow?.classList.remove('now');
      lastNow = now;
      if(!now) return;
      now.classList.add('now');
      if(opts.following() && Date.now() >= holdUntil) list.scrollTop = Math.max(0, now.offsetTop - (list.clientHeight - now.offsetHeight) / 2);
    },
  };
}
