/* The stats in a window of their own (?kind=stats: ext/panel.tsx in the
   extension, main.tsx on the web), for a second screen: the match
   report's blocks for the window (report/), every period side by side,
   kept up to date as the match is tagged in the other windows. */

import { state } from '../state';
import { computeStats } from '../stats';
import { blocksFor, columnsShown, reportById } from '../report';
import { reportPeriods } from '../report/periods';
import { plural } from '../report/format';
import type { Metric } from '../report/metric';
import type { MatchStats } from '../types';
import { useStore } from './hooks';
import { Info } from './common';
import { Bar } from './ReportView';
import { sportLogic } from '../sports';

function Cell({row, s}: {row: Metric; s: MatchStats}){
  return <td className={row.small ? 'small' : undefined} title={row.sub?.(s) || undefined}>
    <span className="sw-val">{row.value(s)}</span>
  </td>;
}

/* A row with a bar: its numbers as any row's, then each period's bar full
   width under them, big enough to read across a room. */
function Row({row, ss}: {row: Metric; ss: MatchStats[]}){
  const bars = ss.map(s => row.bar?.(s) ?? null);
  return <>
    <tr className={bars.some(Boolean) ? 'sw-has-bars' : undefined}><th>{row.label}</th>{ss.map((s, i) => <Cell key={i} row={row} s={s}/>)}</tr>
    {bars.some(Boolean) && <tr className="sw-bars"><td colSpan={reportPeriods().length + 1}>
      {reportPeriods().map((p, i) => <div key={p.key} className="sw-bar-line">
        <span className="sw-bar-half">{p.short}</span>
        {bars[i] ? <Bar parts={bars[i]!} label={6}/> : <span className="sw-bar-none">—</span>}
      </div>)}
    </td></tr>}
  </>;
}

function Head({s}: {s: MatchStats}){
  const team = state.team || 'Team', opp = state.opp || 'Opposition';
  return <div className="sw-head">
    <span className="sw-side">
      <span className="sw-team">{team}</span>
      <span className="sw-tries">{sportLogic().sideLine(s, 'us')}</span>
    </span>
    <span className="sw-score">{s.score.us} – {s.score.opp}</span>
    <span className="sw-side opp">
      <span className="sw-team">{opp}</span>
      <span className="sw-tries">{sportLogic().sideLine(s, 'opp')}</span>
    </span>
    <Info tip="Every number for each half and the match, as the Report tab has them. Hover a number for how it was made. Percentages that need an outcome count reviewed events only."/>
  </div>;
}

export function StatsWindow(){
  useStore();
  document.title = 'Live Tag stats · '+(state.team || 'Team')+' v '+(state.opp || 'Opposition');
  const ss = reportPeriods().map(p => computeStats(p.key));
  const blocks = blocksFor(reportById('match'), 'window');
  return <div className="lt-body stats-window">
    {blocks.some(b => b.kind === 'head') && <Head s={ss[0]}/>}
    {ss[0].toReview > 0 && <p className="review-note">{plural(ss[0].toReview, 'event')} still to review.</p>}
    {/* A table per section, flowing into as many columns as the window is wide enough for. */}
    <div className="sw-sections">
      {blocks.flatMap(b => b.kind === 'stats' && !b.period ? columnsShown(b.columns).flat() : []).map(sec => <table key={sec.title} className="sw-table">
        <thead><tr>
          <th>{sec.title}{sec.note && <span className="gh-note"> {sec.note}</span>}</th>
          {reportPeriods().map(p => <th key={p.key}>{p.short}</th>)}
        </tr></thead>
        <tbody>{sec.metrics.map(r => <Row key={r.key} row={r} ss={ss}/>)}</tbody>
      </table>)}
    </div>
  </div>;
}
