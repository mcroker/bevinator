/* The extension's pass cards, ported from content.ts's painters. They
   read `state` and the video (session/video.ts), and act through
   ext/passes.ts and the app's own modules, so they work the same docked
   on Veo's page and in a detached window. */

import { useState, type ReactNode } from 'react';
import { state, type MsgKey, type View } from '../../state';
import type { TagEvent, TrackMark } from '../../types';
import { changed } from '../../store';
import { useStore, useVideo } from '../../ui/hooks';
import { Info, Msg, Toggle } from '../../ui/common';
import { NameInputs, Scorebar } from '../../ui/Top';
import { ClubBar } from './Club';
import { MatchCardBox } from '../../ui/MatchCard';
import { command } from '../../session/link';
import { getVideo, halfOf, halvesKnown, videoLabelAt, videoNow } from '../../session/video';
import { passProgress, type Progress } from '../play';
import { fmtClock, fmtDate } from '../../clock';
import { CATALOGUE, EVENT_TYPES, STOPPAGE_KEYS, eventLabel, isSuggested } from '../../catalogue';
import { stageTodo } from '../../fields';
import { removeEvent, resetMatch, setDate, setTime } from '../../tagging';
import { suggestionReason } from '../../engines';
import { PLAYER_TYPE_CHOICES, playerTag, removePlayer, setPlayerType, setSquadFromText, squadText } from '../../players';
import { STOPPAGES, isExternal, markLabel, removeAllMarks, removeMark } from '../../track';
import { isSharing } from '../../sync/sync';
import { say } from '../../flash';
import { keyFor } from '../../keys';
import {
  PASS_DEFS, passesShown, chooseWorkflow, needsWhy, nudgeLabel, nudgePoss, nudgeRange, nudgeTo,
  closeNudge, openNudge, setView, suggestedLabel, tagAccept, toggleHideType, toggleOverlay, toggleTagNames,
  unconfirmed, VEO_WHY, confirmAcceptAll, confirmPending, veoChoice, veoConfirm, veoPending,
  isMark,
  askedOn, passName, halfWhistles, halvesMissing, markWhistle, veoShift, itemNav, openItem, veoName, toggleListSide,
  passDone,
} from '../passes';
import { PlaybackOptions } from './PlayBar';
import { listOf } from '../../listFilter';
import type { LogRow } from '../../ui/LogList';
import { PassCard } from '../../ui/PassCard';
import { DiscreteBox, ItemCard } from '../../ui/ItemCard';
import { ListFilter, ListTools, MatchList, type Source } from '../../ui/MatchList';
import { DetailsActions, REVIEW_TIP, detailsDecorate, useFollow } from '../../ui/Review';
import { MapsPanel } from '../../ui/Maps';
import { AddEvent, TagPad } from './AddPad';
import { closeWindow } from '../../windows';

/* ---- the pass stepper ---- */

/* Each pass's button, with bars along its foot for how far that pass has
   played the video (play.ts passProgress): yours solid, and faint behind
   it the furthest anyone on the match has got. */
export function PassBar(){
  useStore();
  const vid = getVideo(), starts = vid?.halfStarts ?? [];
  const where = (p: Progress) => (starts.length && p.t < starts[0] ? 'before kick-off'
    : videoLabelAt(p.t, starts)+(halvesKnown(starts) ? ' in H'+halfOf(p.t, starts) : ''))+' · '+pct(p)+'%';
  const pct = (p: Progress) => Math.round(p.share * 100);
  return <div className="lt-views">
    {passesShown().map(v => { const d = PASS_DEFS[v], p = passProgress(v, vid?.duration ?? 0);
      const ahead = p?.all && p.all.t > (p.mine?.t ?? -1);
      // Done (nothing left to do): the line goes green, and full, as the rest needs no playing.
      const done = !!p?.mine && passDone(v, p.mine.share);
      const tip = !p ? '' : '\nYou: '+(p.mine ? where(p.mine) : 'not started')
        +(ahead ? '\nFurthest: '+where(p.all!)+' ('+p.who+')' : '');
      return <button key={v} data-arg={v} data-usage={'view-'+v} className={'lt-view'+(state.view === v ? ' active' : '')} title={d.title+tip} onClick={() => setView(v)}>
        <b>{d.n}</b><span>{d.name}</span>
        {ahead && !done && <i className="lt-prog all" style={{width: pct(p.all!)+'%'}}/>}
        {p?.mine && <i className={'lt-prog'+(done ? ' done' : '')} style={{width: (done ? 100 : pct(p.mine))+'%'}}/>}</button>; })}
  </div>;
}

/* ---- Setup ---- */

function Check({ok, title, text, children}: {ok: boolean; title: string; text: string; children?: React.ReactNode}){
  return <li className={ok ? 'ok' : ''}>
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
  const cam = v?.cam, noCam = !!v?.noCam;
  const [squad, setSquad] = useState<string | null>(null);
  return <div className="card lt-details">
    <h3>Setup</h3>
    <AddEvent view="setup"/>
    <div className="meta-inputs lt-names"><NameInputs/></div>
    <ul className="lt-check">
      <Check ok={named} title="Team names" text={named ? state.team+' v '+state.opp : 'Fill in both above'}/>
      <Check ok={halves} title="Halves" text={halves ? 'From the Half start markers' : 'Veo hasn\'t marked both half starts: mark them at the head of Confirm'}/>
      <Check ok={!!state.date} title="Date" text={state.date ? fmtDate(state.date)+(state.time ? ', kick-off '+state.time : '') : 'Not set'}>
        <input type="date" className="lt-date" value={state.date} onChange={e => setDate(e.target.value)} title="The match's date. Taken from the recording at the first half's start; change it if it's wrong."/>
        <input type="time" className="lt-date" value={state.time} onChange={e => setTime(e.target.value)} title="Kick-off. Taken from when the recording started plus the first half's start; change it if it's wrong."/></Check>
      <li className="lt-chk-video"><button className={'lt-setup-video'+(cam?.calibrating ? ' active' : cam && (!cam.calibrated || !cam.attack) ? ' needed' : '')} disabled={!cam} onClick={() => command('calibrate')}>
        {cam?.calibrating ? 'Close video setup' : 'Setup video'}</button>
        <Info tip="Steps through the video: shows a view of halfway (near and far side), each 22 and the near touchline for you to click on, then asks which way we attack. Each click is a marker you can drag, or clear, later; open it again any time."/></li>
      <Check ok={!!cam?.calibrated} title="Pitch calibration" text={cam?.calibrated ? 'Done'+(cam.points ? ' · '+cam.points+' of 5 points' : '') : cam ? 'Setup video: halfway, a 22, the touchline' : noCam ? 'Not available: Veo gives no camera data for this recording' : 'Waiting for Veo\'s camera data…'}/>
      <Check ok={!!cam?.attack} title="H1 attack direction" text={cam?.attack ? 'Towards the camera\'s '+cam.attack : cam ? 'Not set' : 'Needs Veo\'s camera data'}>
        <button disabled={!cam} onClick={() => command('toggleAttack')}>Swap</button></Check>
      <li className="lt-chk-mode"><span className="ck">·</span><span className="ct">Workflow</span>
        <Toggle value={state.workflow} onPick={chooseWorkflow} options={[['full', 'Full'], ['reduced', 'Simplified']]}
          title="Full: Confirm → Trace → Tag → Details → Timing → Players. Simplified: Tag → Details."/></li>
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
    <MatchCardBox/>
    <Scorebar/>
    <ClubBar/>
    <div className="lt-reset"><button className="lt-delall" onClick={reset}>Reset match…</button>
      <Info tip="Deletes everything tagged, tracked, answered and drawn on this match, and takes back every Veo marker accepted, rejected or moved, so it's back to Veo's suggestions. Team names, calibration, attack, squad and workflow stay. Can't be undone."/>
      <button className="lt-delall" onClick={deleteTracked}>Delete Trace's marks…</button>
      <Info tip="Deletes everything Trace recorded on this match (positions, dead balls, clock, restarts, half marks of its own); events and Veo's own markers stay. Undo last puts them back."/></div>
  </div>;
}

/* Trace's marks only, all of them: confirmed first, undoable. */
function deleteTracked(){
  const n = state.marks.length;
  if(!n){ say('setup', 'Nothing tracked to delete.'); return; }
  if(!confirm('Delete all '+n+' tracked changes on this match'+(isSharing() ? ', for everyone on it' : '')+'? Events and Veo\'s own markers stay. Undo last puts them back.')) return;
  say('setup', 'Deleted '+removeAllMarks()+'. Undo last puts them back.');
}

/* Back to Veo's suggestions: confirmed first, as it can't be undone. */
function reset(){
  const n = state.events.filter(e => !isSuggested(e) || !e.auto).length + state.marks.length;
  if(!confirm('Reset this match'+(isSharing() ? ' for everyone on it' : '')+'? '+n+' tags and tracked changes, every answer and every map drawing are deleted, and Veo\'s markers go back to being suggestions. This can\'t be undone.')) return;
  resetMatch();
  say('setup', 'Match reset: just Veo\'s suggestions now.');
}

/* ---- Confirm (pass 1) ---- */

/* Every set piece and score one at a time, from Veo or tagged by hand:
   the open one is a box above the list with what Confirm asks of it (the
   shared event box: a set piece's put-in, winner and place, a try's
   scorer, a conversion's kicker and result), ‹ Prev / Next › to step,
   Reject / Accept and move to next. The video reaching one opens it.
   Veo's half starts and ends are its own rows. */
const CONFIRM_TIP = `Pass 1: every set piece and score, before anything else, whether Veo suggested it (dashed) or it was tagged. The box at the top is the open one; ‹ Prev / Next › (or ${keyFor('prevItem')} ${keyFor('nextItem')}) step through them, each playing from just before, and the one the video reaches opens by itself. A lineout or scrum: pick whose throw or feed it was and who won it, then Accept (${keyFor('accept')}); with where it was still to give, Accept asks for a click on the video (Later, or ${keyFor('reject')}, leaves that for Details). A try: who scored it; a conversion: who kicked it and whether it went over. Reject (${keyFor('reject')}) drops one Veo suggested, for good. Veo's half start and end: Accept or Reject, and Set to video time if Veo has it late. A set piece's winner is who has the ball afterwards in Trace, until your next click. ${keyFor('playPause')} plays and pauses.`;

/* ---- Check (pass 3) ---- */

/* What Trace gave, one at a time: the open item in the box (a dead ball
   and why, or a turnover, 22m entry or knock-on made from Trace's clicks,
   with what the catalogue asks of it), every one in the list. */
const CHECK_TIP = `Pass 3, after Trace: what it gave, one at a time. A dead ball: why it went dead. What fits how play restarted, and by whom, comes first (the likeliest lit), then every other reason; 1–9 pick in that order, or Tag's letter for the same thing (${STOPPAGE_KEYS.filter(r => STOPPAGES[r].key).map(r => (STOPPAGES[r].chip ?? STOPPAGES[r].name)+' '+keyFor(STOPPAGES[r].key!)).join(', ')}); ${keyFor('accept')} takes the guess, lit; ${keyFor('reject')} leaves it for now. A turnover, 22m entry or knock-on Live Tag worked out from Trace's clicks: answer what's marked needed, then Accept (${keyFor('accept')}) or Reject (${keyFor('reject')}). Each plays from just before and stops; Accept goes on to the next still to do.`;

const TIMING_TIP = `A ruck may follow any tackle, so each tackle made plays from a second before it to 8 s after, then pauses. Press ${keyFor('ballOut')} when the ball comes out of the ruck, or ${keyFor('noRuck')} if there was no ruck; the next tackle follows. Shift+${keyFor('ballOut')} first if the ruck formed well after the tackle. ${keyFor('playPause')} plays on, ${keyFor('back5')} ${keyFor('on5')} skip 5 s, ‹ Prev / Next › (${keyFor('prevItem')} ${keyFor('nextItem')}) the previous / next still to time.`;

const PLAYERS_TIP = `Each event of the kinds chosen in Setup plays from 2 s before to 4 s after, then pauses. Type the shirt number and press ${keyFor('accept')} (another number adds a second player). ${keyFor('accept')} with nothing typed moves on; ${keyFor('reject')} skips. ${keyFor('playPause')} plays on, ${keyFor('back5')} ${keyFor('on5')} skip 5 s, ‹ Prev / Next › (${keyFor('prevItem')} ${keyFor('nextItem')}) the previous / next still to name.`;

/* ---- the discrete passes: one card ----
   Confirm, Check, Details, Timing and Players are one card (DiscreteCard):
   the open item's box and Add event (the tag pad in a pop-up: Tag's
   buttons, the pass's own types big, `bigTags`); the list is the panel's,
   beside it or in a window (`ListPane`). What differs is a row of DISCRETE_UI:
   what the list adds to its own rows, and the words. The box is one
   card for every row (ItemCard). What each pass does, and
   what's still to do on it, is its definition (passes.ts PASS_DEFS) and
   its stage (fields.ts). */

type Item = TagEvent | TrackMark;
export type DiscreteView = 'confirm' | 'check' | 'review' | 'rucks' | 'players';

/* What the list shows of an event that isn't the pass's own: dashed while
   a suggestion, marked while this stage still wants something of it. */
const sharedRow = (view: View) => (x: Source): Partial<LogRow> => isMark(x) ? {} : {
  label: suggestedLabel(x), cls: 'rv-ev'+(x.auto ? ' unconfirmed' : ''),
  badge: x.auto ? 'suggested' : stageTodo(x, PASS_DEFS[view].discrete!.stage) ? 'to do' : '',
};

/* ---- Confirm's list: Veo's half starts and ends ---- */

function confirmRow(x: Source): Partial<LogRow> {
  const m = x as TrackMark, p = veoPending(m);
  return {label: veoName(m)+(m.veoT != null ? ' · moved '+veoShift(m.veoT, m.t) : ''),
    cls: 'k-'+m.kind+(p ? ' unconfirmed' : ''), badge: p ? 'Veo' : '',
    buttons: <>
      {p && <button className="lt-accept" onClick={() => veoConfirm([m], true)} title={'Accept: '+VEO_WHY}>✓</button>}
      <button onClick={() => veoConfirm([m], false)} title="Reject: Veo got this wrong, gone for good">✕</button>
    </>};
}

function ConfirmActions(){
  const pending = confirmPending();
  return pending > 0 ? <button className="lt-accall" onClick={confirmAcceptAll} title="Accept every suggestion still to confirm, as suggested, and Veo's half markers">Accept all ({pending})</button> : null;
}

/* ---- Players' list: who's named on each ---- */

const playerChips = (e: TagEvent) => (e.players ?? []).map(p =>
  <button key={p.num} className="lt-pchip" title="Remove" onClick={() => removePlayer(e.id, p.num)}>{playerTag(p.num)} ✕</button>);

/* ---- Details: Review's own card (ui/Review.tsx); its maps are the Map window ---- */

/** Details follows the video while it's on show (Review's `useFollow`). */
function Follow(){ useFollow(); return null; }

/** The maps (a window of their own, Windows ▾): those drawn from the
    events Details places, and your own, with placing on the video. */
export function MapWindow(){
  useStore();
  return <div className="lt-body lt-win lt-map-window"><div className="app veo-mode">
    <MapsPanel active><VideoMapBar/></MapsPanel>
  </div></div>;
}

type DiscreteUi = {
  className: string; tip: string;
  /** What the pass is for, in its title once there's nothing in it. */
  what: string;
  /** What the list adds to the pass's own rows. */
  own?: () => (x: Source) => Partial<LogRow>;
  /** At the head of the card, above the box. */
  Head?: () => ReactNode;
  /** In the list's head, and above it. */
  Actions?: () => ReactNode;
  Above?: () => ReactNode;
  /** Follows the video while on show (Details: Review's useFollow). */
  follow?: boolean;
  msg?: MsgKey;
  listTitle: string; empty: string;
};

const DISCRETE_UI: Record<DiscreteView, DiscreteUi> = {
  confirm: {className: 'lt-confirm', tip: CONFIRM_TIP, what: 'no set pieces or scores yet', own: () => confirmRow, Actions: ConfirmActions, msg: 'confirm', Head: HalvesHead,
    listTitle: 'Set pieces and scores', empty: 'Lineouts, scrums, tries and conversions show here: Veo\'s once it has drawn its markers, and any tagged.'},
  check: {className: 'lt-checkpass', tip: CHECK_TIP, what: 'what Trace gave', own: () => x => ({badge: needsWhy(x as TrackMark) ? 'why?' : ''}),
    listTitle: 'From Trace', empty: 'Nothing from Trace yet: its dead balls, and the turnovers and 22m entries worked out from its clicks, show here.'},
  review: {className: 'review', tip: REVIEW_TIP, what: 'nothing tagged yet', own: detailsDecorate,
    Above: DetailsActions, follow: true, listTitle: 'Every event', empty: 'Nothing tagged yet.'},
  rucks: {className: 'lt-rucks', tip: TIMING_TIP, what: 'ruck speed', msg: 'ruck',
    own: () => x => { const e = x as TagEvent; return {badge: e.dur != null ? e.dur.toFixed(1)+' s' : '', buttons: <button onClick={() => removeEvent(e.id)} title="Remove">✕</button>}; },
    listTitle: 'Tackles', empty: 'No tackles tagged against the video yet.'},
  players: {className: 'lt-players', tip: PLAYERS_TIP, what: 'who was involved', msg: 'players',
    own: () => x => ({buttons: playerChips(x as TagEvent)}),
    listTitle: 'To name', empty: 'Nothing to name yet: events of the kinds chosen in Setup show here.'},
};

/* Confirm's head: the halves, before anything else, while one is
   missing or Veo's still wants confirming. Which half a moment is in
   says which way we attack, so whose every try and set piece is. */
function HalvesHead(){
  const ws = halfWhistles();
  if(!halvesMissing() && !ws.some(w => w.mark && veoPending(w.mark))) return null;
  return <div className="lt-halves">
    <h4>Halves first <Info tip={'Which half a moment is in says which way we attack, so whose every try, conversion and set piece is. Veo hasn\'t marked them all: find each missing one on the video (Go near jumps to roughly where it should be) and press Mark here at the kick-off or the final whistle. Veo\'s own are confirmed first.'}/></h4>
    <ul className="lt-check">{ws.map(w => {
      const m = w.mark, pending = !!m && veoPending(m);
      return <Check key={w.name} ok={!!m && !pending} title={w.name}
        text={m ? (isExternal(m) ? (pending ? 'Veo\'s, to confirm' : 'Veo\'s') : 'Marked')+' · '+m.time : 'Missing'+(w.near != null ? ' · look near '+fmtClock(w.near) : '')}>
        {pending && <button onClick={() => openItem('confirm', m)}>Open</button>}
        {!m && w.near != null && <button onClick={() => command('seek', w.near!)} title="Jump to roughly where it should be, from the gaps between Veo's other markers">Go near</button>}
        {!m && <button onClick={() => markWhistle(w)} disabled={w.after != null && videoNow() <= w.after}
          title={w.after != null && videoNow() <= w.after ? 'Play on past the whistle before it first' : 'Mark the '+w.name+' where the video is now'}>Mark here</button>}
      </Check>;
    })}</ul>
  </div>;
}

/** A discrete pass's card: the same for all five. The tag pad is the
    Add event pop-up, and the list is the panel's (beside it, or in a
    window: `PassList`), so the card is the open item's box. */
export function DiscreteCard({view}: {view: DiscreteView}){
  useStore();
  useVideo();
  const u = DISCRETE_UI[view], d = PASS_DEFS[view], x = d.discrete!;
  const n = itemNav(view);
  const left = n.list.filter(x.todo).length;
  return <>
    <PassCard className={u.className} title={<>{d.name} — <span>{left ? left+' to do' : n.list.length ? 'all done' : u.what}</span></>} tip={u.tip}
      head={u.Head && <u.Head/>}
      box={<DiscreteBox view={view} className={'lt-'+view+'-box'} empty={u.empty}>{it =>
        <ItemCard view={view} x={it}/>}</DiscreteBox>}
      list={<>
        <AddEvent view={view}/>
        {u.msg && <p className="lt-vidmap-msg"><Msg k={u.msg}/></p>}
      </>}/>
    {u.follow && <Follow/>}
  </>;
}

/** A discrete pass's list: every row through its filter, its own decorated. */
function DiscreteList({view}: {view: DiscreteView}){
  useStore();
  useVideo();
  const u = DISCRETE_UI[view], x = PASS_DEFS[view].discrete!;
  const n = itemNav(view);
  const own = u.own?.(), shared = sharedRow(view);
  const decorate = (it: Source): Partial<LogRow> => x.own(it) ? own?.(it) ?? {} : shared(it);
  return <>
    {u.Above && <u.Above/>}
    <MatchList list={x.list} half={view === 'review' ? state.currentHalf : 'all'} todo={x.todo} openId={n.open?.id ?? null}
      onOpen={it => openItem(view, it)} decorate={decorate} title={u.listTitle} empty={u.empty} actions={u.Actions && <u.Actions/>}/>
  </>;
}

/* ---- Trace (pass 2; Track in code) ---- */

/* Clicks go on the video itself, which keeps playing; the panel shows
   what holds now and the latest changes, to undo a slip. */
const TRACK_TIP = `Pass 2, at speed. Click where the ball is: a plain click for our ball, Shift+click for theirs, Ctrl+click for nobody's (a loose ball, a contest). That is the ball live: it starts the half if needed and restarts the clock. When the ball goes dead press ${keyFor('dead')} (or Ball dead in the panel); while it's dead, ${keyFor('kick')} (or Kick in the panel) marks a penalty kicked to touch or a shot at goal, so Tag plays it; ${keyFor('restart')} (or Restart) is the restart kick after a conversion or penalty goal. ${keyFor('clock')} stops and starts the clock (the whistle); Half start and Half-time are under them. ${keyFor('playPause')} plays and pauses; ${keyFor('nextItem')} jumps to Veo's next event (the scrum, lineout, try…), ${keyFor('prevItem')} back to the one before. Veo's lineouts and scrums restart play by themselves; otherwise your next click does. The zone shades on the video: blue our ball, red theirs, yellow nobody's or clock stopped, grey dead. ${keyFor('back5')} ${keyFor('on5')} skip 5 s.`;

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

// Only to do, in Trace's and Tag's lists: a Veo marker to confirm, a dead
// ball still asking why, an event still wanting something.
const traceTodo = (x: Item) => isMark(x) ? veoPending(x) : unconfirmed(x);
const tagTodo = (x: Item) => isMark(x) ? needsWhy(x) : unconfirmed(x);

// The buttons on a row of Trace's or Tag's: ✓ takes a suggestion, ⇆ moves
// its time (`moveTime`: every row on Trace; on Tag, only a suggestion's,
// whose time comes from Trace or Veo), ✕ removes it.
const eventButtons = (e: TagEvent, moveTime: boolean) => <>
  {moveTime && <button className="lt-nudge-btn" onClick={() => openNudge(e.id)} title="Adjust the time">⇆</button>}
  {e.auto && <button className="lt-accept" onClick={() => tagAccept(e.id)} title={'Accept: '+suggestionReason(e)+' ('+keyFor('accept')+')'}>✓</button>}
  <button onClick={() => removeEvent(e.id)} title="Remove">✕</button>
</>;
const nudging = (x: Item) => x.id === state.nudge?.id ? ' nudging' : '';

/* Trace's rows: its own marks (⇆ and ✕; Veo's half markers ✓ / ✕), and
   the events it lists (Advantage, the set pieces and scores that stop
   and restart play), all through the tab's filter (View ▾). */
function traceRow(x: Item): Partial<LogRow> {
  if(!isMark(x)) return {cls: 'k-'+x.type+(unconfirmed(x) ? ' unconfirmed' : '')+nudging(x), buttons: eventButtons(x, true)};
  const p = veoPending(x);
  return {
    cls: 'k-'+x.kind+nudging(x)+(p ? ' unconfirmed' : ''),
    badge: p ? 'Veo' : '',
    buttons: veoChoice(x) ? <>
        {p && <button className="lt-accept" onClick={() => veoConfirm([x], true)} title={'Accept: suggested by '+VEO_WHY+' ('+keyFor('accept')+')'}>✓</button>}
        <button onClick={() => veoConfirm([x], false)} title={'Reject: Veo got this wrong, gone for good ('+keyFor('reject')+')'}>✕</button>
      </> : isExternal(x) ? null : <>
        <button className="lt-nudge-btn" onClick={() => openNudge(x.id)} title="Adjust the time">⇆</button>
        <button onClick={() => removeMark(x.id)} title="Remove">✕</button>
      </>,
  };
}

function TraceList(){
  useStore();
  useVideo();
  return <MatchList list="track" todo={traceTodo} decorate={traceRow} className="lt-track-log" title="Tracked so far" empty="Nothing tracked yet."
    above={<Nudge/>}/>;
}

/** Trace's card: its tag pad (the list is the panel's: `PassList`). */
export function TrackCard(){
  return <div className="card lt-track">
    <h3>Trace — ball position, live / dead, clock <Info tip={TRACK_TIP}/></h3>
    <TagPad view="track"/>
    <p className="lt-vidmap-msg"><Msg k="track"/></p>
  </div>;
}

/* ---- Tag (pass 3) ---- */

/* Tag with possession known (the match bar shows whose ball): one tap
   per event with the side worked out. */
export function PTagCard(){
  useStore();
  useVideo();
  return <div className="card lt-ptag">
    <div className="lt-ptag-head">
      <button className="lt-ptag-all" onClick={() => { state.allTags = !state.allTags; changed(); }} title="The full set of tag buttons, by tab">All buttons</button></div>
    <TagPad view="tag"/>
  </div>;
}

/* Tag's list: what's been tagged, with Track's frame (half start / end,
   restarts, dead balls) between, through the tab's filter (View ▾). */
function tagRow(x: Item): Partial<LogRow> {
  if(isMark(x)) return {badge: needsWhy(x) ? 'why?' : ''};
  const u = unconfirmed(x), on = u ? askedOn(x) : undefined;
  return {
    cls: (u ? 'unconfirmed' : 'confirmed')+(x.type === 'flag' && !x.outcome ? ' k-flag' : '')+nudging(x),
    // Which pass will ask it, so a row still dashed here isn't one missed there.
    badge: (x.auto ? 'suggested' : u ? 'to confirm' : '')+(on ? ' · '+passName(on) : ''),
    badgeTip: on ? passName(on)+' asks this'+(x.auto ? ' ('+suggestionReason(x)+')' : '') : undefined,
    buttons: eventButtons(x, isSuggested(x)),
  };
}

function TagList(){
  useStore();
  return <MatchList list="tag" todo={tagTodo} decorate={tagRow} className="lt-track-log" empty="Nothing tagged against the video yet."
    title={<>Tagged so far <Info tip="Tap a row to play from it. Dashed rows still want something, however they were tagged: a suggestion Live Tag worked out (✓ takes it), or a question such as whose penalty it was. Each says which pass will ask it. ⇆ moves a suggestion's time; once moved, it stays put when Track changes."/></>}
    above={<><Nudge/><p className="lt-vidmap-msg"><Msg k="nudge"/></p></>}/>;
}

/* ---- the event list: below the pass, beside the panel, or in a window ---- */

/* The continuous passes' own lists; every discrete pass's is DiscreteList. */
const CONTINUOUS_LISTS: Partial<Record<View, () => ReactNode>> = {track: () => <TraceList/>, tag: () => <TagList/>};

/** The pass's event list, wherever it's shown. */
export function PassList({view}: {view: View}){
  const d = PASS_DEFS[view];
  if(d.discrete) return <DiscreteList view={view as DiscreteView}/>;
  return CONTINUOUS_LISTS[view]?.() ?? <p className="empty">No event list on this pass.</p>;
}

/** The list in its place, with the buttons that move it in its head
    (`ListTools`): ◧ Beside / ⬓ Below on Trace and Tag, ✕ on a discrete
    pass, Dock ‹ in its own window. Every pop-out window is in Windows ▾. */
export function ListPane({view, where}: {view: View; where: 'below' | 'side' | 'window'}){
  useStore();
  const continuous = PASS_DEFS[view].kind === 'continuous';
  const tools = where === 'window'
    ? <button className="lt-list-btn" onClick={() => closeWindow('list')} title="Close this window: the list goes back to the panel">Dock ‹</button>
    : continuous
      ? <button className="lt-list-btn" onClick={() => toggleListSide(view)} title={where === 'side' ? 'Put the list back under the tag pad' : 'Move the list beside the panel'}>{where === 'side' ? '⬓ Below' : '◧ Beside'}</button>
      : <button className="lt-list-btn" onClick={() => toggleListSide(view)} title="Close the list">✕</button>;
  return <ListTools value={tools}><div className={'card lt-listcard lt-list-'+where}><PassList view={view}/></div></ListTools>;
}

/* ---- the view options: what's drawn over the video ---- */

/* The View ▾ pop-over from the panel's top bar (Panel.tsx), for the pass
   on show: what's drawn over the video; under Events, event names (thinned
   out by type, from those tagged against the video) and what the tab's
   list shows; under Playback, what the pass plays and whether questions
   pause it. */
export function ViewOptions(){
  useStore();
  useVideo();
  const view = state.view, d = PASS_DEFS[view];
  const cam = getVideo()?.cam;
  const list = listOf(view);
  const types = state.tagNames ? EVENT_TYPES.filter(t => state.events.some(e => e.type === t && e.videoTime != null && !isSuggested(e))) : [];
  return <div className="lt-layers">
    <div className="lt-layers-row">
      <label title={keyFor('overlay')+' · Shades the ball\'s zone on the video, from Trace: blue our ball, red theirs, yellow nobody\'s; BALL DEAD / CLOCK OFF over the picture'}>
        <input type="checkbox" checked={state.overlay} onChange={toggleOverlay}/> Position &amp; possession <kbd>{keyFor('overlay')}</kbd></label>
      {cam && <label title={keyFor('lines')+' · Draws the pitch lines over the paused video, to check the calibration'}>
        <input type="checkbox" checked={cam.lines} onChange={() => command('toggleLines')}/> Lines <kbd>{keyFor('lines')}</kbd></label>}
    </div>
    <h4 className="lt-layers-h">Events</h4>
    <div className="lt-layers-row">
      <label title="Puts each event's name over the picture as the video reaches it, where BALL DEAD shows">
        <input type="checkbox" checked={state.tagNames} onChange={toggleTagNames}/> Event names</label>
    </div>
    {types.length > 0 && <div className="lt-layers-types">
      {types.map(t => <button key={t} className={'lt-ltype'+(state.hideTypes.includes(t) ? ' off' : '')}
        title={(state.hideTypes.includes(t) ? 'Show ' : 'Hide ')+CATALOGUE[t].name+' over the video'} onClick={() => toggleHideType(t)}>{CATALOGUE[t].name}</button>)}
    </div>}
    {list && <ListFilter list={list}/>}
    {d.kind !== 'special' && <>
      <h4 className="lt-layers-h">Playback</h4>
      <PlaybackOptions view={view}/>
    </>}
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

