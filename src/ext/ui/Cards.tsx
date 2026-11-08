/* The extension's pass cards, ported from content.ts's painters. They
   read `state` and the video (session/video.ts), and act through
   ext/passes.ts and the app's own modules, so they work the same docked
   on Veo's page and in a detached window. */

import { Fragment, useState, type ReactNode } from 'react';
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
import { CATALOGUE, EVENT_TYPES, STOPPAGE_KEYS, def, eventLabel, isSuggested, winnerOf } from '../../catalogue';
import { stageTodo } from '../../fields';
import { removeEvent, resetMatch, setDate } from '../../tagging';
import { suggestionReason } from '../../infer';
import { PLAYER_TYPE_CHOICES, playerName, playerTag, removePlayer, setPlayerType, setSquadFromText, squadText } from '../../players';
import { ruckDone } from '../../measure';
import { STOPPAGES, isExternal, isSetPieceRestart, markLabel, marksIn, removeAllMarks, removeMark, stoppageOf } from '../../track';
import { isSharing } from '../../sync/sync';
import { say } from '../../flash';
import { keyFor } from '../../keys';
import {
  PASS_DEFS, passesShown, chooseWorkflow, needsWhy, nudgeLabel, nudgePoss, nudgeRange, nudgeTo,
  closeNudge, openNudge, setView, suggestedLabel, tagAccept, toggleHideType, toggleOverlay, toggleTagNames,
  unconfirmed, VEO_WHY, veoAcceptAll, veoChoice, veoConfirm, veoPending,
  whyChoices, markerSpec, offenceSpec, eventSpec, checkEvent, checkGuess, checkGuessWhy, checkWhy, decideEvent, isMark, itemAdvantage, itemClip, markerEventFor, playAdvantage, markerType,
  askedOn, passName, setVeoTime, halfWhistles, halvesMissing, markWhistle, veoShift, confirmDecide, confirmList, itemNav, nextToDo, openItem, stepItem, veoName, rucksChoices,
} from '../passes';
import { PlaybackOptions } from './PlayBar';
import { listOf, passes } from '../../listFilter';
import { LogList, type LogRow } from '../../ui/LogList';
import { ClipRow, ItemBox, PassCard } from '../../ui/PassCard';
import { EventFields } from '../../ui/EventFields';
import { ListFilter, MatchList, PlainItem, type Source } from '../../ui/MatchList';
import { DetailsActions, DetailsItem, REVIEW_TIP, detailsDecorate, useFollow } from '../../ui/Review';
import { MapsPanel } from '../../ui/Maps';
import { AddPad, TagPad } from './AddPad';
import { TimeLayoutSelect } from '../../ui/timeLayout';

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
      const tip = !p ? '' : '\nYou: '+(p.mine ? where(p.mine) : 'not started')
        +(ahead ? '\nFurthest: '+where(p.all!)+' ('+p.who+')' : '');
      return <button key={v} data-arg={v} data-usage={'view-'+v} className={'lt-view'+(state.view === v ? ' active' : '')} title={d.title+tip} onClick={() => setView(v)}>
        <b>{d.n}</b><span>{d.name}</span>
        {ahead && <i className="lt-prog all" style={{width: pct(p.all!)+'%'}}/>}
        {p?.mine && <i className="lt-prog" style={{width: pct(p.mine)+'%'}}/>}</button>; })}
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
    <TagPad view="setup"/>
    <div className="meta-inputs lt-names"><NameInputs/></div>
    <ul className="lt-check">
      <Check ok={named} title="Team names" text={named ? state.team+' v '+state.opp : 'Fill in both above'}/>
      <Check ok={halves} title="Halves" text={halves ? 'From the Half start markers' : 'Veo hasn\'t marked both half starts: mark them at the head of Confirm'}/>
      <Check ok={!!state.date} title="Date" text={state.date ? fmtDate(state.date) : 'Not set'}>
        <input type="date" className="lt-date" value={state.date} onChange={e => setDate(e.target.value)} title="The match's date. Taken from Veo's recording; change it if the recording was another day."/></Check>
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
      <Info tip="Deletes everything tagged, tracked, answered and drawn on this match, and takes back every Veo marker accepted, rejected or moved, so it's back to Veo's suggestions. Team names, calibration, attack, squad and workflow stay. Can't be undone."/></div>
  </div>;
}

/* Back to Veo's suggestions: confirmed first, as it can't be undone. */
function reset(){
  const n = state.events.filter(e => !isSuggested(e) || !e.auto).length + state.marks.length;
  if(!confirm('Reset this match'+(isSharing() ? ' for everyone on it' : '')+'? '+n+' tags and tracked changes, every answer and every map drawing are deleted, and Veo\'s markers go back to being suggestions. This can\'t be undone.')) return;
  resetMatch();
  say('setup', 'Match reset: just Veo\'s suggestions now.');
}

/* ---- Confirm (pass 1) ---- */

/* Veo's markers one at a time: the open one is a box above the list with
   what it needs (a set piece's put-in, winner and place), ‹ Prev / Next ›
   to step, Reject / Accept and move to next. The video reaching a marker
   opens it, and the box over the picture asks the same. The list is every
   marker: a tap opens it. */
const CONFIRM_TIP = `Pass 1: Veo's markers, before anything else. The box at the top is the open marker; ‹ Prev / Next › (or ${keyFor('prevItem')} ${keyFor('nextItem')}) step through them, each playing from just before, and the marker the video reaches opens by itself. A lineout or scrum: pick whose throw or feed it was and who won it, then Accept and move to next (${keyFor('accept')}); Locate, or Accept, asks for a click on the video where it was (Later, or ${keyFor('reject')}, leaves that for Details). A try: who scored it; a conversion: who kicked it and whether it went over. Half start and end: Accept or Reject (${keyFor('reject')}), and Set to video time if Veo has it late. A set piece's winner is who has the ball afterwards in Trace, until your next click. ${keyFor('playPause')} plays and pauses.`;

/* The list row's summary of a marker's event: a set piece's put-in,
   winner and place; a try's scorer; a conversion's kicker and result. */
function markerSummary(m: TrackMark): string {
  const e = markerEventFor(m);
  if(!e) return '';
  if(!isSetPieceRestart(m)){
    const side = e.attrs?.side ?? e.auto?.attrs?.side, out = e.outcome ?? e.auto?.outcome;
    const by = def(e.type).attrs.find(a => a.key === 'side')?.name.toLowerCase() ?? 'by';
    return [side ? by+' '+(side === 'us' ? 'us' : 'them') : 'whose?', out && def(e.type).outcomes.find(o => o.key === out)?.name.toLowerCase()].filter(Boolean).join(' · ');
  }
  const k = e.type === 'scrum' ? 'feed' : 'throw';
  const put = e.attrs?.[k] ?? e.auto?.attrs?.[k];
  const won = winnerOf(e.type, e.outcome ?? e.auto?.outcome);
  return [put && (k === 'feed' ? 'fed by ' : 'thrown by ')+(put === 'us' ? 'us' : 'them'), won && (won === 'none' ? 'not completed' : 'won by '+(won === 'us' ? 'us' : 'them')),
    e.pos && 'placed'].filter(Boolean).join(' · ');
}

/* What the marker's event needs, on the shared card (ui/EventFields.tsx):
   the catalogue's `ask.confirm` (a set piece's put-in, who won it with
   PK / FK, where it was; a try's scorer; a conversion's kicker, result
   and where from). */
function MarkerRows({m}: {m: TrackMark}){
  const spec = markerSpec(m);
  return spec && <EventFields {...spec}/>;
}

/* When the marker counts from: Veo's time, or where it was moved to.
   Pause on the moment (← → step 5 s; the video control's speed for
   finer), then Set to video time. */
function TimeRow({m}: {m: TrackMark}){
  const moved = m.veoT != null;
  // A half start Trace's own (a click up to 30 s before) stands in for (track.ts twinStarts).
  const own = m.kind === 'period' && !marksIn('all').some(x => x.id === m.id)
    ? marksIn(m.half).find(x => x.kind === 'period' && x.value === m.value && !isExternal(x)) : undefined;
  return <div className="rv-row"><div className="gh">Time</div><div className="rv-where">
    <span className={'rv-step'+(moved ? ' done' : '')}>{moved ? 'Moved '+veoShift(m.veoT!, m.t)+' from Veo\'s' : 'Veo\'s time'}</span>
    {own && <span className="rv-step" title="Trace's own half start (the first click on the ball, or Half start) is up to 30 s before Veo's, so it's the one in use. Moving Veo's to the real kick-off makes Veo's the one in use.">
      Trace's own at H{own.half} {own.time} is in use</span>}
    <button data-usage="setVideoTime" className="rv-chip" onClick={() => setVeoTime(m, videoNow())}
      title={'Move it to where the video is now'+(m.kind === 'period' ? ': the real kick-off or final whistle. The halves and every time in them follow.' : '')}>Set to video time</button>
    {moved && <button className="rv-chip" onClick={() => setVeoTime(m, null)} title="Put it back where Veo had it">Back to Veo's time</button>}
  </div></div>;
}

/* ---- Check (pass 3) ---- */

/* What Trace gave, one at a time: the open item in the box (a dead ball
   and why, or a turnover, 22m entry or knock-on made from Trace's clicks,
   with what the catalogue asks of it), every one in the list. */
const CHECK_TIP = `Pass 3, after Trace: what it gave, one at a time. A dead ball: why it went dead. What fits how play restarted, and by whom, comes first (the likeliest lit), then every other reason; 1–9 pick in that order, or Tag's letter for the same thing (${STOPPAGE_KEYS.filter(r => STOPPAGES[r].key).map(r => (STOPPAGES[r].chip ?? STOPPAGES[r].name)+' '+keyFor(STOPPAGES[r].key!)).join(', ')}); ${keyFor('accept')} takes the guess, lit; ${keyFor('reject')} leaves it for now. A turnover, 22m entry or knock-on Live Tag worked out from Trace's clicks: answer what's marked needed, then Accept and move to next (${keyFor('accept')}) or Reject (${keyFor('reject')}). Each plays from just before and stops; Next to do ›› goes to the next still to do.`;

function CheckDead({m}: {m: TrackMark}){
  const g = checkGuess(m), why = g && checkGuessWhy(m);
  // Its offence (a penalty, a free kick), however tagged: who, what, where.
  // A bare dead ball (D) is stored as Other: not an answer yet.
  const ev = checkEvent(m), given = needsWhy(m) ? undefined : stoppageOf(m);
  return <>
    <div className={'rv-row'+(needsWhy(m) ? ' need' : '')}><div className="gh">Why{why ? <i className="rv-why"> · lit: {why}</i> : null}</div><div className="rv-chips">
      {whyChoices(m).map((c, i, all) => <Fragment key={c.r}>{i > 0 && !c.likely && all[i - 1].likely && <span className="rv-chip-gap"/>}
        <button data-usage={'why-'+c.r} className={'rv-chip'+(given === c.r ? ' active' : !given && c.r === g ? ' suggested' : '')+(!c.likely && all[0].likely ? ' unlikely' : '')}
          title={[i < 9 ? String(i + 1) : '', c.key ? keyFor(c.key) : ''].filter(Boolean).join(' · ')+' · '+STOPPAGES[c.r].name} onClick={() => checkWhy(m, c.r)}>{c.name}</button></Fragment>)}
    </div></div>
    {ev && <EventFields {...offenceSpec(ev)}/>}
  </>;
}

const TIMING_TIP = `A ruck may follow any tackle, so each tackle made plays from a second before it to 8 s after, then pauses. Press ${keyFor('ballOut')} when the ball comes out of the ruck, or ${keyFor('noRuck')} if there was no ruck; the next tackle follows. Shift+${keyFor('ballOut')} first if the ruck formed well after the tackle. ${keyFor('playPause')} plays on, ${keyFor('back5')} ${keyFor('on5')} skip 5 s, ‹ Prev / Next › (${keyFor('prevItem')} ${keyFor('nextItem')}) the previous / next still to time.`;

const PLAYERS_TIP = `Each event of the kinds chosen in Setup plays from 2 s before to 4 s after, then pauses. Type the shirt number and press ${keyFor('accept')} (another number adds a second player). ${keyFor('accept')} with nothing typed moves on; ${keyFor('reject')} skips. ${keyFor('playPause')} plays on, ${keyFor('back5')} ${keyFor('on5')} skip 5 s, ‹ Prev / Next › (${keyFor('prevItem')} ${keyFor('nextItem')}) the previous / next still to name.`;

/* ---- the discrete passes: one card ----
   Confirm, Check, Details, Timing and Players are one card (DiscreteCard):
   the video control (what plays and what's listed are in View ▾),
   the open item's box, the tag pad (Tag's buttons, the pass's own types
   big: `bigTags`), and the list. What differs is a row of DISCRETE_UI:
   how the box shows the pass's own kind of item (any other event gets the
   shared EventBox: its fields for the pass's stage, fields.ts), what the
   list adds to its own rows, and the words. What each pass does, and
   what's still to do on it, is its definition (passes.ts PASS_DEFS) and
   its stage (fields.ts). */

type Item = TagEvent | TrackMark;
export type DiscreteView = 'confirm' | 'check' | 'review' | 'rucks' | 'players';

/* The box: the open item, ‹ Prev / Next › through the tab's list. */
function DiscreteBox({view, className, empty, children}: {view: View; className?: string; empty: string; children: (x: Item) => ReactNode}){
  const n = itemNav(view);
  return <ItemBox className={className} todo={n.todo} at={n.at} count={n.list.length} noun={n.noun} step={dir => stepItem(view, dir)}
    toDo={() => nextToDo(view)} left={n.left}
    empty={n.list.length ? 'Pick one below, or step through with Next ›.' : empty}>
    {n.open && children(n.open)}
  </ItemBox>;
}

/** The open item's clip: ▶ and its ends moved (ui/PassCard.tsx ClipRow). */
function PlayItem({view, x}: {view: View; x: Item}){
  const base = itemClip(view, x), adv = itemAdvantage(view, x);
  const also = adv?.videoTime != null && <button className="rv-clip" onClick={() => playAdvantage(view, x)}
    title={'Advantage may still have been in play: play from 3 s before it was signalled ('+fmtClock(adv.videoTime)+') to the clip\'s end'}>▶ Advantage</button>;
  return base ? <ClipRow id={x.id} base={base} play={() => openItem(view, x)} also={also}/> : null;
}

/* A mark that isn't the pass's own (the filter shows it): what it is and its clip. */
const Plain = ({view, x}: {view: View; x: Item}) => <PlainItem x={x} clip={itemClip(view, x)} play={() => openItem(view, x)}/>;

/* Any event that isn't the pass's own, on every discrete pass: what this
   pass's stage asks of it (fields.ts; else everything about it), the
   needed ones marked, and Accept and move to next / Reject (a suggestion)
   or Delete. */
function EventBox({view, e}: {view: View; e: TagEvent}){
  const stage = PASS_DEFS[view].discrete!.stage;
  const todo = stageTodo(e, stage);
  const why = e.auto ? suggestionReason(e) : undefined;
  return <>
    <div className="rv-line">
      <span className="rv-t">H{e.half} {e.time}</span>
      <span className="rv-l">{suggestedLabel(e)}</span>
      <span className={todo ? 'rv-badge' : 'rv-ctx'}>{e.auto ? 'Suggested' : todo ? 'To do' : 'Done'}</span>
    </div>
    {why && <div className="rv-why">{why}</div>}
    <PlayItem view={view} x={e}/>
    <EventFields {...eventSpec(view, e)}/>
    <div className="rv-row rv-tools"><span className="rv-end">
      <button data-usage="reject" className="rv-del" onClick={() => decideEvent(view, e, false)}
        title={e.auto ? 'Not right: the suggestion goes, for good ('+keyFor('reject')+')' : 'Delete this event'}>{e.auto ? 'Reject' : 'Delete'}</button>
      <button data-usage="accept" className={'rv-next-todo'+(e.auto ? ' sug' : '')} onClick={() => decideEvent(view, e, true)}
        title={(e.auto ? 'Take it, then' : 'On')+' to the next still to do · '+keyFor('accept')}>Accept and move to next ››</button>
    </span></div>
  </>;
}

/* What the list shows of an event that isn't the pass's own: dashed while
   a suggestion, marked while this stage still wants something of it. */
const sharedRow = (view: View) => (x: Source): Partial<LogRow> => isMark(x) ? {} : {
  label: suggestedLabel(x), cls: 'rv-ev'+(x.auto ? ' unconfirmed' : ''),
  badge: x.auto ? 'suggested' : stageTodo(x, PASS_DEFS[view].discrete!.stage) ? 'to do' : '',
};

/* ---- Confirm's own: Veo's markers ---- */

function ConfirmOwn({x}: {x: Item}){
  const m = x as TrackMark, p = veoPending(m);
  // Why its event's suggestion says what it does (a score: which end the camera faced, in which half).
  const e = markerEventFor(m), why = e?.auto && isSuggested(e) ? suggestionReason(e) : undefined;
  return <>
    <div className="rv-line">
      <span className="rv-t">H{m.half} {m.time}</span>
      <span className="rv-l">{veoName(m)}</span>
      <span className={p ? 'rv-badge' : 'rv-ctx'}>{p ? 'To confirm' : 'Accepted'}</span>
    </div>
    {why && <div className="rv-why">Suggested: {why}</div>}
    <PlayItem view="confirm" x={m}/>
    <TimeRow m={m}/>
    {markerType(m) && <MarkerRows m={m}/>}
    <div className="rv-row rv-tools"><span className="rv-end">
      <button data-usage="reject" className="rv-del" onClick={() => confirmDecide(m, false)} title={'Veo got this wrong: gone for good ('+keyFor('reject')+')'}>Reject</button>
      <button data-usage="accept" className="rv-next-todo" onClick={() => confirmDecide(m, true)} title={'Accept, then on to the next still to confirm · '+keyFor('accept')}>Accept and move to next ››</button>
    </span></div>
  </>;
}

function confirmRow(x: Source): Partial<LogRow> {
  const m = x as TrackMark, p = veoPending(m), sp = markerType(m) ? markerSummary(m) : '';
  return {label: veoName(m)+(m.veoT != null ? ' · moved '+veoShift(m.veoT, m.t) : '')+(sp ? ' · '+sp : ''),
    cls: 'k-'+m.kind+(p ? ' unconfirmed' : ''), badge: p ? 'Veo' : '',
    buttons: <>
      {p && <button className="lt-accept" onClick={() => veoConfirm([m], true)} title={'Accept: suggested by '+VEO_WHY}>✓</button>}
      <button onClick={() => veoConfirm([m], false)} title="Reject: Veo got this wrong, gone for good">✕</button>
    </>};
}

function ConfirmActions(){
  const pending = confirmList().filter(veoPending).length;
  return pending > 0 ? <button className="lt-accall" onClick={veoAcceptAll} title="Accept every Veo marker still to accept, set pieces as suggested">Accept all ({pending})</button> : null;
}

/* ---- Check's own: Trace's dead balls ---- */

function CheckOwn({x}: {x: Item}){
  const m = x as TrackMark;
  return <>
    <div className="rv-line">
      <span className="rv-t">H{m.half} {m.time}</span>
      <span className="rv-l">{markLabel(m)}</span>
      <span className={needsWhy(m) ? 'rv-badge' : 'rv-ctx'}>{needsWhy(m) ? 'Why?' : STOPPAGES[stoppageOf(m) ?? 'other'].name}</span>
    </div>
    <PlayItem view="check" x={m}/>
    <CheckDead m={m}/>
  </>;
}

/* ---- Timing's own: a tackle and its ruck ---- */

function TimingOwn({x}: {x: Item}){
  const e = x as TagEvent;
  return <>
    <div className="rv-line">
      <span className="rv-t">H{e.half} {e.time}</span>
      <span className="rv-l">{eventLabel(e)}</span>
      <span className={ruckDone(e) ? 'rv-ctx' : 'rv-badge'}>{e.dur != null ? 'Ruck '+e.dur.toFixed(1)+' s' : e.attrs?.ruck === 'none' ? 'No ruck' : 'To time'}</span>
    </div>
    <PlayItem view="rucks" x={e}/>
    <AddPad view="rucks" buttons={rucksChoices()}/>
  </>;
}

/* ---- Players' own: who's named, and the number being typed ---- */

const playerChips = (e: TagEvent) => (e.players ?? []).map(p =>
  <button key={p.num} className="lt-pchip" title="Remove" onClick={() => removePlayer(e.id, p.num)}>{playerTag(p.num)} ✕</button>);

function PlayersOwn({x}: {x: Item}){
  const e = x as TagEvent, q = state.playerQuery;
  return <>
    <div className="rv-line">
      <span className="rv-t">H{e.half} {e.time}</span>
      <span className="rv-l">{eventLabel(e)}</span>
      {!e.players?.length && <span className="rv-badge">To name</span>}
    </div>
    <PlayItem view="players" x={e}/>
    <div className={'rv-row'+(e.players?.length ? '' : ' need')}><div className="gh">Who</div><div className="rv-where">
      {playerChips(e)}
      {q ? <span className="lt-query">#{q}{playerName(Number(q)) ? ' '+playerName(Number(q)) : ''}</span>
        : <span className="rv-step">Type the shirt number, then {keyFor('accept')}</span>}
    </div></div>
  </>;
}

/* ---- Details: Review's own card (ui/Review.tsx), with its maps ---- */

function DetailsAfter(){
  useFollow();
  // The maps sit under Details, which places what they show.
  return <MapsPanel active><VideoMapBar/></MapsPanel>;
}

type DiscreteUi = {
  className: string; tip: string;
  /** What the pass is for, in its title once there's nothing in it. */
  what: string;
  /** The pass's own kind of row in the box. */
  Own: (p: {x: Item}) => ReactNode;
  /** What the list adds to the pass's own rows. */
  own?: () => (x: Source) => Partial<LogRow>;
  /** At the head of the card, above the box. */
  Head?: () => ReactNode;
  /** In the list's head, and above it. */
  Actions?: () => ReactNode;
  Above?: () => ReactNode;
  /** Under the card. */
  After?: () => ReactNode;
  msg?: MsgKey;
  listTitle: string; empty: string;
};

const DISCRETE_UI: Record<DiscreteView, DiscreteUi> = {
  confirm: {className: 'lt-confirm', tip: CONFIRM_TIP, what: 'no markers from Veo yet', Own: ConfirmOwn, own: () => confirmRow, Actions: ConfirmActions, msg: 'confirm', Head: HalvesHead,
    listTitle: 'Veo\'s markers', empty: 'Veo\'s lineouts, scrums, tries, conversions and half starts and ends show here once it has drawn them.'},
  check: {className: 'lt-checkpass', tip: CHECK_TIP, what: 'what Trace gave', Own: CheckOwn, own: () => x => ({badge: needsWhy(x as TrackMark) ? 'why?' : ''}),
    listTitle: 'From Trace', empty: 'Nothing from Trace yet: its dead balls, and the turnovers and 22m entries worked out from its clicks, show here.'},
  review: {className: 'review', tip: REVIEW_TIP, what: 'nothing tagged yet', Own: ({x}) => <DetailsItem e={x as TagEvent}/>, own: detailsDecorate,
    Above: DetailsActions, After: DetailsAfter, listTitle: 'Every event', empty: 'Nothing tagged yet.'},
  rucks: {className: 'lt-rucks', tip: TIMING_TIP, what: 'ruck speed', Own: TimingOwn, msg: 'ruck',
    own: () => x => { const e = x as TagEvent; return {badge: e.dur != null ? e.dur.toFixed(1)+' s' : '', buttons: <button onClick={() => removeEvent(e.id)} title="Remove">✕</button>}; },
    listTitle: 'Tackles', empty: 'No tackles tagged against the video yet.'},
  players: {className: 'lt-players', tip: PLAYERS_TIP, what: 'who was involved', Own: PlayersOwn, msg: 'players',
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

/** A discrete pass's card: the same for all five. */
export function DiscreteCard({view}: {view: DiscreteView}){
  useStore();
  useVideo();
  const u = DISCRETE_UI[view], d = PASS_DEFS[view], x = d.discrete!;
  const n = itemNav(view);
  const left = n.list.filter(x.todo).length;
  const own = u.own?.(), shared = sharedRow(view);
  const decorate = (it: Source): Partial<LogRow> => x.own(it) ? own?.(it) ?? {} : shared(it);
  return <>
    <PassCard className={u.className} title={<>{d.name} — <span>{left ? left+' to do' : n.list.length ? 'all done' : u.what}</span></>} tip={u.tip}
      head={u.Head && <u.Head/>}
      box={<DiscreteBox view={view} className={'lt-'+view+'-box'} empty={u.empty}>{it =>
        x.own(it) ? <u.Own x={it}/> : isMark(it) ? <Plain view={view} x={it}/> : <EventBox view={view} e={it}/>}</DiscreteBox>}
      list={<>
        <TagPad view={view}/>
        {u.msg && <p className="lt-vidmap-msg"><Msg k={u.msg}/></p>}
        {u.Above && <u.Above/>}
        <MatchList list={x.list} half={view === 'review' ? state.currentHalf : 'all'} todo={x.todo} openId={n.open?.id ?? null}
          onOpen={it => openItem(view, it)} decorate={decorate} title={u.listTitle} empty={u.empty} actions={u.Actions && <u.Actions/>}/>
      </>}/>
    {u.After && <u.After/>}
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

export function TrackCard(){
  useStore();
  useVideo();
  const [follow, setFollow] = useState(true);
  // Through the tab's list filter (View ▾): its own marks and Advantage to start with.
  const marks = marksIn('all').filter(m => passes('track', m, traceTodo)).sort((a, b) => a.t - b.t);
  const rows: LogRow[] = marks.map(m => {
    const p = veoPending(m);
    return {
      id: m.id, t: m.t, when: 'H'+m.half+' '+m.time, label: markLabel(m),
      cls: 'k-'+m.kind+(m.id === state.nudge?.id ? ' nudging' : '')+(p ? ' unconfirmed' : ''),
      badge: p ? 'Veo' : '',
      buttons: veoChoice(m) ? <>
          {p && <button className="lt-accept" onClick={() => veoConfirm([m], true)} title={'Accept: suggested by '+VEO_WHY+' ('+keyFor('accept')+')'}>✓</button>}
          <button onClick={() => veoConfirm([m], false)} title={'Reject: Veo got this wrong, gone for good ('+keyFor('reject')+')'}>✕</button>
        </> : isExternal(m) ? null : <>
          <button className="lt-nudge-btn" onClick={() => openNudge(m.id)} title="Adjust the time">⇆</button>
          <button onClick={() => removeMark(m.id)} title="Remove">✕</button>
        </>,
    };
  });
  // Advantage is an event, but marked in Track, so it's listed here too,
  // as is any type tagged here or shown in the filter.
  for(const e of state.events) if(e.videoTime != null && passes('track', e, traceTodo)) rows.push({
    id: e.id, t: e.videoTime, when: 'H'+e.half+' '+e.time, label: suggestedLabel(e), cls: 'k-'+e.type+(unconfirmed(e) ? ' unconfirmed' : '')+(e.id === state.nudge?.id ? ' nudging' : ''),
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
    <h3>Trace — ball position, live / dead, clock <Info tip={TRACK_TIP}/></h3>
    <TagPad view="track"/>
    <p className="lt-vidmap-msg"><Msg k="track"/></p>
    <div className="lt-track-head">
      <span>Tracked so far</span>
      <label><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)}/> Follow video</label>
      <TimeLayoutSelect list="track"/>
      <button className="lt-delall" onClick={deleteAll} title="Delete everything tracked on this match (Veo's own markers stay). Undo puts it back.">Delete all</button>
    </div>
    <Nudge/>
    <LogList rows={rows} empty="Nothing tracked yet." following={follow} timed="track"/>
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

/* Tag's list: what's been tagged against the video, like Track's, with
   Track's frame (half start / end, restarts, dead balls) between. */
export function TagLogCard(){
  useStore();
  const [follow, setFollow] = useState(true);
  const evs = state.events.filter(e => e.videoTime != null);
  const listed = evs.filter(e => passes('tag', e, tagTodo));
  const kickOffs = evs.filter(e => e.type === 'kickOff').map(e => e.videoTime!);
  // Through the tab's list filter (View ▾): Trace's frame to start with,
  // but not a bare ball live, nor a kick-off's restart when K tagged it
  // (Veo's lineouts and scrums are their events, hidden to start with).
  const marks = marksIn('all').filter(m => passes('tag', m, tagTodo) && !(m.kind === 'ball' && m.value === 'live' && !m.how)
    && !(m.how === 'kickOff' && kickOffs.some(t => Math.abs(t - m.t) <= 2)));
  const rows: LogRow[] = [
    ...marks.map(m => ({id: m.id, t: m.t, when: 'H'+m.half+' '+m.time, label: markLabel(m),
      cls: m.kind === 'ball' ? (m.value === 'dead' ? 'k-dead' : 'k-restart') : 'k-'+m.kind,
      badge: needsWhy(m) ? 'why?' : ''})),
    ...listed.map((e: TagEvent) => {
      const u = unconfirmed(e), on = u ? askedOn(e) : undefined;
      return {
        // A suggestion reads with what it suggests.
        id: e.id, t: e.videoTime!, when: 'H'+e.half+' '+e.time, label: suggestedLabel(e),
        cls: (u ? 'unconfirmed' : 'confirmed')+(e.type === 'flag' && !e.outcome ? ' k-flag' : '')+(e.id === state.nudge?.id ? ' nudging' : ''),
        // Which pass will ask it, so a row still dashed here isn't one missed there.
        badge: (e.auto ? 'suggested' : u ? 'to confirm' : '')+(on ? ' · '+passName(on) : ''),
        badgeTip: on ? passName(on)+' asks this'+(e.auto ? ' ('+suggestionReason(e)+')' : '') : undefined,
        buttons: <>
          {/* A suggestion's time comes from Track or Veo, which can be a little out. */}
          {isSuggested(e) && <button className="lt-nudge-btn" onClick={() => openNudge(e.id)} title="Adjust the time">⇆</button>}
          {e.auto && <button className="lt-accept" onClick={() => tagAccept(e.id)} title={'Accept: '+suggestionReason(e)+' ('+keyFor('accept')+')'}>✓</button>}
          <button onClick={() => removeEvent(e.id)} title="Remove">✕</button>
        </>,
      };
    }),
  ].sort((a, b) => a.t - b.t);
  return <div className="card lt-taglog">
    <div className="lt-track-head">
      <span>Tagged so far <Info tip="Tap a row to play from it. Dashed rows still want something, however they were tagged: a suggestion Live Tag worked out (✓ takes it), or a question such as whose penalty it was. Each says which pass will ask it. ⇆ moves a suggestion's time; once moved, it stays put when Track changes."/></span>
      <label><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)}/> Follow video</label>
      <TimeLayoutSelect list="tag"/>
    </div>
    <Nudge/>
    <p className="lt-vidmap-msg"><Msg k="nudge"/></p>
    <LogList rows={rows} empty="Nothing tagged against the video yet." following={follow} timed="tag"/>
  </div>;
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

