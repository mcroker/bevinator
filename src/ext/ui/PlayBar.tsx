/* The match bar, under the pass stepper on every pass (`NowBar`): where
   the video is in the match (its time, its half, and from Trace where
   the ball is and whose), over the video control.

   The video control, one line: back to the video's start
   or a half's, the pass's previous / next thing (as ⇧← ⇧→), on a discrete
   pass Next to do, −5 s, play / pause, +5 s, on to a half's start or how
   far this pass has got, sound and speed (a button that cycles). In a detached
   window the buttons are commands to the Veo tab. What the pass plays
   (all, game time, live time or its queue, each with its length) is
   under Playback in the View ▾ pop-over (`PlaybackOptions`). */

import { periodNums, periodWords } from '../../periods';
import { state, type View } from '../../state';
import { command } from '../../session/link';
import { getVideo, periodsKnown, videoNow } from '../../session/video';
import { clockLabel } from '../../clock';
import { useStore, useVideo } from '../../ui/hooks';
import { keyFor } from '../../keys';
import { PASS_DEFS, canScan, halfNow, itemNav, jumpItem, jumpOf, nextToDo, passName, pickHalf, scanRestart } from '../passes';
import { PLAY_FILTERS, filterSpans, passProgress, playFilter, setPlayFilter, spanLength } from '../play';
import { ZONES, attacksLeft, contextAt, gameSpans, zoneName } from '../../track';
import { windowOpen } from '../../windows';
import { word } from '../../words';

const RATES = [1, 1.5, 2, 3];

const Play = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>;
const Pause = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>;
const Sound = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.5v11L5 10H2z"/><path d="M11 5.2a4 4 0 0 1 0 5.6M12.8 3.4a6.5 6.5 0 0 1 0 9.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>;
const Muted = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.5v11L5 10H2z"/><path d="M11 5.5l4 5M15 5.5l-4 5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>;

const ToStart = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 2.5h2v11h-2zM14 2.5v11L5.5 8z"/></svg>;
const ToEnd = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.5 2.5h2v11h-2zM2 2.5v11L10.5 8z"/></svg>;

/* The bookends' stops. Back: the video's start and each half's (from just
   before its kick-off, `gameSpans`). On: each half's start and, on Trace
   and Tag, the last thing added there (`lastAdded`), elsewhere how far this
   person has played this pass (`passProgress`). A press goes to the nearest
   more than a second away, so presses step through them. */
function bookend(view: View, dir: 1 | -1){
  const dur = getVideo()?.duration ?? 0, t = videoNow();
  const starts = (gameSpans(dur) ?? []).map(s => s.start);
  const last = PASS_DEFS[view].lastAdded;
  const high = last ? last() : passProgress(view, dur)?.mine?.t;
  const to = dir < 0 ? [0, ...starts].filter(x => x < t - 1).sort((a, b) => b - a)[0]
    : [...starts, ...(high != null ? [high] : [])].filter(x => x > t + 1).sort((a, b) => a - b)[0];
  if(to !== undefined) command('seek', to);
}

function PlayFilters({view = state.view}: {view?: View}){
  const dur = getVideo()?.duration ?? 0;
  const on = playFilter(view);
  return <div className="lt-playfilter"><span>Play</span>{PLAY_FILTERS.map(([f, name, tip]) => {
    const spans = filterSpans(view, f, dur);
    // The chosen one stays live while it can't yet play (Game before a
    // half is marked): it plays everything until then.
    return <button key={f} className={on === f ? 'active' : ''} disabled={!spans && f !== 'all' && on !== f} title={tip}
      onClick={() => setPlayFilter(view, f)}>{name}{spans && <small>{spanLength(spans)}</small>}</button>;
  })}</div>;
}

/** What a pass plays, for the View ▾ pop-over's Playback. */
export function PlaybackOptions({view = state.view}: {view?: View}){
  useStore();
  useVideo();
  return <PlayFilters view={view}/>;
}


/* The half: the video's once Veo has marked both halves; until then
   picked by hand, except on a pass that shows the whole match (Details,
   Report), where H1 / H2 is what's shown, not where the video is. */
function Half(){
  const known = periodsKnown(getVideo()?.periodStarts ?? []);
  if(known) return <span className="lt-nb-half" title="From Veo's periods or Half start markers">{periodWords(halfNow()).short}</span>;
  if(PASS_DEFS[state.view].wholeMatch) return null;
  const h = state.currentHalf;
  return <span className="lt-nb-pick" title="No periods or Half start markers in Veo: pick it by hand">
    {periodNums().map(n => <button key={n} className={h === n ? 'active' : ''} onClick={() => pickHalf(n)}>{periodWords(n).short}</button>)}
  </span>;
}

/* What holds at the video's time, from Trace: the pitch's four zones as
   squares, laid out as the video shows them (as the pad's location keys),
   the ball's zone filled in whose colour it is: blue ours, red theirs,
   yellow nobody's, grey not known; white with the ball dead or the clock
   off, where it stopped. The words are in the tip. */
function Ball(){
  const half = halfNow(), c = contextAt(videoNow(), half);
  const stopped = c.ball === 'dead' || c.clock === 'off';
  const cls = stopped ? 'dead' : c.poss === 'us' ? 'us' : c.poss === 'opp' ? 'opp' : c.loose ? 'loose' : 'unknown';
  const text = c.ball === 'dead' ? 'Ball dead' : c.clock === 'off' ? 'Clock off'
    : [c.zone && zoneName(c.zone), c.poss === 'us' ? 'our ball' : c.poss === 'opp' ? 'their ball' : c.loose ? 'nobody\'s ball' : 'ball not known'].filter(Boolean).join(' · ');
  const tip = [text.charAt(0).toUpperCase()+text.slice(1), stopped && c.zone ? zoneName(c.zone) : ''].filter(Boolean).join(' · ');
  // Left to right on screen: our end first when we attack right.
  const ends = ZONES.map(z => z.key).reverse();
  const h1 = state.camera.attack;
  const order = h1 && attacksLeft(h1 === 'left', half) ? [...ends].reverse() : ends;
  return <span className={'lt-nb-ball '+cls} title={tip+' (from Trace\'s clicks)'} aria-label={tip}>
    {order.map(z => <i key={z} className={c.zone === z ? 'on' : ''}/>)}
  </span>;
}

/** Time, half and possession over the video control: one bar on every pass. */
export function NowBar({own}: {own?: boolean}){
  useStore();
  useVideo();
  // In a window of its own (Windows ▾), the panel shows a line in its place.
  if(!own && windowOpen('control')) return <p className="lt-vc-out">Playback controls: in their own window</p>;
  const known = periodsKnown(getVideo()?.periodStarts ?? []);
  return <div className="card lt-nowbar">
    <div className="lt-nb-line">
      <span className="lt-nb-time" title={known ? 'Match time in the half' : 'Video time: no Half start markers in Veo yet'}>{clockLabel()}</span>
      <Half/>
      <Ball/>
    </div>
    <PlayBar/>
  </div>;
}

/** The video's buttons, in the match bar and the timeline window. */
export function PlayBar(){
  useStore();
  useVideo();
  // The speeds the source's player can do (a YouTube player stops at 2×).
  const rates = RATES.filter(r => getVideo()?.source?.rates.includes(r) ?? true);
  const v = getVideo();
  const playing = !!v && !v.paused;
  const jump = jumpOf(state.view);
  const todo = PASS_DEFS[state.view].kind === 'discrete' ? itemNav(state.view).left : null;
  const rate = v?.rate ?? 1;
  // −5 / +5 grey out at the video's start / end (the host clamps them too).
  const t = v ? videoNow() : 0, atStart = !v || t < 0.5, atEnd = !v || (v.duration > 0 && t > v.duration - 0.5);
  const jumpTip = jump ? jump[0]+' ('+keyFor('prevItem')+' '+keyFor('nextItem')+')' : '';
  return <div className="lt-vc">
    <div className="lt-play">
      <button data-usage="toStart" className="lt-end" onClick={() => bookend(state.view, -1)} title="Back to the start of the video, or of a half" aria-label="Back to a start"><ToStart/></button>
      {jump && <button data-usage="prevItem" className="lt-jump" onClick={() => jumpItem(state.view, -1)} title={jumpTip} aria-label="Previous">‹</button>}
      {jump && <button data-usage="nextItem" className="lt-jump" onClick={() => jumpItem(state.view, 1)} title={jumpTip} aria-label="Next">›</button>}
      {todo !== null && <button data-usage="nextTodo" className="lt-jump lt-todo" disabled={!todo} onClick={() => nextToDo(state.view)}
        title={todo ? 'Next to do ('+todo+' left), round from the start if need be ('+keyFor('nextTodo')+'; Enter too when the open item has nothing to accept)' : 'Nothing else to do'} aria-label="Next to do">››</button>}
      <button data-usage="back5" disabled={atStart} onClick={() => command('skip', -5)} title={'Back 5 s ('+keyFor('back5')+')'}>−5</button>
      <button data-usage="playPause" className="lt-pp" onClick={() => command('togglePlay')} aria-label={playing ? 'Pause' : 'Play'}
        title={(playing ? 'Pause' : 'Play')+' ('+keyFor('playPause')+')'}>{playing ? <Pause/> : <Play/>}</button>
      <button data-usage="on5" disabled={atEnd} onClick={() => command('skip', 5)} title={'On 5 s ('+keyFor('on5')+')'}>+5</button>
      <button data-usage="toEnd" className="lt-end" onClick={() => bookend(state.view, 1)} title={PASS_DEFS[state.view].lastAdded ? 'On to a half\'s start, or the last thing tagged on this pass' : 'On to a half\'s start, or as far as you\'ve played this pass'}
        aria-label={PASS_DEFS[state.view].lastAdded ? 'On to a start or the last thing tagged' : 'On to a start or how far you\'ve got'}><ToEnd/></button>
      <button data-usage="mute" className={'lt-mute'+(v?.muted ? ' active' : '')} onClick={() => command('toggleMute')} aria-label={v?.muted ? 'Unmute' : 'Mute'}
        title={v?.muted ? 'Unmute' : 'Mute'}>{v?.muted ? <Muted/> : <Sound/>}</button>
      <button data-usage="rate" className={'lt-rate'+(rate !== 1 ? ' active' : '')} onClick={() => command('rate', rates[(rates.indexOf(rate) + 1) % rates.length])}
        title={'Speed: '+rates.map(r => r+'×').join(' · ')+' (click for the next)'}>{rate}×</button>
      {PASS_DEFS[state.view].scanRestart && canScan() && <button data-usage="scan" className={'lt-scan'+(state.scan ? ' active' : '')} onClick={scanRestart}
        title={state.scan ? 'Scanning for the restart: click to stop, back to the speed from before (Restart: seen it, back a few seconds)'
          : word('scan.buttonTitle')}>⏩ Restart</button>}
    </div>
  </div>;
}

/** The match bar in a window of its own (Windows ▾ › Playback controls). */
export function ControlWindow(){
  useStore();
  useVideo();
  return <div className="lt-body lt-vc-window">
    <div className="lt-keys-head"><span>Playback · {passName(state.view)}</span></div>
    <NowBar own/>
  </div>;
}
