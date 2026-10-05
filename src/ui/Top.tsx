/* The top of the app: names and half, the resume prompt, sharing, the
   score, the time bar; the tabs; and the undo bar at the bottom. */

import { useState } from 'react';
import { state, TABS, type Tab } from '../state';
import type { Half, HalfNum } from '../types';
import { useEnv, useStore, useTick, useVideo } from './hooks';
import { Info, Msg, SharedInput, Toggle } from './common';
import { setHalf, setTab, setTagMode, setTeams, undoLast, undoState } from '../tagging';
import { discardSaved, resumeSaved } from '../persistence';
import { SHARE_LABELS, flashShareMsg } from '../sync/sync';
import { command } from '../session/link';
import { validId } from '../ids';
import { computeStats } from '../stats';
import { clockLabel, currentSeconds, resetClock, setClockFrom, toggleClock } from '../clock';
import { contextAt, toggleBall } from '../track';
import { chooseWorkflow, pickHalf } from '../ext/passes';
import { getVideo, halvesKnown } from '../session/video';
import { openWindow } from '../session/web';

export function NameInputs(){
  return <>
    <div className="named-input">
      <label htmlFor="teamName">Analysing</label>
      <SharedInput id="teamName" placeholder="Your team" edit="team" value={state.team}
        onChange={v => setTeams(v, state.opp)}
        title="The team the report is for. Every tag outside the Defence tab's opposition boxes belongs to this side."/>
    </div>
    <div className="named-input">
      <label htmlFor="oppName">Against</label>
      <SharedInput id="oppName" placeholder="Opposition" edit="opp" value={state.opp}
        onChange={v => setTeams(state.team, v)}
        title="The other side. Only the opposition boxes on the Defence tab and the opposition scoring buttons record their actions."/>
    </div>
  </>;
}

export function HalfToggle(){
  const pick = (h: Half) => setHalf(h);
  return <div className="half-toggle">
    <button className={state.currentHalf === 1 ? 'active' : ''} onClick={() => pick(1)}>H1</button>
    <button className={state.currentHalf === 2 ? 'active' : ''} onClick={() => pick(2)}>H2</button>
    <button id="allbtn" className={state.currentHalf === 'all' ? 'active' : ''} onClick={() => pick('all')}>Match</button>
  </div>;
}

/** The web build's header: the names travel to Setup in the extension. */
export function Header(){
  useStore();
  const env = useEnv();
  return <header>
    <div className="brand">
      <h1>Live Tag</h1>
      <span className="ver">V12</span>
      {!env.veo && <button className="ghost newwin" onClick={openWindow}
        title="Another window on this match: tag in one, review or watch the stats in the other. They stay in step.">New window</button>}
    </div>
    <div className="meta-inputs">
      {!env.veo && <NameInputs/>}
      <HalfToggle/>
    </div>
  </header>;
}

export function ResumeNote(){
  useStore();
  if(!state.resumeText) return null;
  return <div className="resumenote" style={{display: 'flex'}}>
    <span>{state.resumeText}</span>
    <span className="ra">
      <button onClick={resumeSaved}>Resume</button>
      <button className="ghost" onClick={discardSaved}>Start fresh</button>
    </span>
  </div>;
}

/* Firestore is the host window's: the buttons in any window run there. */
export function ShareBar({children}: {children?: React.ReactNode}){
  useStore();
  const [code, setCode] = useState('');
  const sh = state.share;
  const [label, cls] = SHARE_LABELS[sh.status];
  const join = () => {
    const c = validId(code.trim());
    if(!c){ flashShareMsg('Type the match code you were given', true); return; }
    if(state.events.length && !confirm('Joining replaces what is tagged on this device with the shared match. Carry on?')) return;
    setCode('');
    command('joinShared', c);
  };
  const stop = () => {
    if(!confirm('Stop following the shared match? What is tagged stays on this device, but new tags won\'t be shared.')) return;
    command('stopSharing');
  };
  const copy = () => {
    if(!sh.code) return;
    navigator.clipboard.writeText(sh.code).then(() => flashShareMsg('Code copied')).catch(() => flashShareMsg('Code: '+sh.code));
  };
  return <div className={'sharebar'+(sh.code || sh.status === 'connecting' ? ' on' : '')} id="shareBar">
    <span className="share-off">
      <button onClick={() => command('shareLive')} title="Let other people tag this match at the same time, each on their own device">Share live</button>
      <input className="share-join" placeholder="Match code" autoComplete="off" spellCheck={false} value={code} onChange={e => setCode(e.target.value)}/>
      <button className="ghost share-join" onClick={join}>Join</button>
    </span>
    <span className="share-on">
      <span className={'share-dot '+cls}>{label + (sh.status === 'error' && sh.error ? ' ('+sh.error+')' : '')}</span>
      <span className="share-code">Code <b>{sh.code ?? ''}</b></span>
      <button className="ghost share-code" onClick={copy}>Copy</button>
      <button className="ghost" onClick={stop} title="Stop following the shared match. What is tagged stays on this device.">Stop</button>
    </span>
    <Msg k="share"/>
    {children}
  </div>;
}

export function Scorebar(){
  useStore();
  const full = computeStats('all'), h1 = computeStats(1), h2 = computeStats(2);
  return <div className="scorebar">
    <div className="side"><span className="sname">{state.team || 'Team'}</span><span className="sval">{full.ourPoints}</span></div>
    <span className="sdash">—</span>
    <div className="side opp"><span className="sval">{full.oppPoints}</span><span className="sname">{state.opp || 'Opposition'}</span></div>
    <span className="shalf">running total · H1 {h1.ourPoints}-{h1.oppPoints} · H2 {h2.ourPoints}-{h2.oppPoints}</span>
  </div>;
}

/* The half beside the time in the extension. Read-only once Veo has
   marked both halves; until then it is the manual H1/H2 choice. */
function HalfBadge(){
  const h = state.currentHalf === 'all' ? null : state.currentHalf;
  const pick = (n: HalfNum) => pickHalf(n);
  return <span className="lt-half">
    <span className="lt-half-now" title="From Veo's Half start markers">{h ? 'H'+h : ''}</span>
    <button className={h === 1 ? 'active' : ''} onClick={() => pick(1)}>H1</button>
    <button className={h === 2 ? 'active' : ''} onClick={() => pick(2)}>H2</button>
  </span>;
}

/** The clock, or the video's time; it fills the time on each tap. */
function ClockField({veo}: {veo: boolean}){
  const [draft, setDraft] = useState<string | null>(null);
  useVideo();
  useTick(250, state.clockRunning || (veo && !getVideo()?.paused));
  const commit = () => { if(draft !== null) setClockFrom(draft); setDraft(null); };
  return <input id="matchTime" placeholder="mm:ss" readOnly={veo}
    value={draft ?? clockLabel()}
    onFocus={() => { if(!veo) setDraft(clockLabel()); }}
    onChange={e => setDraft(e.target.value)}
    onBlur={commit}
    onKeyDown={e => { if(e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}/>;
}

export function TimeBar(){
  useStore();
  const env = useEnv();
  const known = halvesKnown(getVideo()?.halfStarts ?? []);
  const ball = state.currentHalf === 'all' ? null : contextAt(currentSeconds(), state.currentHalf).ball;
  return <div className="timebar">
    <label htmlFor="matchTime">{env.veo && !known ? 'Video time' : 'Match time'}</label>
    <ClockField veo={env.veo}/>
    {env.veo && <HalfBadge/>}
    <button className={'clockbtn'+(state.clockRunning ? ' running' : '')} onClick={toggleClock}>{state.clockRunning ? 'Pause' : 'Start'}</button>
    <button className="clockbtn ghost" onClick={resetClock}>Reset</button>
    <button className={'clockbtn ball-tog'+(ball === 'dead' ? ' off' : '')} onClick={() => { toggleBall(); }}
      title="Mark the ball dead at each stoppage and live again at the restart, for ball-in-play time">{ball === 'dead' ? 'Ball dead' : 'Ball live'}</button>
    <Toggle className="flow-toggle" value={state.workflow} onPick={chooseWorkflow}
      options={[['full', 'Full'], ['reduced', 'Simplified']]}
      title="Full: every pass, from tracking the ball to players. Simplified: tag and review only."/>
    <Toggle className="tagmode-toggle" value={state.tagMode} onPick={setTagMode}
      options={[['quick', 'Quick'], ['detailed', 'Detailed']]}
      title="Quick: tap the outcome as it happens. Detailed: tap what happened now, add the outcome and details in Review."/>
    <Info className="hint" left tip="The clock fills the time on each tap — type over it whenever you need to"/>
  </div>;
}

export function Tabs({only}: {only?: Tab[]}){
  useStore();
  return <div className="tabs">
    {TABS.filter(([t]) => !only || only.includes(t)).map(([t, name]) =>
      <button key={t} data-arg={t} className={'tab'+(state.tab === t ? ' active' : '')} onClick={() => setTab(t)}>{name}</button>)}
  </div>;
}

export function UndoBar(){
  useStore();
  const u = undoState();
  return <div className="undobar">
    <span className="ul">{u.label}</span>
    <button disabled={!u.can} onClick={undoLast}>Undo last</button>
  </div>;
}
