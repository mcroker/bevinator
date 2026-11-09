/* Report: capturing the analysis (the summary and the observations), and
   the reports made from the numbers (report/: the sport's, as the
   workflow allows): one picked, shown here, and out as text or a deck.
   Then the event log and the match file. */

import { useRef } from 'react';
import { state } from '../state';
import { useEnv, useStore } from './hooks';
import { sportLogic } from '../sports';
import { Info, Msg, SharedInput, Toggle } from './common';
import { changed } from '../store';
import { eventLabel, needsReview } from '../catalogue';
import { canSeek, seekVideo } from '../clock';
import { availableReports, reportById } from '../report';
import { period } from '../report/periods';
import { ReportView } from './ReportView';
import { onObsEdit, onSummaryEdit, regenerateObservations } from '../observations';
import { exportDeck } from '../deck';
import { openMatchFile, saveMatchFile } from '../persistence';
import { copyExport, downloadExport } from '../textExport';
import { removeEvent } from '../tagging';
import { MatchCardBox } from './MatchCard';

/* The reports the workflow allows, one picked (state.report, per window):
   it on screen, and its outputs. */
function ReportsCard({popOut}: {popOut?: () => void}){
  const reports = availableReports(), r = reportById(state.report);
  const player = r.blocks.some(b => b.kind === 'player') ? state.reportPlayer ?? undefined : undefined;
  return <>
    <div className="card">
      {/* Not in an export-row, whose buttons' look would override the toggle's. */}
      {reports.length > 1 && <div style={{marginBottom: 10}}>
        <Toggle value={r.id} options={reports.map(x => [x.id, x.name])} onPick={id => { state.report = id; changed(); }}
          title="Which report: only those the match's workflow can answer"/>
      </div>}
      <div className="export-row">
        {r.outputs.includes('text') && <>
          <button className="secondary" onClick={() => copyExport(r.id, player)}>Copy text</button>
          <button className="secondary" onClick={() => downloadExport(r.id, player)}>Download .txt</button>
        </>}
        {r.outputs.includes('deck') && <button onClick={() => exportDeck(r.id)}>Download Deck</button>}
        {r.outputs.includes('window') && popOut && <button className="ghost pop-out" onClick={popOut} title="Open the stats in a window of their own: H1, H2 and the match side by side, kept up to date. Put it on a second screen.">Stats window ⧉</button>}
        <Msg k="copy"/><Msg k="deck"/>
      </div>
    </div>
    <ReportView report={r}/>
  </>;
}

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
    {sportLogic().observationSections.map(([k, name]) => <div key={k} className="obs-group">
      <div className="gh">{name}</div>
      <SharedInput multiline edit={'obs-'+k} value={(state.observations[k] ?? []).join('\n')} onChange={v => onObsEdit(k, v)}/>
    </div>)}
  </div>;
}

/* Most recent first, in the half on show. Tagged against a recording,
   tapping an entry jumps the video there. */
function EventLog({onEdit}: {onEdit: (id: string) => void}){
  const evs = state.events.filter(e => state.currentHalf === 'all' || e.half === state.currentHalf).slice().reverse();
  return <div className="card">
    <h3>Event Log — <span>{period(state.currentHalf).name}</span> (✎ to review, ✕ to remove)</h3>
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

function MatchFile(){
  const file = useRef<HTMLInputElement>(null);
  return <div className="card">
    <h3>Match File <Info tip="Save the tagged match as a file you can open again later — to rebuild the deck weeks on, or to correct a tag you spot back on the video. Opening a file replaces everything currently tagged."/></h3>
    <div className="export-row">
      <button className="secondary" onClick={saveMatchFile}>Save Match File</button>
      <button className="secondary" onClick={() => file.current?.click()}>Open Match File</button>
      <input type="file" ref={file} accept=".json,application/json" style={{display: 'none'}} onChange={e => openMatchFile(e.nativeEvent)}/>
      <Msg k="file"/>
    </div>
  </div>;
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
      <Part title="Reports"/>
      <ReportsCard popOut={popOut}/>
      {!env.veo && <div className="card"><MatchCardBox/></div>}
      <EventLog onEdit={onEdit}/>
      <Part title="Match file"/>
      <MatchFile/>
    </>}
  </div>;
}
