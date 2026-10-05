/* Stats & Export: the numbers (stats.ts), the drafted observations, the
   event log, and the deck, match file and text exports. */

import { useRef } from 'react';
import { state } from '../state';
import type { Observations } from '../types';
import { useStore } from './hooks';
import { Info, Msg, SharedInput } from './common';
import { computeStats } from '../stats';
import { KICK_OUTCOMES } from '../constants';
import { eventLabel, needsReview, optionName } from '../catalogue';
import { canSeek, fmtClock, seekVideo } from '../clock';
import { trackStats } from '../track';
import { playerStats, playerTag } from '../players';
import { onObsEdit, regenerateObservations } from '../observations';
import { exportDeck } from '../deck';
import { openMatchFile, saveMatchFile } from '../persistence';
import { copyExport, downloadExport } from '../textExport';
import { removeEvent } from '../tagging';

function Stat({label, value, sub, small}: {label: string; value: React.ReactNode; sub?: React.ReactNode; small?: boolean}){
  return <div className="stat"><div className="label">{label}</div><div className={'value'+(small ? ' small' : '')}>{value}</div>{sub !== undefined && <div className="sub">{sub}</div>}</div>;
}

function Group({title, note, children}: {title: string; note?: string; children: React.ReactNode}){
  return <div className="stat-group"><div className="gh">{title}{note && <> <span className="gh-note">{note}</span></>}</div>{children}</div>;
}

const halfLabel = () => state.currentHalf === 'all' ? 'Full Match' : 'H'+state.currentHalf;

function LiveStats(){
  const s = computeStats(state.currentHalf);
  const f = trackStats(state.currentHalf);
  const ms = s.measured;
  const pl = playerStats(state.currentHalf);
  const signed = (m: number) => (m >= 0 ? '+' : '')+m.toFixed(1)+' m';
  const choices = Object.entries(s.penChoices);
  const zones = Object.entries(s.lineoutByZone);
  return <div className="card">
    <h3>Live Stats — <span>{halfLabel()}</span></h3>
    <p className="review-note">{s.toReview ? s.toReview+' event'+(s.toReview === 1 ? '' : 's')+' still to review. Percentages count reviewed events only.' : ''}</p>

    <Group title="Defence"><div className="stat-grid">
      <Stat label="Tackle Success" value={s.tacklePct !== null ? s.tacklePct+'%' : '—'} sub={s.tackleTotal ? s.tackleMade+'/'+s.tackleTotal+' made' : s.tackleAttempts ? 'tackles still to review' : 'no tackles logged'}/>
      <Stat label="Opposition PAPDA" value={s.papda !== null ? s.papda : '—'} sub={s.tackleAttempts ? s.oppPass+' passes / '+s.tackleAttempts+' tackle attempts' : 'no tackle attempts'}/>
      <Stat label="Penalties Conceded" value={s.penalties} sub={[
        ...Object.entries(s.penaltyReasons).sort((a, b) => b[1] - a[1]).map(([k, n]) => n+' '+optionName('penalty', 'reason', k).toLowerCase()),
        ...(s.freeKicks ? [s.freeKicks+' free kick'+(s.freeKicks === 1 ? '' : 's')] : []),
        ...(s.penaltiesWon ? [s.penaltiesWon+' won'] : []),
      ].join(', ')}/>
      <Stat label="Turnovers Won/Lost" value={s.turnoverWon+'/'+s.turnoverLost}/>
      <Stat label="Opposition Carries" value={s.oppCarries} sub={s.oppCarries ? s.gainlineConceded+' past the gainline, '+s.oppNoGainline+' stopped' : 'no opposition carries logged'}/>
      <Stat label="Gainline Conceded" value={s.gainlineConcededPct !== null ? s.gainlineConcededPct+'%' : '—'} sub={s.oppCarries ? s.gainlineConceded+' of '+s.oppCarries+' opposition carries' : 'no opposition carries logged'}/>
      <Stat label="Opposition Line Breaks" value={s.oppLineBreak} sub={s.oppLineBreakPct !== null ? s.oppLineBreakPct+'% of opposition carries' : 'no opposition carries logged'}/>
      <Stat label="Opposition 22m Entries" value={s.oppEntries} sub={s.oppPointsPer22 !== null ? s.oppPointsPer22+' pts conceded per entry' : 'no opposition entries'}/>
    </div></Group>

    <Group title="Attack"><div className="stat-grid">
      <Stat label="Gainline Success" value={s.gainlinePct+'%'} sub={s.carries ? s.gainlineMade+' of '+s.carries+' carries' : 'no carries logged'}/>
      <Stat label="Carries" value={s.carries}/>
      <Stat label="Line Break %" value={s.lineBreakPct !== null ? s.lineBreakPct+'%' : '—'} sub={s.carries ? s.lineBreaks+' of '+s.carries+' carries' : 'no carries logged'}/>
      <Stat label="Handling Errors" value={s.handlingErrors} sub={s.handlingPer100 !== null ? s.handlingPer100+' per 100 carries' : 'no carries logged'}/>
      <Stat label="22m Entries" value={s.entries} sub={s.entriesSplit || 'no entries yet'}/>
      <Stat label="Points per 22m Entry" value={s.pointsPer22 !== null ? s.pointsPer22 : '—'} sub={s.entries ? s.ourPoints+' pts / '+s.entries+' entries' : 'no 22m entries'}/>
      <Stat label="Team PAPDA" value={s.ourPapda !== null ? s.ourPapda : '—'} sub={s.oppTackleAttempt ? s.ourPass+' team passes / '+s.oppTackleAttempt+' opp tackle attempts' : 'no opp tackle attempts'}/>
    </div></Group>

    <Group title="Set Piece"><div className="stat-grid">
      <Stat label="Lineouts Won/Lost" value={s.lineoutWon+'/'+s.lineoutLost} sub={s.lineoutSteals ? 'including '+s.lineoutSteals+' stolen on their throw' : 'including steals'}/>
      <Stat label="Our Lineouts by Zone (won/lost)" small value={zones.length ? zones.map(([z, n]) => optionName('lineout', 'zone', z)+' '+n.won+'/'+n.lost).join(' · ') : '—'}/>
      <Stat label="Scrums Won/Lost" value={s.scrumWon+'/'+s.scrumLost} sub={s.scrumAgainstHead+' won against head'}/>
    </div></Group>

    <Group title="Kicking">
      <div className="stat-grid">
        <Stat label="KPAO %" value={s.kickAdvantage !== null ? s.kickAdvantage+'%' : '—'} sub={s.kicksTotal ? s.kicksWithAdvantage+' of '+s.kicksTotal+' kicks from hand with positive outcome' : s.kicksTagged ? 'kicks still to review' : 'no kicks tagged yet'}/>
        <Stat label="Kicks from Hand" value={s.kicksTagged}/>
      </div>
      <div className="stat-grid" style={{marginTop: 9}}>
        {KICK_OUTCOMES.map(o => { const c = s.kickOutcomes[o.key] || 0; return <Stat key={o.key} label={o.name} value={c}
          sub={s.kicksTotal ? Math.round((c / s.kicksTotal) * 100)+'% of kicks from hand' : 'no kicks tagged yet'}/>; })}
      </div>
    </Group>

    <Group title="Match Flow" note="from Track"><div className="stat-grid">
      <Stat label="Ball in Play" value={f.tracked && f.total ? fmtClock(f.live) : '—'} sub={f.tracked && f.total ? f.livePct+'% of '+fmtClock(f.total)+' tracked' : 'mark the ball live / dead in Track'}/>
      <Stat label="Possession" value={f.possPct !== null ? f.possPct+'%' : '—'} sub="our share of ball-in-play time"/>
      <Stat label="Territory" value={f.territoryPct !== null ? f.territoryPct+'%' : '—'} sub="ball-in-play time in their half"/>
      <Stat label="22m Entries (tracked)" value={f.tracked ? f.entries+' / '+f.oppEntries : '—'} sub="ours / theirs, from the ball's position"/>
    </div></Group>

    <Group title="Distance & Ruck Speed" note="from Measure"><div className="stat-grid">
      <Stat label="Carry Distance" value={ms.carries ? Math.round(ms.carryGainTotal)+' m' : '—'} sub={ms.carries ? signed(ms.carryGainAvg!)+' per carry, '+ms.carries+' carries measured' : 'measure carries in Measure'}/>
      <Stat label="Kick Distance" value={ms.kickLengthAvg !== null ? Math.round(ms.kickLengthAvg)+' m' : '—'} sub={ms.kicks ? 'average length; '+signed(ms.kickGainAvg!)+' territory each, '+Math.round(ms.kickGainTotal)+' m in all ('+ms.kicks+' kicks)' : 'measure kicks in Measure'}/>
      <Stat label="Kick Target" value={ms.outside15Pct !== null ? ms.outside15Pct+'% wide' : '—'} sub={ms.kicks ? ms.outside15+' landed outside the 15s, '+ms.inside15+' inside' : 'where measured kicks landed'}/>
      <Stat label="Ruck Speed" value={ms.ruckAvg !== null ? ms.ruckAvg.toFixed(1)+' s' : '—'} sub={ms.rucks ? ms.ruckQuickPct+'% inside 3 s, '+ms.rucks+' of our rucks timed' : 'time our rucks in Measure'}/>
    </div></Group>

    {pl.length > 0 && <Group title="Players" note="from Players">
      <table className="ptable"><tbody>
        <tr><th>Player</th><th>Tackles</th><th>Missed</th><th>Carries</th><th>Kicks</th><th>Breaks</th><th>T/O won</th><th>Errors</th></tr>
        {pl.map(p => <tr key={p.num}><td>{playerTag(p.num)}</td><td>{p.tackles}</td><td>{p.missed}</td><td>{p.carries}</td><td>{p.kicks}</td><td>{p.lineBreaks}</td><td>{p.turnovers}</td><td>{p.errors}</td></tr>)}
      </tbody></table>
    </Group>}

    <Group title="Scoring"><div className="stat-grid">
      <Stat label="Team Points" value={s.ourPoints} sub={s.ourTry+'T '+s.ourConv+'C '+s.ourPen+'P'}/>
      <Stat label="Opposition Points" value={s.oppPoints} sub={s.oppTry+'T '+s.oppConv+'C '+s.oppPen+'P'}/>
      <Stat label="Goal Kicking" value={s.goalPct !== null ? s.goalPct+'%' : '—'} sub={s.goalsTried ? s.goalsMade+' of '+s.goalsTried+' made' : 'goal kicks placed in Locate'}/>
      <Stat label="Our Penalties Taken As" small value={choices.length ? choices.sort((a, b) => b[1] - a[1]).map(([k, n]) => n+' '+optionName('penalty', 'option', k).toLowerCase()).join(' · ') : '—'}/>
    </div></Group>
  </div>;
}

const OBS: [keyof Observations, string][] = [['defence', 'Defence'], ['attack', 'Attack'], ['setpiece', 'Set Piece'], ['kicking', 'Kicking from Hand']];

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

export function StatsPanel({active, onEdit}: {active: boolean; onEdit: (id: string) => void}){
  useStore();
  return <div className={'panel'+(active ? ' active' : '')} id="panel-stats">
    {active && <>
      <LiveStats/>
      <ObservationsCard/>
      <EventLog onEdit={onEdit}/>
      <Exports/>
    </>}
  </div>;
}
