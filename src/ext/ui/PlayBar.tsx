/* The video control, on every pass: −5 s, play / pause, +5 s, sound,
   speed, and the pass's previous / next thing (as ⇧← ⇧→). With `filters`,
   what the pass plays too: all, game time, live time or its queue, each
   with its length. In a detached window the buttons are commands to the
   Veo tab. */

import { createContext, useContext } from 'react';
import { createRoot } from 'react-dom/client';
import { state } from '../../state';
import { command } from '../../session/link';
import { getVideo, videoNow } from '../../session/video';
import { fmtClock } from '../../clock';
import { useStore, useVideo } from '../../ui/hooks';
import { keyFor } from '../../keys';
import { JUMPS, PASSES, jumpItem } from '../passes';
import { PLAY_FILTERS, filterSpans, playFilter, setPlayFilter, spanLength } from '../play';
import { PANEL_CSS } from './Panel';

const RATES = [1, 1.5, 2, 3];

const Play = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>;
const Pause = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>;
const Sound = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.5v11L5 10H2z"/><path d="M11 5.2a4 4 0 0 1 0 5.6M12.8 3.4a6.5 6.5 0 0 1 0 9.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>;
const Muted = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.5v11L5 10H2z"/><path d="M11 5.5l4 5M15 5.5l-4 5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>;

function PlayFilters(){
  const view = state.view;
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

/* In the panel, ⧉ moves the control to a window of its own (the panel
   provides how); while one is open the panel shows a line in its place. */
const DetachContext = createContext<(() => void) | null>(null);
export const ControlDetach = DetachContext.Provider;

export function PlayBar({filters = false}: {filters?: boolean}){
  useStore();
  useVideo();
  const detach = useContext(DetachContext);
  const v = getVideo();
  const playing = !!v && !v.paused;
  const jump = JUMPS[state.view];
  if(detach && state.controlOut) return <p className="lt-vc-out">Video control: in its own window</p>;
  return <div className={'lt-vc'+(detach ? ' detachable' : '')}>
    {detach && <button className="lt-vc-detach" onClick={detach} title="Open the video control in a window of its own, following the pass on show">⧉</button>}
    <div className="lt-play">
      {jump && <button className="lt-jump" onClick={() => jumpItem(state.view, -1)} title={jump[0]+' ('+keyFor('prevItem')+' '+keyFor('nextItem')+')'} aria-label="Previous">‹</button>}
      <button onClick={() => command('skip', -5)} title={'Back 5 s ('+keyFor('back5')+')'}>−5 s</button>
      <button className="lt-pp" onClick={() => command('togglePlay')} aria-label={playing ? 'Pause' : 'Play'}
        title={(playing ? 'Pause' : 'Play')+' ('+keyFor('playPause')+')'}>{playing ? <Pause/> : <Play/>}</button>
      <button onClick={() => command('skip', 5)} title={'On 5 s ('+keyFor('on5')+')'}>+5 s</button>
      {jump && <button className="lt-jump" onClick={() => jumpItem(state.view, 1)} title={jump[0]+' ('+keyFor('prevItem')+' '+keyFor('nextItem')+')'} aria-label="Next">›</button>}
      <button className={'lt-mute'+(v?.muted ? ' active' : '')} onClick={() => command('toggleMute')} aria-label={v?.muted ? 'Unmute' : 'Mute'}
        title={v?.muted ? 'Unmute' : 'Mute'}>{v?.muted ? <Muted/> : <Sound/>}</button>
      <span className="lt-rates">{RATES.map(r => <button key={r} className={v?.rate === r ? 'active' : ''} onClick={() => command('rate', r)}>{r}×</button>)}</span>
    </div>
    {filters && <PlayFilters/>}
  </div>;
}

function ControlWindow(){
  useStore();
  useVideo();
  const pass = PASSES.find(([k]) => k === state.view)?.[2] ?? '';
  document.title = 'Live Tag video · '+pass;
  return <div className="lt-body lt-vc-window">
    <div className="lt-keys-head"><span>Video · {pass}</span><span className="lt-vc-time">{fmtClock(videoNow())}</span></div>
    <PlayBar filters/>
  </div>;
}

/** The control in a window of its own (panel.html?kind=control). */
export function mountControl(host: HTMLElement){
  host.style.setProperty('--livetag-w', '100vw');
  const root = host.attachShadow({mode: 'open'});
  const style = document.createElement('style');
  style.textContent = PANEL_CSS;
  root.appendChild(style);
  const box = document.createElement('div');
  box.style.display = 'contents';
  root.appendChild(box);
  createRoot(box).render(<ControlWindow/>);
}
