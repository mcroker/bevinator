/* A pass worked one item at a time: a card with the open item in a box
   (‹ Prev / Next ›, its position, what it needs) above the list of them
   all. Details (ui/Review.tsx) and Confirm (ext/ui/Cards.tsx) are built
   from it; what goes in the box and the list is theirs. */

import type { ReactNode } from 'react';
import { Info } from './common';
import { keyFor } from '../keys';
import { state } from '../state';
import { CLIP_STEP, clipShift, moveClip, shifted, type Span } from '../clip';
import { fmtClock } from '../clock';
import { canMoveToVideo, moveToVideo } from '../track';

/** The card: its heading (with the ⓘ), anything under it (filters, the
    video control), the box, then the list. */
export function PassCard({className, title, tip, head, box, list}: {
  className: string; title: ReactNode; tip: string; head?: ReactNode; box: ReactNode; list: ReactNode;
}){
  return <div className={'card '+className}>
    <h3>{title} <Info tip={tip}/></h3>
    {head}
    {box}
    {list}
  </div>;
}

/** The box with the open item. `at` is its place in the list (-1: none
    open), `step` goes to the one before or after; with nothing open,
    `empty` says what to do. `todo` marks it as still wanting something.
    `toDo`, if given, is Next to do ››: on to the next still wanting
    something (`left` of them, the open one aside). */
export function ItemBox({className = '', todo, at, count, noun, step, toDo, left = 0, empty, children}: {
  className?: string; todo?: boolean; at: number; count: number; noun: string;
  step: (dir: 1 | -1) => void; toDo?: () => void; left?: number; empty: string; children?: ReactNode;
}){
  return <div className={'rv-current'+(className ? ' '+className : '')+(todo ? ' todo' : '')}>
    <div className="rv-nav">
      <button data-usage="prevItem" onClick={() => step(-1)} disabled={!count || at === 0} title={keyFor('prevItem')+' · the '+noun+' before'}>‹ Prev</button>
      <span className="rv-pos">{at >= 0 ? (at + 1)+' of '+count : count+' '+noun+(count === 1 ? '' : 's')}</span>
      <button data-usage="nextItem" onClick={() => step(1)} disabled={!count || at === count - 1} title={keyFor('nextItem')+' · the '+noun+' after'}>Next ›</button>
      {toDo && <button data-usage="nextTodo" className="rv-nav-todo" onClick={toDo} disabled={!left}
        title={left ? 'The next '+noun+' still to do ('+left+' left), round from the start if need be' : 'Nothing else to do'}>Next to do ››</button>}
    </div>
    {children ?? <div className="empty">{empty}</div>}
  </div>;
}

/** The open item's clip, on its own row: ▶ plays it again, and its start
    and end each move 3 s earlier or later (clip.ts). Shows where it runs;
    `also`: another way to play it, beside ▶ (Check's ▶ Advantage). */
export function ClipRow({id, base, play, also}: {id: string; base: Span; play: () => void; also?: ReactNode}){
  const c = shifted(id, base);
  const end = (which: 'start' | 'end', name: string) => {
    const by = clipShift(id, which);
    return <span className="rv-clip-end">{name}{by ? <i> {by > 0 ? '+' : '−'}{Math.abs(by)} s</i> : null}
      <button className="rv-more" onClick={() => moveClip(id, base, which, -CLIP_STEP)}
        title={(which === 'start' ? 'Start' : 'End')+' the clip '+CLIP_STEP+' s earlier'+(which === 'start' ? ', and play it again' : '')}>−{CLIP_STEP}</button>
      <button className="rv-more" onClick={() => moveClip(id, base, which, CLIP_STEP)}
        title={(which === 'start' ? 'Start' : 'End')+' the clip '+CLIP_STEP+' s later'+(which === 'start' ? ', and play it again' : ', and play on to it')}>+{CLIP_STEP}</button></span>;
  };
  return <div className="rv-cliprow">
    {end('start', 'Start')}
    <span className="rv-clip-plays"><button data-usage="playClip" className={'rv-clip'+(state.clip === id ? ' on' : '')} onClick={play}
      title={'Play its clip, '+fmtClock(c.start)+' to '+fmtClock(c.end)+', then pause'}>▶ Play clip</button>{also}
      {canMoveToVideo(id) && <button data-usage="setVideoTime" className="rv-clip" onClick={() => moveToVideo(id)}
        title="Move it to where the video is now: the offence itself, when advantage was played and the whistle came later">⟲ Set to video time</button>}</span>
    {end('end', 'End')}
  </div>;
}
