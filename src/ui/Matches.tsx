/* The web build's home: the club's matches. Every match is saved to
   Firestore (sync/sync.ts), so opening one is joining it, and a new one
   is shared from its first tap. Firestore is the host window's: the
   buttons in any window run there (app.ts). */

import { matchHash } from '../webSport';
import { useEffect, useState } from 'react';
import { state } from '../state';
import { useStore } from './hooks';
import { command } from '../session/link';
import { SHARE_LABELS, flashShareMsg, watchMatches, type MatchSummary } from '../sync/sync';
import { discardSaved, openMatchFileFrom } from '../persistence';
import { AccountChip } from './SignIn';
import { Msg } from './common';
import { fmtDate } from '../clock';

/* A #m= link being opened: "Opening…" rather than the list meanwhile. */
let opening = false;
export function setOpening(on: boolean){ opening = on; }

const when = (ms: number) => ms ? new Date(ms).toLocaleString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'}) : '';

/** The list until a match is open, then the app. */
export function Home({children}: {children: React.ReactNode}){
  useStore();
  if(state.share.code) return <>{children}</>;
  if(opening || state.share.status === 'connecting') return <div className="signin card"><p>Opening the match…</p></div>;
  return <MatchList/>;
}

function MatchList(){
  useStore();
  const [list, setList] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => watchMatches(l => { setList(l); setError(''); }, setError), []);
  // Opening another match replaces what this device holds: a match never
  // uploaded would be lost with it.
  const safe = () => !state.resumeText || confirm('The match on this device isn\'t in the club yet, and opening another replaces it. Carry on without uploading it?');
  const open = (id: string) => { if(safe()) command('joinShared', id); };
  const fresh = () => { if(safe()) command('newMatch'); };
  const fromFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const input = ev.target, file = input.files?.[0];
    if(!file || !safe()){ input.value = ''; return; }
    // Loaded into this window, then saved to the club as a new match.
    openMatchFileFrom(file, () => { input.value = ''; }, () => command('uploadCurrent'));
  };
  return <div className="app matches">
    <header className="matches-head">
      <h1>Live Tag</h1>
      <AccountChip/>
    </header>
    {state.resumeText && <div className="resumenote" style={{display: 'flex'}}>
      <span>{state.resumeText.replace('A tagged match is still here', 'On this device, not in the club yet')}</span>
      <span className="ra">
        <button onClick={() => command('uploadLocal')}>Upload to club</button>
        <button className="ghost" onClick={() => { if(confirm('Delete the match on this device? It isn\'t in the club.')) discardSaved(); }}>Discard</button>
      </span>
    </div>}
    <div className="matches-actions">
      <button onClick={fresh}>New match</button>
      <label className="ghost-btn">Open match file<input type="file" accept=".json,application/json" onChange={fromFile} hidden/></label>
      <Msg k="share"/><Msg k="file"/>
    </div>
    <div className="card">
      <h3>Club matches</h3>
      {error ? <p className="signin-error">Couldn't load the matches ({error}).</p>
        : !list ? <p>Loading…</p>
        : !list.length ? <p>No matches yet. Start one with New match.</p>
        : <ul className="match-list">{list.map(m => <li key={m.id}>
            <button onClick={() => open(m.id)}>
              <b>{(m.team || 'Team')+' v '+(m.opp || 'Opposition')}</b>
              {m.veoSlug && <span className="match-veo">Veo</span>}
              <span className="match-when">{m.date ? fmtDate(m.date)+(m.time ? ', '+m.time : '')+' · ' : ''}{when(m.createdAt)}{m.updatedAt > m.createdAt + 60_000 ? ' · last tagged '+when(m.updatedAt) : ''}</span>
            </button>
          </li>)}</ul>}
    </div>
  </div>;
}

/** In a match: whether it's saved, a link to it, and back to the list. */
export function MatchBar(){
  useStore();
  const sh = state.share;
  const [label, cls] = SHARE_LABELS[sh.status];
  const link = () => location.origin + location.pathname + matchHash(sh.code);
  const copy = () => navigator.clipboard.writeText(link()).then(() => flashShareMsg('Link copied')).catch(() => flashShareMsg(link()));
  return <div className="sharebar on" id="shareBar">
    <button className="ghost" onClick={() => command('leaveMatch')}>‹ Matches</button>
    <span className={'share-dot '+cls}>{label + (sh.status === 'error' && sh.error ? ' ('+sh.error+')' : '')}</span>
    <button className="ghost" onClick={copy} title="A link to this match, for anyone on the club's list">Copy link</button>
    <Msg k="share"/>
    <AccountChip/>
  </div>;
}
