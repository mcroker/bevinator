/* A report on screen (the Report tab): its blocks for the view, as tiles
   (report/types.ts). Every sport's: what's in it is the report's metrics
   (report/metric.ts) and the sport's player columns. The Stats window
   draws the same report's sections side by side (StatsWindow.tsx). */

import { state } from '../state';
import { changed } from '../store';
import { computeStats } from '../stats';
import { eventLabel } from '../catalogue';
import { canSeek, seekVideo } from '../clock';
import { sportLogic } from '../sports';
import { namedPlayers, playerEvents, playerNum, playerStats, playerTag } from '../players';
import { blocksFor, columnsShown, type ShownSection } from '../report';
import { reportPeriods, period } from '../report/periods';
import { plural } from '../report/format';
import type { BarPart } from '../report/metric';
import type { Block, ReportDef } from '../report/types';
import type { Half, MatchStats } from '../types';
import { Info } from './common';

/** A metric's shares as one bar (its `bar`), each part's % in it where
    there's room (a part of at least `label` %). The Stats window's too. */
export function Bar({parts, label = 20}: {parts: BarPart[]; label?: number}){
  return <span className="sw-bar" title={parts.map(p => p.label+' '+p.pct+'%').join(' · ')}>
    {parts.filter(p => p.pct > 0).map(p => <span key={p.label} className={'sw-'+p.tone} style={{flexGrow: p.pct}}>{p.pct >= label ? p.pct+'%' : ''}</span>)}
  </span>;
}

function Stat({label, value, sub, small, bar}: {label: string; value: React.ReactNode; sub?: React.ReactNode; small?: boolean; bar?: React.ReactNode}){
  return <div className="stat"><div className="label">{label}</div><div className={'value'+(small ? ' small' : '')}>{value}</div>{bar}{sub !== undefined && <div className="sub">{sub}</div>}</div>;
}

export function Group({title, note, children}: {title: string; note?: string; children: React.ReactNode}){
  return <div className="stat-group"><div className="gh">{title}{note && <> <span className="gh-note">{note}</span></>}</div>{children}</div>;
}

function Section({sec, s}: {sec: ShownSection; s: MatchStats}){
  return <Group title={sec.title} note={sec.note}><div className="stat-grid">
    {sec.metrics.map(m => { const bar = m.bar?.(s); return <Stat key={m.key} label={m.label} value={m.value(s)} sub={m.sub?.(s)} small={m.small || m.minor} bar={bar && <Bar parts={bar}/>}/>; })}
  </div></Group>;
}

const reviewNote = (s: MatchStats) => s.toReview ? plural(s.toReview, 'event')+' still to review. Percentages count reviewed events only.' : '';

function PlayersTable({half}: {half: Half}){
  const pl = playerStats(half), cols = sportLogic().players;
  if(!pl.length) return null;
  return <Group title="Players" note="from Players">
    <table className="ptable"><tbody>
      <tr><th>Player</th>{cols.map(c => <th key={c.key}>{c.head}</th>)}</tr>
      {pl.map(p => <tr key={p.num}><td>{playerTag(p.num)}</td>{cols.map(c => <td key={c.key}>{playerNum(p, c.key)}</td>)}</tr>)}
    </tbody></table>
  </Group>;
}

/* One player: their numbers for the match and each half, then every event
   naming them (a tap plays it, against a video). */
function PlayerBlock(){
  const nums = namedPlayers();
  const num = state.reportPlayer != null && nums.includes(state.reportPlayer) ? state.reportPlayer : nums[0];
  if(num == null) return <p className="empty">No players named yet: name them in Players.</p>;
  const cols = sportLogic().players;
  const evs = playerEvents(num);
  return <>
    <div className="export-row">
      <select value={num} onChange={e => { state.reportPlayer = Number(e.target.value); changed(); }}>
        {nums.map(n => <option key={n} value={n}>{playerTag(n)}</option>)}
      </select>
    </div>
    <table className="ptable"><tbody>
      <tr><th></th>{cols.map(c => <th key={c.key}>{c.head}</th>)}</tr>
      {reportPeriods().map(p => { const l = playerStats(p.key).find(x => x.num === num);
        return l && <tr key={p.key}><td>{p.short}</td>{cols.map(c => <td key={c.key}>{playerNum(l, c.key)}</td>)}</tr>; })}
    </tbody></table>
    <Group title="Events" note={String(evs.length)}><div className="log">
      {evs.map(e => { const seek = e.videoTime != null && canSeek();
        return <div key={e.id} className="log-item"><span className={seek ? 'seekable' : undefined} onClick={seek ? () => seekVideo(e.videoTime! - 3) : undefined}>
          <span className="lt">{e.time}</span><span className="lh">H{e.half}</span><span>{eventLabel(e)}</span>
        </span></div>; })}
    </div></Group>
  </>;
}

function ViewBlock({b}: {b: Block}){
  switch(b.kind){
    case 'stats': {
      const s = computeStats(b.period ?? state.currentHalf);
      return <><p className="review-note">{reviewNote(s)}</p>{columnsShown(b.columns).flat().map(sec => <Section key={sec.title} sec={sec} s={s}/>)}</>;
    }
    case 'compare': {
      const ss = b.periods.map(h => computeStats(h));
      return <>{columnsShown(b.columns).flat().map(sec => <Group key={sec.title} title={sec.title}>
        <table className="ptable"><tbody>
          <tr><th></th>{b.periods.map(h => <th key={h}>{period(h).short}</th>)}</tr>
          {sec.metrics.map(m => <tr key={m.key}><td>{m.label}</td>{ss.map((s, i) => <td key={i}>{m.value(s)}</td>)}</tr>)}
        </tbody></table>
      </Group>)}</>;
    }
    case 'players': return <PlayersTable half={state.currentHalf}/>;
    case 'player': return <PlayerBlock/>;
    case 'summary': return state.summary.trim() ? <p>{state.summary.trim()}</p> : null;
    // The rest are on the tab already (the observations, the event log) or in the deck (the maps).
    default: return null;
  }
}

/** The report's view blocks, in a card headed with its name and the period on show. */
export function ReportView({report, tools}: {report: ReportDef; tools?: React.ReactNode}){
  const blocks = blocksFor(report, 'view');
  const byPeriod = blocks.some(b => (b.kind === 'stats' && !b.period) || b.kind === 'players');
  return <div className="card">
    <h3>{report.name}{byPeriod && <> — <span>{period(state.currentHalf).name}</span></>} <Info tip={report.tip}/>{tools}</h3>
    {blocks.map((b, i) => <ViewBlock key={i} b={b}/>)}
  </div>;
}
