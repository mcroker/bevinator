/* An event's fields in a discrete pass's box: the same card in Confirm,
   Check and Details (src/fields.ts has the rules). Each field a row of
   choices: chosen solid, suggested dashed, a row still wanted marked
   "needed"; then, if asked, where it was. */

import { Fragment } from 'react';
import { state } from '../state';
import type { EventType, TagEvent } from '../types';
import { def, locateOf, locateSteps } from '../catalogue';
import { fieldRows, type FieldOption, type FieldSpec, type WhereOpts } from '../fields';
import { isClickStep, pendingStep, replace } from '../measure';
import { keyFor } from '../keys';

const toneCls = (t: FieldOption['tone']) => t === 'us' || t === 'positive' ? ' positive' : t === 'opp' || t === 'negative' ? ' negative' : '';

export type { WhereOpts };

export function EventFields({type, e, fields, choose, guess, numbered, need, sugTitle, where}: FieldSpec & {
  /** 1–9 on the outcomes (Details' keys). */
  numbered?: boolean;
}){
  const rows = fieldRows(type, e, fields, guess, numbered);
  return <>
    {rows.map(r => <div key={r.field} className={'rv-row'+((need ? need(r) : !r.options.some(o => o.on || o.sug)) ? ' need' : '')}>
      <div className="gh">{r.label}</div><div className="rv-chips">
        {r.options.map(o => <Fragment key={o.key}>{o.gap && <span className="rv-chip-gap"/>}
          <button data-usage={o.key} className={'rv-chip'+toneCls(o.tone)+(o.on ? ' active' : o.sug ? ' suggested' : '')}
            title={o.sug && !o.on ? sugTitle : o.title} onClick={() => choose(o.key)}>{o.label}</button></Fragment>)}
      </div></div>)}
    {fields.includes('pos') && where && <WhereRow type={type} e={e} {...where}/>}
  </>;
}

function WhereRow({type, e, label, locate, placing, later, noCamera, need}: WhereOpts & {type: EventType; e?: TagEvent}){
  const steps = (e ? locateSteps(e) : locateOf(type)?.steps ?? []).filter(isClickStep);
  if(!steps.length || (e && e.videoTime == null)) return null;
  const now = e ? pendingStep(e) : 'pos';
  // A kick's place is where it was kicked from.
  const kicked = steps.includes('end') || !!def(type).goal || !!def(type).deadKick;
  const name = (s: 'pos' | 'end') => s === 'end' ? 'where it landed' : kicked ? 'where from' : 'where it was';
  const placed = !!(e?.pos || e?.end);
  const asking = placing || (!locate && isClickStep(now));
  return <div className={'rv-row'+((need ?? (placing || (!placed && !noCamera))) ? ' need' : '')}><div className="gh">{label ?? 'Where'}</div><div className="rv-where">
    {steps.map(s => { const done = s === 'pos' ? e?.pos : e?.end;
      return <span key={s} className={'rv-step'+(done ? ' done' : asking && now === s ? ' now' : '')}>{done ? '✓ ' : asking && now === s ? 'Click on the video: ' : ''}{name(s)}</span>; })}
    {placed ? <button data-usage="placeAgain" className="rv-chip" onClick={() => replace(e!.id)} title="Clear where it was, to click it again">Clear</button>
      : placing ? later && <button data-usage="later" className="rv-chip" onClick={later} title={keyFor('reject')+': leave it for later'}>Later</button>
      : noCamera ? <span className="rv-step">No camera data from Veo: placed in Details</span>
      : locate && <button data-usage="locate" className="rv-chip" onClick={locate} title="Pause and click on the video where it was">Locate</button>}
  </div></div>;
}

/** Waiting for this event's click (Confirm's or Check's Locate). */
export const placingFor = (e?: TagEvent) => !!e && state.placeId === e.id;
