/* The match card, an optional extra (matchcard.ts): import the RFU's PDF,
   see what it says beside what was tagged. In Setup in the extension, on
   Stats on the web. */

import { state } from '../state';
import { sport } from '../sports';
import type { CardTeam } from '../types';
import { useStore } from './hooks';
import { Info, Msg } from './common';
import { cardCheck, importMatchCard, ourCard, removeMatchCard, swapCardSides, theirCard } from '../matchcard';

function Sheet({team}: {team: CardTeam}){
  return <div className="mc-sheet">
    <div className="gh">{team.name}</div>
    <ol>{team.players.slice().sort((a, b) => a.num - b.num).map(p => <li key={p.num}><b>{p.num}</b> {p.name}{p.fr ? <span className="mc-fr" title="Front row"> FR</span> : null}</li>)}</ol>
  </div>;
}

export function MatchCardBox(){
  useStore();
  // Only a sport whose governing body's card it reads (rugby: the RFU's GMS PDF).
  if(!sport().matchCard) return null;
  const c = state.card;
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if(f) importMatchCard(f);
  };
  const us = c && ourCard(c), them = c && theirCard(c);
  const check = cardCheck();
  return <div className="match-card">
    <div className="gh">Match card <Info tip="Optional. The RFU match card PDF from GMS: our team sheet becomes the squad (shirt numbers and names for Players), blank team names are filled in, and the result and tries are kept to check against what was tagged. Shared with everyone on the match."/></div>
    {c && us && them && <>
      <div className="mc-result">
        <b>{us.name}</b> {us.pts ?? '–'} – {them.pts ?? '–'} <b>{them.name}</b>
        <span className="mc-sub">{(c.date ? c.date+' · ' : '')+'tries '+(us.tries ?? '–')+' – '+(them.tries ?? '–')+' · we were '+c.ours}</span>
      </div>
      {check && <div className="mc-check">{check}</div>}
      {c.scoring.length > 0 && <ol className="mc-scoring">{c.scoring.map((r, i) => <li key={i}><b>{r.min}′</b> {r.text} {r.score && <span className="mc-sub">{r.score}</span>}</li>)}</ol>}
      <details className="mc-sheets"><summary>Team sheets</summary><Sheet team={us}/><Sheet team={them}/></details>
    </>}
    <div className="export-row">
      <label className="mc-btn">{c ? 'Import again' : 'Import match card (PDF)'}<input type="file" accept=".pdf,application/pdf" onChange={pick} hidden/></label>
      {c && <button className="mc-btn" onClick={swapCardSides} title={'Our squad and names from '+them!.name+'\'s sheet instead'}>We were {them!.name}</button>}
      {c && <button className="mc-btn" onClick={removeMatchCard} title="Take the card off the match. The squad and team names stay.">Remove</button>}
    </div>
    <Msg k="card" className="mc-msg"/>
  </div>;
}
