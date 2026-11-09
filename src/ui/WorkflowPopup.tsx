/* The match's workflow: Simple / Full / Custom (workflow.ts), and Custom's
   settings in a pop-up. Setup has it in the extension, the header on the
   web. Each chip turns one thing on or off at once, for everyone on the
   match: a tab, where an event was (Locate), who was involved (Players),
   or one of its details. Off is greyed out, never struck through. */

import { state } from '../state';
import { changed } from '../store';
import { useStore } from './hooks';
import { Info, Popup, Toggle } from './common';
import { CATALOGUE, PLAYER_TYPES, type EventType } from '../catalogue';
import { sport } from '../sports';
import { PASS_DEFS, PASS_ORDER, chooseWorkflow, keepShownPass } from '../ext/passes';
import { WORKFLOW_NAMES, capture, customFrom, customTypes, toggleCustom, toggleDetails } from '../workflow';
import type { Capture } from '../types';

const TIP = 'What this match asks for, for everyone on it. Simple: Tag and Details, no players, a penalty or handling error without its kind. '
  +'Default: every pass and detail, players for the usual events. Full: everything, players for every event that can have them. '
  +'Custom: choose each tab, what is placed and named, and which details are asked.';

const open = (on: boolean) => { state.workflowOpen = on; changed(); };

/** The toggle, Edit… while Custom, and Custom's pop-up. */
export function WorkflowPick({className}: {className?: string}){
  useStore();
  return <span className={'wf-pick'+(className ? ' '+className : '')}>
    <Toggle value={state.workflow} onPick={chooseWorkflow} options={WORKFLOW_NAMES} title={TIP}/>
    {state.workflow === 'custom' && <button className="wf-edit" onClick={() => open(true)} title="Choose what Custom asks for">Edit…</button>}
    {state.workflowOpen && <WorkflowPopup/>}
  </span>;
}

function Chip({list, k, label, title}: {list: keyof Capture; k: string; label: string; title?: string}){
  const c = capture(), on = list === 'off' ? !c.off.includes(k) : c[list].includes(k);
  return <button className={'lt-ltype'+(on ? '' : ' off')} title={title} onClick={() => { toggleCustom(list, k); keepShownPass(); }}>{label}</button>;
}

function TypeRow({t}: {t: EventType}){
  const d = CATALOGUE[t];
  return <div className="wf-type"><b>{d.name}</b>
    {d.locate && <Chip list="locate" k={t} label="Where" title="Placed on the pitch: Details (and Confirm, Check) asks where it was, for the maps"/>}
    {(PLAYER_TYPES as string[]).includes(t) && <Chip list="players" k={t} label="Players" title="Players asks who was involved"/>}
    {toggleDetails(t).map(a => <Chip key={a.key} list="off" k={t+'.'+a.key} label={a.name} title={'Asks its '+a.name.toLowerCase()}/>)}
  </div>;
}

function WorkflowPopup(){
  const types = customTypes();
  return <Popup className="lt-wfpop" head="Custom workflow" close={() => open(false)} closeLabel="Done">
    <div className="wf-from">Start again from
      <button onClick={() => { customFrom('simple'); keepShownPass(); }}>Simple</button>
      <button onClick={() => { customFrom('default'); keepShownPass(); }}>Default</button>
      <button onClick={() => { customFrom('full'); keepShownPass(); }}>Full</button>
      <Info tip={TIP}/></div>
    <div className="lt-layers-h">Tabs</div>
    <div className="lt-layers-types">{PASS_ORDER.map(v => PASS_DEFS[v].kind === 'special'
      ? <button key={v} className="lt-ltype fixed" disabled title="Always shown">{PASS_DEFS[v].name}</button>
      : <Chip key={v} list="passes" k={v} label={PASS_DEFS[v].name} title={PASS_DEFS[v].title}/>)}</div>
    {(Object.entries(sport().sections) as [string, string][]).map(([sec, name]) => {
      const rows = types.filter(t => CATALOGUE[t].section === sec);
      return rows.length ? <div key={sec}><div className="lt-layers-h">{name}</div>{rows.map(t => <TypeRow key={t} t={t}/>)}</div> : null;
    })}
  </Popup>;
}
