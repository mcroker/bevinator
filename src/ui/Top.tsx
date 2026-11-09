/* The top of the app: names and half, the resume prompt, the
   score, the time bar; the tabs; and the undo bar at the bottom. */

import { periodNums, periodWords } from '../periods';
import { useState } from 'react';
import { state, TABS, type Tab } from '../state';
import type { Half } from '../types';
import { useEnv, useStore, useTick } from './hooks';
import { Info, SharedInput, Toggle } from './common';
import { setDate, setTime, setHalf, setTab, setTagMode, setTeams, undoLast, undoState } from '../tagging';
import { discardSaved, resumeSaved } from '../persistence';
import { computeStats } from '../stats';
import { APP_VERSION } from '../constants';
import { clockLabel, currentSeconds, resetClock, setClockFrom, toggleClock } from '../clock';
import { contextAt, toggleBall } from '../track';
import { WorkflowPick } from './WorkflowPopup';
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
    {periodNums().map(n => <button key={n} className={state.currentHalf === n ? 'active' : ''} onClick={() => pick(n)}>{periodWords(n).short}</button>)}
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
      <span className="ver">V{APP_VERSION.split('.')[0]}</span>
      {!env.veo && <button className="ghost newwin" onClick={() => openWindow()}
        title="Another window on this match: tag in one, review or watch the stats in the other. They stay in step.">New window</button>}
      {!env.veo && <button className="ghost newwin" onClick={() => openWindow('stats')}
        title="The stats in their own window: H1, H2 and the match side by side (possession, time in each zone and the rest), kept up to date as you tag. Put it on a second screen.">Stats ⧉</button>}
    </div>
    <div className="meta-inputs">
      {!env.veo && <NameInputs/>}
      {!env.veo && <div className="named-input">
        <label htmlFor="matchDate">Date</label>
        <input id="matchDate" type="date" value={state.date} onChange={e => setDate(e.target.value)} title="The match's date"/>
        <input id="matchTime" type="time" value={state.time} onChange={e => setTime(e.target.value)} title="Kick-off" aria-label="Kick-off"/>
      </div>}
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

export function Scorebar(){
  useStore();
  const full = computeStats('all');
  const each = periodNums().map(n => { const s = computeStats(n).score; return periodWords(n).short+' '+s.us+'-'+s.opp; });
  return <div className="scorebar">
    <div className="side"><span className="sname">{state.team || 'Team'}</span><span className="sval">{full.score.us}</span></div>
    <span className="sdash">—</span>
    <div className="side opp"><span className="sval">{full.score.opp}</span><span className="sname">{state.opp || 'Opposition'}</span></div>
    <span className="shalf">running total · {each.join(' · ')}</span>
  </div>;
}

/** The match clock; it fills the time on each tap. (The extension's
    time, from the video, is in its match bar: ext/ui/PlayBar.tsx NowBar.) */
function ClockField(){
  const [draft, setDraft] = useState<string | null>(null);
  useTick(250, state.clockRunning);
  const commit = () => { if(draft !== null) setClockFrom(draft); setDraft(null); };
  return <input id="matchTime" placeholder="mm:ss"
    value={draft ?? clockLabel()}
    onFocus={() => setDraft(clockLabel())}
    onChange={e => setDraft(e.target.value)}
    onBlur={commit}
    onKeyDown={e => { if(e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}/>;
}

export function TimeBar(){
  useStore();
  const ball = state.currentHalf === 'all' ? null : contextAt(currentSeconds(), state.currentHalf).ball;
  return <div className="timebar">
    <label htmlFor="matchTime">Match time</label>
    <ClockField/>
    <button className={'clockbtn'+(state.clockRunning ? ' running' : '')} onClick={toggleClock}>{state.clockRunning ? 'Pause' : 'Start'}</button>
    <button className="clockbtn ghost" onClick={resetClock}>Reset</button>
    <button className={'clockbtn ball-tog'+(ball === 'dead' ? ' off' : '')} onClick={() => { toggleBall(); }}
      title="Mark the ball dead at each stoppage and live again at the restart, for ball-in-play time">{ball === 'dead' ? 'Ball dead' : 'Ball live'}</button>
    <WorkflowPick className="flow-toggle"/>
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
