/* The tagging tabs: Defence, Attack, Set Piece & Kicking, Scoring. Each
   card names its event types; its buttons come from the catalogue
   (tagging.ts tagButtons), each with how many are tagged in the half. */

import { state } from '../state';
import type { EventType, KickOutcomeKey } from '../types';
import { useStore } from './hooks';
import { Info } from './common';
import { fits, isEventType, isSuggested, needsReview } from '../catalogue';
import { logArg, startKick, resolveKick, dismissKick, tagButtons } from '../tagging';
import { computeStats } from '../stats';
import { KICK_OUTCOMES } from '../constants';

function Grid({types}: {types: string}){
  const list = types.split(' ').filter(isEventType) as EventType[];
  const evs = state.events.filter(e => (state.currentHalf === 'all' || e.half === state.currentHalf) && !isSuggested(e));
  return <div className="btn-grid">
    {tagButtons(list).map(b => {
      const [type, outcome, ...kv] = b.arg.split(':');
      const attrs = kv.length ? Object.fromEntries(kv.map(p => p.split('='))) : undefined;
      const count = isEventType(type) ? evs.filter(e => fits(e, type, outcome || undefined, attrs)).length : 0;
      const todo = b.todo ? evs.filter(e => e.type === b.arg && needsReview(e)).length : 0;
      const tap = () => { if(state.currentHalf === 'all') return; if(b.action === 'startKick') startKick(); else logArg(b.arg); };
      return <div key={b.arg+(b.only ?? '')} data-arg={b.arg} onClick={tap}
        className={'tagbtn '+b.tone+(b.only ? ' '+b.only+'-only' : '')}>
        {b.label}<span className="count">{count}</span>
        {b.todo && <span className="todo">{todo ? todo+' to review' : ''}</span>}
      </div>;
    })}
  </div>;
}

function TagCard({cls, title, tip, types, children}: {cls?: string; title: React.ReactNode; tip?: string; types: string; children?: React.ReactNode}){
  return <div className={'card'+(cls ? ' '+cls : '')}>
    <h3>{title}{tip && <> <Info tip={tip}/></>}</h3>
    <Grid types={types}/>
    {children}
  </div>;
}

function KickOutcome(){
  if(!state.pendingKickId) return null;
  return <div className="kick-outcome" style={{display: 'block'}}>
    <p>Optional — only tag this if the kick led to a positive attacking outcome:</p>
    <div className="outcome-grid">
      {KICK_OUTCOMES.map(o => <button key={o.key} onClick={() => resolveKick(o.key as KickOutcomeKey)}>{o.name}</button>)}
    </div>
    <div className="outcome-grid" style={{marginTop: 6}}>
      <button onClick={dismissKick} style={{borderColor: 'var(--negative)', color: 'var(--negative)'}}>No Advantage / Dismiss</button>
    </div>
  </div>;
}

export function DefencePanel({active}: {active: boolean}){
  useStore();
  return <div className={'panel'+(active ? ' active' : '')} id="panel-defence">
    <TagCard cls="d-tackle" title="Tackles" types="tackle"/>
    <TagCard cls="d-oppatt" title="Opposition Attack" types="oppCarry oppLineBreak oppEntry22"
      tip="Gainline Conceded — the opposition carrier gets past the point of contact. No Gainline — the opposition carrier is stopped at or behind it; tag one or the other on every opposition carry so the percentage has a proper denominator. Opposition Line Break — they breach the defensive line entirely, usually 5m+ beyond it in open space; tag this in addition to Gainline Conceded. Opp 22m Entry — the opposition brings the ball into the team's 22."/>
    <TagCard cls="d-papda" title="PAPDA Input — Defensive" types="oppPass"
      tip="Opposition PAPDA = opposition passes ÷ team tackle attempts. Measures how aggressive the team's defence is."/>
    <TagCard cls="d-turn" title="Turnovers" types="turnover"/>
    <TagCard cls="d-disc" title="Discipline" types="penalty freeKick"/>
  </div>;
}

export function AttackPanel({active}: {active: boolean}){
  useStore();
  return <div className={'panel'+(active ? ' active' : '')} id="panel-attack">
    <TagCard cls="a-carry" title="Carries & Gainline" types="carry"/>
    <TagCard cls="a-break" title="Line Breaks" types="lineBreak"
      tip="Ball carrier breaches the defensive line entirely — usually 5m+ beyond it in open space. Tag in addition to Gainline Made, not instead of it."/>
    <TagCard cls="a-hand" title="Handling Errors" types="handlingError"
      tip="Knock-ons and forward passes — ball lost through handling rather than contact or turnover."/>
    <TagCard cls="a-entry" title="22m Entries" types="entry22Carry"
      tip="Tag an entry here when the ball is carried into the opposition 22. Entries made by kicking are tagged as an outcome under Kick from Hand, so the two routes stay separate. Points per 22m entry is calculated on the two combined."/>
    <TagCard cls="a-papda" title="PAPDA Input — Attacking" types="ourPass oppTackleAttempt"
      tip="Team PAPDA = team passes ÷ opposition tackle attempts. Measures how much time the team gets on the ball."/>
  </div>;
}

export function SetPiecePanel({active}: {active: boolean}){
  useStore();
  return <div className={'panel'+(active ? ' active' : '')} id="panel-setpiece">
    <TagCard cls="sp-lineout" title="Lineout" types="lineout"/>
    <TagCard cls="sp-scrum" title="Scrum" types="scrum"/>
    <TagCard cls="sp-ko" title="Kick-offs & Drop-outs" types="kickOff dropOut"
      tip="A kick-off puts the ball live for ball-in-play time, so there's no need to mark it live as well."/>
    <TagCard cls="sp-kick" title={<>Kick from Hand — <span className="tag">KPAO</span></>} types="kick"
      tip="Kicks from hand only — punts, box kicks, grubbers, chips and territorial clearances in open play. Place kicks and restarts are not tagged here; goal kicks are recorded under Scoring.">
      <KickOutcome/>
    </TagCard>
  </div>;
}

export function ScoringPanel({active}: {active: boolean}){
  useStore();
  const s = computeStats(state.currentHalf);
  return <div className={'panel spread'+(active ? ' active' : '')} id="panel-scoring">
    <TagCard title={<><span>{state.team || 'Your team'}</span> — <span>{s.ourPoints}</span> pts</>} types="ourTry ourConv ourPen"/>
    <TagCard title={<><span>{state.opp || 'Opposition'}</span> — <span>{s.oppPoints}</span> pts</>} types="oppTry oppConv oppPen"/>
  </div>;
}
