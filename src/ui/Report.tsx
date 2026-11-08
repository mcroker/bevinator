/* Report: capturing the analysis (the summary and the observations), the
   numbers (stats.ts, shown by statRows.ts), and the reports made from
   them: the deck, the text summary, the match file. */

import { useRef } from 'react';
import { state } from '../state';
import type { Observations } from '../types';
import { useEnv, useStore } from './hooks';
import { Info, Msg, SharedInput } from './common';
import { computeStats } from '../stats';
import { STAT_SECTIONS } from '../statRows';
import { Bar } from './StatsWindow';
import { eventLabel, needsReview } from '../catalogue';
import { canSeek, seekVideo } from '../clock';
import { playerStats, playerTag } from '../players';
import { onObsEdit, onSummaryEdit, regenerateObservations } from '../observations';
import { exportDeck } from '../deck';
import { openMatchFile, saveMatchFile } from '../persistence';
import { copyExport, downloadExport } from '../textExport';
import { removeEvent } from '../tagging';
import { MatchCardBox } from './MatchCard';

function Stat({label, value, sub, small, bar}: {label: string; value: React.ReactNode; sub?: React.ReactNode; small?: boolean; bar?: React.ReactNode}){
  return <div className="stat"><div className="label">{label}</div><div className={'value'+(small ? ' small' : '')}>{value}</div>{bar}{sub !== undefined && <div className="sub">{sub}</div>}</div>;
}

function Group({title, note, children}: {title: string; note?: string; children: React.ReactNode}){
  return <div className="stat-group"><div className="gh">{title}{note && <> <span className="gh-note">{note}</span></>}</div>{children}</div>;
}

const halfLabel = () => state.currentHalf === 'all' ? 'Full Match' : 'H'+state.currentHalf;

/* The half on show, as tiles: the rows of statRows.ts, as the Stats window
   has them side by side. */
function StatsCard({popOut}: {popOut?: () => void}){
  const s = computeStats(state.currentHalf);
  const pl = playerStats(state.currentHalf);
  return <div className="card">
    <h3>Stats — <span>{halfLabel()}</span>
      {popOut && <button className="ghost pop-out" onClick={popOut} title="Open the stats in a window of their own: H1, H2 and the match side by side, kept up to date. Put it on a second screen.">Open ⧉</button>}
    </h3>
    <p className="review-note">{s.toReview ? s.toReview+' event'+(s.toReview === 1 ? '' : 's')+' still to review. Percentages count reviewed events only.' : ''}</p>
    {STAT_SECTIONS.map(sec => <Group key={sec.title} title={sec.title} note={sec.note}><div className="stat-grid">
      {sec.rows.map(r => { const bar = r.bar?.(s); return <Stat key={r.key} label={r.label} value={r.value(s)} sub={r.sub?.(s)} small={r.small} bar={bar && <Bar parts={bar}/>}/>; })}
    </div></Group>)}
    {pl.length > 0 && <Group title="Players" note="from Players">
      <table className="ptable"><tbody>
        <tr><th>Player</th><th>Tackles</th><th>Missed</th><th>Carries</th><th>Kicks</th><th>Breaks</th><th>T/O won</th><th>Errors</th></tr>
        {pl.map(p => <tr key={p.num}><td>{playerTag(p.num)}</td><td>{p.tackles}</td><td>{p.missed}</td><td>{p.carries}</td><td>{p.kicks}</td><td>{p.lineBreaks}</td><td>{p.turnovers}</td><td>{p.errors}</td></tr>)}
      </tbody></table>
    </Group>}
  </div>;
}

const OBS: [keyof Observations, string][] = [['defence', 'Defence'], ['attack', 'Attack'], ['setpiece', 'Set Piece'], ['kicking', 'Kicking from Hand']];

function SummaryCard(){
  return <div className="card">
    <h3>Summary <Info tip="Your read of the match: the key messages, in your own words. Shared with everyone on the match, and first in the text summary and on the deck's observations slide."/></h3>
    <div className="obs-group">
      <SharedInput multiline edit="summary" value={state.summary} onChange={onSummaryEdit}/>
    </div>
  </div>;
}

function ObservationsCard(){
  return <div className="card">
    <h3>Statistical Observations <Info tip="Drafted from the tagged numbers against the usual reference points. One bullet per line. Edit freely, the deck uses whatever is here. Regenerate overwrites your edits."/></h3>
    <div className="export-row" style={{marginBottom: 12}}>
      <button className="secondary" onClick={regenerateObservations}>Regenerate from stats</button>
      <Msg k="obs" style={{fontSize: 12, color: 'var(--muted)'}}/>
    </div>
    {OBS.map(([k, name]) => <div key={k} className="obs-group">
      <div className="gh">{name}</div>
      <SharedInput multiline edit={'obs-'+k} value={state.observations[k].join('\n')} onChange={v => onObsEdit(k, v)}/>
    </div>)}
  </div>;
}

/* Most recent first, in the half on show. Tagged against a recording,
   tapping an entry jumps the video there. */
function EventLog({onEdit}: {onEdit: (id: string) => void}){
  const evs = state.events.filter(e => state.currentHalf === 'all' || e.half === state.currentHalf).slice().reverse();
  return <div className="card">
    <h3>Event Log — <span>{halfLabel()}</span> (✎ to review, ✕ to remove)</h3>
    <div className="log">
      {!evs.length ? <div className="empty">No events tagged yet.</div> : evs.map(e => {
        const seek = e.videoTime != null && canSeek();
        return <div key={e.id} className="log-item">
          <span className={seek ? 'seekable' : undefined} title={seek ? 'Play from here' : undefined} onClick={seek ? () => seekVideo(e.videoTime! - 3) : undefined}>
            <span className="lt">{e.time}</span>
            {state.currentHalf === 'all' && <span className="lh">H{e.half}</span>}
            <span className={needsReview(e) ? 'todo-label' : ''}>{eventLabel(e)}</span>
          </span>
          <span className="log-btns">
            <button className="ed" title="Add or change the outcome and details" onClick={() => onEdit(e.id)}>✎</button>
            <button title="Remove" onClick={() => removeEvent(e.id)}>✕</button>
          </span>
        </div>;
      })}
    </div>
  </div>;
}

function Exports(){
  const file = useRef<HTMLInputElement>(null);
  return <>
    <div className="card">
      <h3>Export — PowerPoint <Info tip="Half 1 against half 2, the full match, then the statistical observations. Any pitch map marked for the deck follows, two to a slide."/></h3>
      <div className="export-row"><button onClick={exportDeck}>Download Deck</button><Msg k="deck"/></div>
    </div>
    <div className="card">
      <h3>Match File <Info tip="Save the tagged match as a file you can open again later — to rebuild the deck weeks on, or to correct a tag you spot back on the video. Opening a file replaces everything currently tagged."/></h3>
      <div className="export-row">
        <button className="secondary" onClick={saveMatchFile}>Save Match File</button>
        <button className="secondary" onClick={() => file.current?.click()}>Open Match File</button>
        <input type="file" ref={file} accept=".json,application/json" style={{display: 'none'}} onChange={e => openMatchFile(e.nativeEvent)}/>
        <Msg k="file"/>
      </div>
    </div>
    <div className="card">
      <h3>Export — Text Summary</h3>
      <div className="export-row">
        <button className="secondary" onClick={copyExport}>Copy Summary</button>
        <button className="secondary" onClick={downloadExport}>Download .txt</button>
        <Msg k="copy"/>
      </div>
    </div>
  </>;
}

function Part({title}: {title: string}){
  return <h2 className="report-part">{title}</h2>;
}

/** popOut opens the Stats window (StatsWindow.tsx), where the build can. */
export function ReportPanel({active, onEdit, popOut}: {active: boolean; onEdit: (id: string) => void; popOut?: () => void}){
  useStore();
  // The extension has it in Setup.
  const env = useEnv();
  return <div className={'panel'+(active ? ' active' : '')} id="panel-stats">
    {active && <>
      <Part title="Analysis"/>
      <SummaryCard/>
      <ObservationsCard/>
      <Part title="Stats"/>
      <StatsCard popOut={popOut}/>
      {!env.veo && <div className="card"><MatchCardBox/></div>}
      <EventLog onEdit={onEdit}/>
      <Part title="Reports"/>
      <Exports/>
    </>}
  </div>;
}
