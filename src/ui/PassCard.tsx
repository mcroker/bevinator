/* A pass worked one item at a time: a card with the open item in a box
   (‹ Prev / Next ›, its position, what it needs) above the list of them
   all. Details (ui/Review.tsx) and Confirm (ext/ui/Cards.tsx) are built
   from it; what goes in the box and the list is theirs. */

import { Fragment, type ReactNode } from 'react';
import { Info } from './common';
import { keyFor } from '../keys';
import { state } from '../state';
import { CLIP_STEP, clipShift, moveClip, playKick, shifted, type Span } from '../clip';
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
    No Next to do here: Accept already moves on to the next still to do,
    so the box has one way to settle and move (Accept / Reject) and one to
    browse (‹ Prev / Next ›). ›› stays on the video control. */
export function ItemBox({className = '', todo, at, count, noun, step, empty, children}: {
  className?: string; todo?: boolean; at: number; count: number; noun: string;
  step: (dir: 1 | -1) => void; empty: string; children?: ReactNode;
}){
  return <div className={'rv-current'+(className ? ' '+className : '')+(todo ? ' todo' : '')}>
    <div className="rv-nav">
      <button data-usage="prevItem" onClick={() => step(-1)} disabled={!count || at === 0} title={keyFor('prevItem')+' · the '+noun+' before'}>‹ Prev</button>
      <span className="rv-pos">{at >= 0 ? (at + 1)+' of '+count : count+' '+noun+(count === 1 ? '' : 's')}</span>
      <button data-usage="nextItem" onClick={() => step(1)} disabled={!count || at === count - 1} title={keyFor('nextItem')+' · the '+noun+' after'}>Next ›</button>
    </div>
    {children ?? <div className="empty">{empty}</div>}
  </div>;
}

/** The head line of every box: when, what, where / whose, and its status
    (`todo`: still wanting something, marked). */
export const ItemLine = ({t, label, ctx, badge, todo}: {t: string; label: ReactNode; ctx?: string; badge?: string; todo?: boolean}) =>
  <div className="rv-line">
    <span className="rv-t">{t}</span>
    <span className="rv-l">{label}</span>
    {ctx && <span className="rv-ctx">{ctx}</span>}
    {badge && <span className={todo ? 'rv-badge' : 'rv-ctx'}>{badge}</span>}
  </div>;

export type BoxBtn = {
  label: string; run?: () => void; title?: string; hint?: string; disabled?: boolean; usage?: string;
  /** Lit (chosen), suggested (dashed), unlikely (dimmed, a gap before it). */
  on?: boolean; sug?: boolean; dim?: boolean; gap?: boolean;
};

/** A pass's own row of choices in its box (a dead ball's why, a tackle's
    ruck, a half marker's time), as EventFields draws an event's: chosen
    solid, suggested dashed; `note` what it holds now; marked "needed". */
export function ChoiceRow({label, note, choices, need}: {label: string; note?: string; choices: BoxBtn[]; need?: boolean}){
  return <div className={'rv-row'+(need ? ' need' : '')}><div className="gh">{label}{note ? <i className="rv-why"> · {note}</i> : null}</div><div className="rv-chips">
    {choices.map(c => <Fragment key={c.label}>{c.gap && <span className="rv-chip-gap"/>}
      <button data-usage={c.usage} className={'rv-chip'+(c.on ? ' active' : c.sug ? ' suggested' : '')+(c.dim ? ' unlikely' : '')}
        disabled={c.disabled} title={[c.title, c.hint].filter(Boolean).join(' · ')} onClick={c.run}>{c.label}</button></Fragment>)}
  </div></div>;
}

/** The foot of every box: Delete / Reject / Later, then Accept, which
    settles the open item and moves on to the next still to do. One row for
    every pass, so no box goes without it. `del` buttons are drawn as
    Delete; `sug` dashed (Accept takes a suggestion). `left`: anything
    before them (the type select). */
export function DecideRow({buttons, left}: {buttons: (BoxBtn & {del?: boolean} | null | undefined | false)[]; left?: ReactNode}){
  const bs = buttons.filter(Boolean) as (BoxBtn & {del?: boolean})[];
  if(!bs.length && !left) return null;
  return <div className="rv-row rv-tools">
    {left}
    <span className="rv-end">
      {bs.map(b => <button key={b.label} data-usage={b.usage} className={b.del ? 'rv-del' : 'rv-next-todo'+(b.sug ? ' sug' : '')}
        onClick={b.run} disabled={b.disabled} title={[b.title, b.hint].filter(Boolean).join(' · ')}>{b.label}</button>)}
    </span>
  </div>;
}

/** The open item's clip, on its own row: ▶ plays it again, and its start
    and end each move 3 s earlier or later (clip.ts). Shows where it runs;
    `also`: another way to play it, beside ▶ (Check's ▶ Advantage);
    `kick`: a dead-ball kick after it (track.ts kickAfter: a penalty to
    touch or at goal), offered as ▶ Kick. */
export function ClipRow({id, base, play, also, kick}: {id: string; base: Span; play: () => void; also?: ReactNode; kick?: number}){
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
      {kick != null && <button data-usage="playKick" className="rv-clip" onClick={() => playKick(id, base, kick)}
        title={'A kick followed while the ball was dead (to touch, at goal): play from 3 s before it ('+fmtClock(kick)+') to 6 s after'}>▶ Kick</button>}
      {canMoveToVideo(id) && <button data-usage="setVideoTime" className="rv-clip" onClick={() => moveToVideo(id)}
        title="Move it to where the video is now: the offence itself, when advantage was played and the whistle came later">⟲ Set to video time</button>}</span>
    {end('end', 'End')}
  </div>;
}
