/* Small pieces used across the views. */

import { useState, type ReactNode } from 'react';
import { state, type MsgKey } from '../state';
import { setEditing } from '../flash';

/** Help text in an ⓘ: shown on hover, or on a tap through focus. */
export function Info({tip, left, className}: {tip: string; left?: boolean; className?: string}){
  return <span className={'info'+(className ? ' '+className : '')+(left ? ' tip-left' : '')} tabIndex={0} data-tip={tip} aria-label={tip}/>;
}

/** A card's one-line message (state.msg). */
export function Msg({k, className, style}: {k: MsgKey; className?: string; style?: React.CSSProperties}){
  const m = state.msg[k];
  const colour = m?.error ? 'var(--negative)' : (k === 'file' || k === 'share') && m?.text ? 'var(--positive)' : undefined;
  return <span className={className} style={{...style, ...(colour ? {color: colour} : {})}}>{m?.text ?? ''}</span>;
}

/** A row of buttons, one lit. */
export function Toggle<T extends string>({value, options, onPick, className, title}: {
  value: T; options: [T, string][]; onPick: (v: T) => void; className?: string; title?: string;
}){
  return <span className={'mode-toggle'+(className ? ' '+className : '')} title={title}>
    {options.map(([v, label]) => <button key={v} data-arg={v} className={v === value ? 'active' : ''} onClick={() => onPick(v)}>{label}</button>)}
  </span>;
}

/** A pop-up over the panel (or the page, on the web): a shade that closes
    it on a tap, and a head with its title and one button. */
export function Popup({head, close, closeLabel = 'Close', closeTitle, className, children}: {
  head: ReactNode; close: () => void; closeLabel?: string; closeTitle?: string; className?: string; children: ReactNode;
}){
  return <>
    <div className="lt-pop-shade" onClick={close}/>
    <div className={'lt-pop'+(className ? ' '+className : '')} role="dialog" aria-label={typeof head === 'string' ? head : undefined}>
      <div className="lt-addpop-head"><span>{head}</span><button onClick={close} title={closeTitle}>{closeLabel}</button></div>
      {children}
    </div>
  </>;
}

/** A text field shared with other windows: what's typed shows as typed
    while it has the focus, and another window's change lands when it
    doesn't. `edit` is the key for flash.ts's "being edited". */
export function SharedInput({value, onChange, edit, multiline, ...rest}: {
  value: string; onChange: (v: string) => void; edit: string; multiline?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>){
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const focus = () => { setEditing(edit, true); setDraft(value); };
  const blur = () => { setEditing(edit, false); setDraft(null); };
  if(multiline) return <textarea id={rest.id} value={shown} onFocus={focus} onBlur={blur}
    onChange={e => { setDraft(e.target.value); onChange(e.target.value); }}/>;
  return <input {...rest} value={shown} onFocus={focus} onBlur={blur}
    onChange={e => { setDraft(e.target.value); onChange(e.target.value); }}/>;
}

export function Card({className, children}: {className?: string; children: ReactNode}){
  return <div className={'card'+(className ? ' '+className : '')}>{children}</div>;
}
