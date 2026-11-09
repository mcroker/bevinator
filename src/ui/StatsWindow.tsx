/* The stats in a window of their own (?kind=stats: ext/panel.tsx in the
   extension, main.tsx on the web), for a second screen: every row of
   statRows.ts for the match, H1 and H2 side by side, kept up to date as
   the match is tagged in the other windows. */

import { state } from '../state';
import { computeStats } from '../stats';
import { STAT_SECTIONS, type BarPart, type StatRow } from '../statRows';
import type { Half, Stats } from '../types';
import { useStore } from './hooks';
import { Info } from './common';
import { sportLogic } from '../sports/logic';

const HALVES: [Half, string][] = [['all', 'Match'], [1, 'H1'], [2, 'H2']];

/** A row's shares as one bar (statRows' `bar`), each part's % in it
    where there's room (a part of at least `label` %). Shared with the
    Report's tiles. */
export function Bar({parts, label = 20}: {parts: BarPart[]; label?: number}){
  return <span className="sw-bar" title={parts.map(p => p.label+' '+p.pct+'%').join(' · ')}>
    {parts.filter(p => p.pct > 0).map(p => <span key={p.label} className={'sw-'+p.tone} style={{flexGrow: p.pct}}>{p.pct >= label ? p.pct+'%' : ''}</span>)}
  </span>;
}

function Cell({row, s}: {row: StatRow; s: Stats}){
  return <td className={row.small ? 'small' : undefined} title={row.sub?.(s) || undefined}>
    <span className="sw-val">{row.value(s)}</span>
  </td>;
}

/* A row with a bar: its numbers as any row's, then each half's bar full
   width under them, big enough to read across a room. */
function Row({row, ss}: {row: StatRow; ss: Stats[]}){
  const bars = ss.map(s => row.bar?.(s) ?? null);
  return <>
    <tr className={bars.some(Boolean) ? 'sw-has-bars' : undefined}><th>{row.label}</th>{ss.map((s, i) => <Cell key={i} row={row} s={s}/>)}</tr>
    {bars.some(Boolean) && <tr className="sw-bars"><td colSpan={4}>
      {HALVES.map(([h, name], i) => <div key={h} className="sw-bar-line">
        <span className="sw-bar-half">{name}</span>
        {bars[i] ? <Bar parts={bars[i]!} label={6}/> : <span className="sw-bar-none">—</span>}
      </div>)}
    </td></tr>}
  </>;
}

export function StatsWindow(){
  useStore();
  const team = state.team || 'Team', opp = state.opp || 'Opposition';
  document.title = 'Live Tag stats · '+team+' v '+opp;
  const ss = HALVES.map(([h]) => computeStats(h));
  const toReview = ss[0].toReview;
  return <div className="lt-body stats-window">
    <div className="sw-head">
      <span className="sw-side">
        <span className="sw-team">{team}</span>
        <span className="sw-tries">{sportLogic().sideLine(ss[0], 'us')}</span>
      </span>
      <span className="sw-score">{ss[0].ourPoints} – {ss[0].oppPoints}</span>
      <span className="sw-side opp">
        <span className="sw-team">{opp}</span>
        <span className="sw-tries">{sportLogic().sideLine(ss[0], 'opp')}</span>
      </span>
      <Info tip="Every number for each half and the match, as the Report tab has them. Hover a number for how it was made. Percentages that need an outcome count reviewed events only."/>
    </div>
    {toReview > 0 && <p className="review-note">{toReview} event{toReview === 1 ? '' : 's'} still to review.</p>}
    {/* A table per section, flowing into as many columns as the window is wide enough for. */}
    <div className="sw-sections">
      {STAT_SECTIONS.map(sec => <table key={sec.title} className="sw-table">
        <thead><tr>
          <th>{sec.title}{sec.note && <span className="gh-note"> {sec.note}</span>}</th>
          {HALVES.map(([h, name]) => <th key={h}>{name}</th>)}
        </tr></thead>
        <tbody>{sec.rows.map(r => <Row key={r.key} row={r} ss={ss}/>)}</tbody>
      </table>)}
    </div>
  </div>;
}
