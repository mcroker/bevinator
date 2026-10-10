/* The extension's pass cards, ported from content.ts's painters. They
   read `state` and the video (session/video.ts), and act through
   ext/passes.ts and the app's own modules, so they work the same docked
   on Veo's page and in a detached window. */

import { useState } from 'react';
import { state } from '../../state';
import type { TagEvent } from '../../types';
import { changed } from '../../store';
import { useStore, useVideo } from '../../ui/hooks';
import { Info, Msg, Toggle } from '../../ui/common';
import { NameInputs, Scorebar, ShareBar } from '../../ui/Top';
import { command } from '../../session/link';
import { getVideo, halvesKnown, videoNow } from '../../session/video';
import { fmtClock } from '../../clock';
import { CATALOGUE, EVENT_TYPES, eventLabel, isSuggested } from '../../catalogue';
import { removeEvent } from '../../tagging';
import { suggestionReason } from '../../infer';
import { PLAYER_TYPE_CHOICES, openPlayerEvent, playerList, playerName, playerTag, removePlayer, selectPlayerEvent, setPlayerType, setSquadFromText, squadText, toName } from '../../players';
import { currentStep, locateList, pendingStep, ruckDone, ruckList, selectMeasure, selectRuck, toLocate } from '../../measure';
import { contextAt, isExternal, markLabel, markPeriod, marksIn, removeAllMarks, removeMark, toggleMatchClock, markDead, zoneName } from '../../track';
import { isSharing } from '../../sync/sync';
import { say } from '../../flash';
import { keyFor } from '../../keys';
import {
  FULL_ONLY, PASSES, PTAGS, PTAGS_MINOR, STEP_NAMES, chooseWorkflow, halfNow, needsWhy, nudgeLabel, nudgePoss, nudgeRange, nudgeTo,
  closeNudge, openNudge, possNow, possTracked, promptFor, ptag, settleSetPiece, setView, spSet, suggestedLabel, tagAccept, toggleHideType, toggleOverlay, toggleTagNames, track,
  spWords, unconfirmed, VEO_WHY, veoAcceptAll, veoChoice, veoDecide, veoPending, type PTag,
} from '../passes';
import { PlayBar } from './PlayBar';
import { LogList, type LogRow } from './LogList';
import { TimeLayoutSelect } from '../../ui/timeLayout';

/* ---- the pass stepper ---- */

export function PassBar(){
  useStore();
  return <div className="lt-views">
    {PASSES.filter(([k]) => state.workflow === 'full' || !FULL_ONLY.includes(k)).map(([key, n, name, title]) =>
      <button key={key} data-arg={key} className={'lt-view'+(state.view === key ? ' active' : '')} title={title} onClick={() => setView(key)}>
        <b>{n}</b><span>{name}</span></button>)}
  </div>;
}

/* ---- Setup ---- */

function Check({ok, title, text, cam, children}: {ok: boolean; title: string; text: string; cam?: boolean; children?: React.ReactNode}){
  return <li className={(cam ? 'lt-cam ' : '')+(ok ? 'ok' : '')}>
    <span className="ck">{ok ? '✓' : '!'}</span><span className="ct">{title}</span><span className="cs">{text}</span>{children}
  </li>;
}

/* Phase 0: what to get right once per recording before tagging. Each row
   says whether it's done; most come from Veo. */
export function SetupCard(){
  useStore();
  useVideo();
  const v = getVideo();
  const named = !!(state.team && state.opp);
  const halves = halvesKnown(v?.halfStarts ?? []);
  const cam = v?.cam;
  const [squad, setSquad] = useState<string | null>(null);
  return <div className="card lt-details">
    <h3>Setup</h3>
    <div className="meta-inputs lt-names"><NameInputs/></div>
    <ul className="lt-check">
      <Check ok={named} title="Team names" text={named ? state.team+' v '+state.opp : 'Fill in both above'}/>
      <Check ok={halves} title="Halves" text={halves ? 'From Veo\'s Half start markers' : 'No Half start markers in Veo: pick H1 / H2 while tagging'}/>
      <Check cam ok={!!cam?.calibrated} title="Pitch calibration" text={cam?.calibrated ? 'Done' : 'Click halfway, then a 22, on the video'}>
        <button onClick={() => command('calibrate')}>Calibrate</button></Check>
      <Check cam ok={!!cam?.attack} title="H1 attack direction" text={cam?.attack ? 'Towards the camera\'s '+cam.attack : 'Not set'}>
        <button onClick={() => command('toggleAttack')}>Swap</button></Check>
      <li className="lt-chk-mode"><span className="ck">·</span><span className="ct">Workflow</span>
        <Toggle value={state.workflow} onPick={chooseWorkflow} options={[['full', 'Full'], ['reduced', 'Simplified']]}
          title="Full: Track → Tag → Review → Measure → Players. Simplified: Tag → Review."/></li>
    </ul>
    <p className="lt-vidmap-msg"><Msg k="setup"/></p>
    <div className="lt-squad">
      <div className="gh">Squad <Info tip="One player a line: shirt number, then name (e.g. 9 Sam). Players picks names from this. Shared with everyone on the match."/></div>
      <textarea rows={6} placeholder={'1 Alex\n2 Jo\n…'} spellCheck={false} value={squad ?? squadText()}
        onFocus={() => setSquad(squadText())} onChange={e => setSquad(e.target.value)}
        onBlur={() => { if(squad !== null) setSquadFromText(squad); setSquad(null); }}/>
      <div className="gh">Players asks who for <Info tip="The kinds of event Players (pass 6) plays, to type in who was involved."/></div>
      <div className="lt-ptypes">{PLAYER_TYPE_CHOICES.map(c => <label key={c.type}>
        <input type="checkbox" checked={state.playerTypes.includes(c.type)} onChange={e => setPlayerType(c.type, e.target.checked)}/> {c.name}</label>)}</div>
    </div>
    <Scorebar/>
    <ShareBar><Info left tip="Sharing lets others tag this recording at the same time. Anyone who opens it with Live Tag joins automatically."/></ShareBar>
  </div>;
}

/* ---- playback for Tag and Review ---- */

export function PassPlayback(){
  useStore();
  return <div className="card lt-passbar"><PlayBar filters/>
    <label className="lt-only-tag" title="Questions on the video (a suggestion, why the ball went dead) show while it plays; when playback would skip on (Live, Game or Queue), it stops at the end of the spell until they're answered"><input type="checkbox" checked={state.pauseAsk} onChange={() => { state.pauseAsk = !state.pauseAsk; changed(); }}/> Pause for questions</label>
  </div>;
}

/* ---- Track (pass 1) ---- */

/* Clicks go on the video itself, which keeps playing; the panel shows
   what holds now and the latest changes, to undo a slip. */
const TRACK_TIP = `Pass 1, at speed. Click where the ball is: a plain click for our ball, Shift+click for theirs, Ctrl+click for nobody's (a loose ball, a contest). That is the ball live: it starts the half if needed and restarts the clock. When the ball goes dead press ${keyFor('dead')} (or Ball dead on the video, top right); while it's dead, ${keyFor('kick')} (or Kick) marks a penalty kicked to touch or a shot at goal, so Pass 2 plays it; ${keyFor('restart')} (or Restart) is the restart kick after a conversion or penalty goal. ${keyFor('clock')} stops and starts the clock (the whistle); Half-time is beside them. ${keyFor('playPause')} plays and pauses; ${keyFor('nextItem')} jumps to Veo's next event (the scrum, lineout, try…), ${keyFor('prevItem')} back to the one before. Veo's lineouts and scrums restart play by themselves; otherwise your next click does. The zone shades on the video: blue our ball, red theirs, yellow nobody's or clock stopped, grey dead. ${keyFor('back5')} ${keyFor('on5')} skip 5 s.`;

function Nudge(){
  const n = state.nudge;
  const m = n && state.marks.find(x => x.id === n.id);
  const e = n && !m ? state.events.find(x => x.id === n.id) : undefined;
  if(!n || (!m && !e)) return null;
  const [lo, hi] = nudgeRange();
  return <div className="lt-nudge">
    <div className="lt-nudge-head"><span className="nl">{m ? markLabel(m) : eventLabel(e!)}</span><span id="ltNudgeTime">{nudgeLabel()}</span></div>
    <input type="range" id="ltNudgeRange" min={lo} max={hi} step={0.1} value={n.off} onChange={e => nudgeTo(Number(e.target.value))}/>
    <div className="lt-nudge-scale"><span>−{hi} s</span><span>original</span><span>+{hi} s</span></div>
    {/* A position: whose ball it was, too. */}
    {m?.kind === 'zone' && n.poss && <div className="lt-nudge-poss">Ball <button className={n.poss} onClick={nudgePoss} title="Swap whose ball it was">{n.poss === 'us' ? 'Ours' : 'Theirs'}</button></div>}
    <div className="lt-nudge-btns"><button onClick={() => closeNudge(false)} title={keyFor('reject')}>Cancel</button><button className="primary" onClick={() => closeNudge(true)} title={keyFor('accept')}>Save</button></div>
  </div>;
}

export function TrackCard(){
  useStore();
  useVideo();
  const [follow, setFollow] = useState(true);
  const c = contextAt(videoNow(), halfNow());
  const marks = marksIn('all').slice().sort((a, b) => a.t - b.t);
  const pending = marks.filter(veoPending).length;
  const rows: LogRow[] = marks.map(m => {
    const p = veoPending(m);
    return {
      id: m.id, t: m.t, when: 'H'+m.half+' '+m.time, label: markLabel(m),
      cls: 'k-'+m.kind+(m.id === state.nudge?.id ? ' nudging' : '')+(p ? ' unconfirmed' : ''),
      badge: p ? 'Veo' : '',
      buttons: veoChoice(m) ? <>
          {p && <button className="lt-accept" onClick={() => veoDecide([m.id], true)} title={'Accept: suggested by '+VEO_WHY+' ('+keyFor('accept')+')'}>✓</button>}
          <button onClick={() => veoDecide([m.id], false)} title={'Reject: Veo got this wrong, gone for good ('+keyFor('reject')+')'}>✕</button>
        </> : isExternal(m) ? null : <>
          <button className="lt-nudge-btn" onClick={() => openNudge(m.id)} title="Adjust the time">⇆</button>
          <button onClick={() => removeMark(m.id)} title="Remove">✕</button>
        </>,
    };
  });
  // Advantage is an event, but marked in Track, so it's listed here too.
  for(const e of state.events) if(e.type === 'advantage' && e.videoTime != null) rows.push({
    id: e.id, t: e.videoTime, when: 'H'+e.half+' '+e.time, label: eventLabel(e), cls: 'k-advantage'+(e.id === state.nudge?.id ? ' nudging' : ''),
    buttons: <>
      <button className="lt-nudge-btn" onClick={() => openNudge(e.id)} title="Adjust the time">⇆</button>
      <button onClick={() => removeEvent(e.id)} title="Remove">✕</button>
    </>,
  });
  rows.sort((a, b) => a.t - b.t);
  const deleteAll = () => {
    const n = state.marks.length;
    if(!n){ say('track', 'Nothing tracked to delete.'); return; }
    if(!confirm('Delete all '+n+' tracked changes on this match'+(isSharing() ? ', for everyone on it' : '')+'? Veo\'s own markers stay. Undo last puts them back.')) return;
    say('track', 'Deleted '+removeAllMarks()+'. Undo last puts them back.');
  };
  return <div className="card lt-track">
    <h3>Track — ball position, live / dead, clock <Info tip={TRACK_TIP}/></h3>
    <div className="lt-now">
      <span className={'lt-now-zone'+(c.poss === 'opp' ? ' theirs' : c.poss === 'us' ? ' ours' : '')}>
        {c.zone ? zoneName(c.zone)+(c.poss === 'opp' ? ' · their ball' : c.poss === 'us' ? ' · our ball' : ' · nobody\'s ball') : 'Click the ball on the video'}</span>
      <button className={'lt-tog'+(c.ball === 'dead' ? ' off' : '')} onClick={track(markDead)} title={keyFor('dead')}>{c.ball === 'live' ? 'Ball live' : 'Ball dead'}</button>
      <button className={'lt-tog'+(c.clock === 'off' ? ' off' : '')} onClick={track(toggleMatchClock)} title={keyFor('clock')}>{c.clock === 'on' ? 'Clock running' : 'Clock stopped'}</button>
    </div>
    <div className="lt-ko">
      <button data-action="trackPeriod" onClick={track(() => markPeriod('start'))} title="The start of this half">Half start</button>
      <button data-action="trackPeriod" onClick={track(() => markPeriod('end'))} title="The final whistle of this half: ball dead, clock stopped">Half end</button>
    </div>
    <PlayBar filters/>
    <p className="lt-vidmap-msg"><Msg k="track"/></p>
    <div className="lt-track-head">
      <span>Tracked so far</span>
      <label><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)}/> Follow video</label>
      <TimeLayoutSelect list="track"/>
      {pending > 0 && <button className="lt-accall" onClick={veoAcceptAll} title="Accept every Veo lineout, scrum, try and conversion still to accept">Accept all ({pending})</button>}
      <button className="lt-delall" onClick={deleteAll} title="Delete everything tracked on this match (Veo's own markers stay). Undo puts it back.">Delete all</button>
    </div>
    <Nudge/>
    <LogList rows={rows} empty="Nothing tracked yet." following={follow} timed="track"/>
  </div>;
}

/* ---- Tag (pass 2) ---- */

const PtagBtn = ({p}: {p: PTag}) =>
  <button className="tagbtn neutral" title={p.title+' ('+keyFor(p.key)+')'} onClick={() => ptag(p)}>{p.label}<span className="kb">{keyFor(p.key)}</span></button>;

function SetPieceConfirm(){
  const sp = state.sp;
  if(!sp) return <div className="lt-spconfirm"/>;
  const w = spWords(state.events.find(x => x.id === sp.id)?.type ?? 'lineout');
  const chip = (what: 'team' | 'winner', t: 'us' | 'opp', on: boolean) =>
    <button className={'lt-spchip '+t+(on ? ' on' : '')} onClick={() => spSet(what, t)}>{t === 'us' ? 'Ours' : 'Theirs'}</button>;
  return <div className="lt-spconfirm" title={sp.why}>
    <b>{w.title}</b>
    <span>{w.putIn}{chip('team', 'us', sp.team === 'us')}{chip('team', 'opp', sp.team === 'opp')}</span>
    <span>Won by{chip('winner', 'us', sp.winner === 'us')}{chip('winner', 'opp', sp.winner === 'opp')}
      {w.notDone && <button className={'lt-spchip'+(sp.winner === 'none' ? ' on' : '')} onClick={() => spSet('winner', 'none')}>Not completed</button>}</span>
    <button className="lt-spok" onClick={() => settleSetPiece(true)} title={keyFor('accept')}>✓</button>
    <button className="lt-splater" onClick={() => settleSetPiece(false)} title={keyFor('reject')+': leave it for Review'}>Later</button>
  </div>;
}

/* Pass 2 with possession known: who has the ball now, and one tap per
   event with the side worked out. */
export function PTagCard(){
  useStore();
  useVideo();
  if(!possTracked()) return null;
  const p = possNow();
  return <div className="card lt-ptag">
    <div className="lt-ptag-head"><span className={'lt-poss'+(p ? ' '+p : '')}>{p === 'opp' ? 'Their ball' : p === 'us' ? 'Our ball' : 'Ball: not known'}</span>
      <button className="lt-ptag-all" onClick={() => { state.allTags = !state.allTags; changed(); }} title="The full set of tag buttons, by tab">All buttons</button></div>
    <SetPieceConfirm/>
    <div className="lt-ptag-grid">{PTAGS.map(t => <PtagBtn key={t.id} p={t}/>)}</div>
    <div className="lt-ptag-minor">{PTAGS_MINOR.map(t => <PtagBtn key={t.id} p={t}/>)}</div>
  </div>;
}

/* Pass 2's list: what's been tagged against the video, like Track's, with
   Track's frame (half start / end, restarts, dead balls) between. */
export function TagLogCard(){
  useStore();
  const [follow, setFollow] = useState(true);
  const evs = state.events.filter(e => e.videoTime != null);
  const kickOffs = evs.filter(e => e.type === 'kickOff').map(e => e.videoTime!);
  // Veo's lineouts and scrums are events already, as is a kick-off tagged with K.
  const marks = marksIn('all').filter(m => m.kind === 'period' || (m.kind === 'ball' && m.value === 'dead')
    || (m.how && !m.id.startsWith('veo-lo-') && !m.id.startsWith('veo-sc-') && !(m.how === 'kickOff' && kickOffs.some(t => Math.abs(t - m.t) <= 2))));
  const rows: LogRow[] = [
    ...marks.map(m => ({id: m.id, t: m.t, when: 'H'+m.half+' '+m.time, label: markLabel(m),
      cls: m.kind === 'period' ? 'k-period' : m.kind === 'ball' && m.value === 'dead' ? 'k-dead' : 'k-restart',
      badge: needsWhy(m) ? 'why?' : ''})),
    ...evs.map((e: TagEvent) => {
      const u = unconfirmed(e);
      return {
        // A suggestion reads with what it suggests.
        id: e.id, t: e.videoTime!, when: 'H'+e.half+' '+e.time, label: suggestedLabel(e),
        cls: (u ? 'unconfirmed' : 'confirmed')+(e.type === 'flag' && !e.outcome ? ' k-flag' : ''),
        badge: e.auto ? 'suggested' : u ? 'to confirm' : '',
        buttons: <>
          {e.auto && <button className="lt-accept" onClick={() => tagAccept(e.id)} title={'Accept: '+suggestionReason(e)+' ('+keyFor('accept')+')'}>✓</button>}
          <button onClick={() => removeEvent(e.id)} title="Remove">✕</button>
        </>,
      };
    }),
  ].sort((a, b) => a.t - b.t);
  return <div className="card lt-taglog">
    <div className="lt-track-head">
      <span>Tagged so far <Info tip="Tap a row to play from it. Dashed rows were worked out by Live Tag (from Track, or a goal kick after a try) and still want confirming: ✓ takes a suggestion, the rest are answered in Review."/></span>
      <label><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)}/> Follow video</label>
      <TimeLayoutSelect list="tag"/>
    </div>
    <LogList rows={rows} empty="Nothing tagged against the video yet." following={follow} timed="tag"/>
  </div>;
}

/* ---- Locate (pass 4), Rucks (5), Players (6) ---- */

/* A row of a pass's queue: a tap picks it rather than seeking. */
const queueRow = (e: TagEvent, todo: boolean, onPick: () => void, more?: Partial<LogRow>): LogRow =>
  ({id: e.id, t: e.videoTime!, when: 'H'+e.half+' '+e.time, label: eventLabel(e), open: e.id === state.measureId, todo, onPick, ...more});

export function MeasureCard(){
  useStore();
  const cur = currentStep();
  const list = locateList();
  return <div className="card lt-measure">
    <h3>Locate — penalties, kicks, goal kicks, restarts <Info tip={`Each one plays from just before. The prompt on the video says what to click: where our penalty was given (then what we chose), where a kick was taken and where it landed, where a goal kick was taken (then made or missed), where a restart landed. The next one follows. ${keyFor('reject')} skips; ${keyFor('playPause')} pauses, ${keyFor('back5')} ${keyFor('on5')} skip 5 s, ${keyFor('prevItem')} ${keyFor('nextItem')} the previous / next still to place.`}/></h3>
    <div className="lt-now"><span className="lt-now-zone">{cur ? promptFor(cur.e, cur.step)+' · '+eventLabel(cur.e) : toLocate().length+' to place · pick one'}</span></div>
    <PlayBar filters/>
    <p className="lt-vidmap-msg"><Msg k="meas"/></p>
    <LogList className="lt-meas-list" empty="Nothing to place yet: our penalties, kicks from hand, goal kicks and restarts tagged against the video show here."
      rows={list.map(e => {
        const step = pendingStep(e);
        return queueRow(e, !!step, () => { selectMeasure(e.id); say('meas', ''); }, {badge: step ? STEP_NAMES[step] : ''});
      })}/>
  </div>;
}

export function RucksCard(){
  useStore();
  const list = ruckList();
  const open = list.find(e => e.id === state.measureId);
  return <div className="card lt-rucks">
    <h3>Ruck speed <Info tip={`A ruck may follow any tackle, so each tackle made plays from a second before it. Press ${keyFor('ballOut')} when the ball comes out of the ruck, or ${keyFor('noRuck')} if there was no ruck; the next tackle follows. Shift+${keyFor('ballOut')} first if the ruck formed well after the tackle. ${keyFor('playPause')} pauses, ${keyFor('back5')} ${keyFor('on5')} skip 5 s, ${keyFor('prevItem')} ${keyFor('nextItem')} the previous / next still to time.`}/></h3>
    <div className="lt-now"><span className="lt-now-zone">{open ? keyFor('ballOut')+' ball out · '+keyFor('noRuck')+' no ruck · '+eventLabel(open) : list.filter(e => !ruckDone(e)).length+' to do · pick one'}</span></div>
    <PlayBar filters/>
    <p className="lt-vidmap-msg"><Msg k="ruck"/></p>
    <LogList className="lt-meas-list" empty="No tackles tagged against the video yet."
      rows={list.map(e => queueRow(e, !ruckDone(e), () => { selectRuck(e.id); say('ruck', ''); },
        {buttons: <button onClick={() => removeEvent(e.id)} title="Remove">✕</button>}))}/>
  </div>;
}

export function PlayersCard(){
  useStore();
  const open = openPlayerEvent();
  const list = playerList();
  const q = state.playerQuery;
  return <div className="card lt-players">
    <h3>Players <Info tip={`Each event of the kinds chosen in Setup plays from just before. Type the shirt number and press ${keyFor('accept')} (another number adds a second player). ${keyFor('accept')} with nothing typed moves on; ${keyFor('reject')} skips. ${keyFor('playPause')} pauses, ${keyFor('back5')} ${keyFor('on5')} skip 5 s, ${keyFor('prevItem')} ${keyFor('nextItem')} the previous / next still to name.`}/></h3>
    <div className="lt-now"><span className="lt-now-zone">{open ? 'Who? · '+eventLabel(open) : toName().length+' to name · pick one'}</span>
      <span className="lt-query">{q ? '#'+q+(playerName(Number(q)) ? ' '+playerName(Number(q)) : '') : ''}</span></div>
    <PlayBar filters/>
    <p className="lt-vidmap-msg"><Msg k="players"/></p>
    <LogList className="lt-meas-list" empty="Nothing to name yet: events of the kinds chosen in Setup show here."
      rows={list.map(e => queueRow(e, !e.players?.length, () => { selectPlayerEvent(e.id); say('players', ''); },
        {buttons: (e.players ?? []).map(p => <button key={p.num} className="lt-pchip" title="Remove" onClick={() => removePlayer(e.id, p.num)}>{playerTag(p.num)} ✕</button>)}))}/>
  </div>;
}

/* ---- the video's layers, on every view ---- */

/* What's drawn over the video, the same on every pass. Event names can
   be thinned out by type, from those tagged against the video. */
export function VideoOverlay(){
  useStore();
  useVideo();
  const cam = getVideo()?.cam;
  const types = state.tagNames ? EVENT_TYPES.filter(t => state.events.some(e => e.type === t && e.videoTime != null && !isSuggested(e))) : [];
  return <div className="lt-layers">
    <div className="lt-layers-row">
      <label title="Z · Shades the ball's zone on the video, from Track: blue our ball, red theirs, yellow nobody's; BALL DEAD / CLOCK OFF over the picture">
        <input type="checkbox" checked={state.overlay} onChange={toggleOverlay}/> Position &amp; possession <kbd>Z</kbd></label>
      <label title="Puts each event's name over the picture as the video reaches it, where BALL DEAD shows">
        <input type="checkbox" checked={state.tagNames} onChange={toggleTagNames}/> Event names</label>
      {cam && <label title="V · Draws the pitch lines over the paused video, to check the calibration">
        <input type="checkbox" checked={cam.lines} onChange={() => command('toggleLines')}/> Lines <kbd>V</kbd></label>}
    </div>
    {types.length > 0 && <div className="lt-layers-types">
      {types.map(t => <button key={t} className={'lt-ltype'+(state.hideTypes.includes(t) ? ' off' : '')}
        title={(state.hideTypes.includes(t) ? 'Show ' : 'Hide ')+CATALOGUE[t].name+' over the video'} onClick={() => toggleHideType(t)}>{CATALOGUE[t].name}</button>)}
    </div>}
  </div>;
}

/* ---- maps on the video, and Veo's own events ---- */

/* Above the map tools, once Veo's camera data has loaded. */
export function VideoMapBar(){
  useVideo();
  const cam = getVideo()?.cam;
  if(!cam) return null;
  return <div className="lt-vidmap" style={{display: 'block'}}>
    <div className="lt-vidmap-btns">
      <button className={cam.place ? 'active' : ''} onClick={() => command('togglePlace')}>Place on video</button>
      <button className={cam.calibrating ? 'active' : ''} onClick={() => command('calibrate')}>Calibrate</button>
      <Info left tip={cam.calibrated ? 'Calibrated. Pause the video and click where it happened, using the tool picked below.'
        : 'Not calibrated yet: across the pitch is right, but along it can be a few metres out. Calibrate once per match.'}/>
      <button className={cam.attack === null ? 'needed' : ''} onClick={() => command('toggleAttack')}
        title="Which end we attack in the first half, as the camera sees it. Maps are drawn with our attack going up.">H1 attack {cam.attack === null ? '?' : cam.attack === 'left' ? '←' : '→'}</button>
    </div>
    <p className="lt-vidmap-msg"><Msg k="vid"/></p>
  </div>;
}

/* Veo's own detected events: a jump list, small, at the bottom. */
export function VeoEvents(){
  useVideo();
  const markers = getVideo()?.markers ?? [];
  return <details className="card veo-events">
    <summary>Veo events <span className="ve-count">{markers.length ? '· '+markers.length : ''}</span> <Info tip="Detected by Veo. Tap one to watch from just before it, then tag what happened."/></summary>
    <div className="ve-list">{markers.length ? markers.map((m, i) =>
      <button key={i} className="ve" onClick={() => command('seek', Math.max(0, m.seconds - 5))}><span className="lt">{fmtClock(m.seconds)}</span>{m.label}</button>)
      : <div className="empty">No Veo events on this recording yet.</div>}</div>
  </details>;
}

