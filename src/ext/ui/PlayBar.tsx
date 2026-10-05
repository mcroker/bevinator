/* Playback for the passes, which are quickest done at speed. In a
   detached window the buttons are commands to the Veo tab. */

import { command } from '../../session/link';
import { getVideo } from '../../session/video';
import { state } from '../../state';
import { useVideo } from '../../ui/hooks';

const RATES = [1, 1.5, 2, 3];

const Play = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>;
const Pause = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>;
const Sound = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.5v11L5 10H2z"/><path d="M11 5.2a4 4 0 0 1 0 5.6M12.8 3.4a6.5 6.5 0 0 1 0 9.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>;
const Muted = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.5v11L5 10H2z"/><path d="M11 5.5l4 5M15 5.5l-4 5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>;

export function PlayBar(){
  useVideo();
  const v = getVideo();
  const playing = !!v && !v.paused;
  const view = state.view;
  return <div className="lt-play">
    <button onClick={() => command('skip', -5)} title="Back 5 s (←)">−5 s</button>
    <button className="lt-pp" onClick={() => command('togglePlay')} aria-label={playing ? 'Pause' : 'Play'}
      title={(playing ? 'Pause' : 'Play')+(view === 'track' ? ' (P)' : ' (Space)')}>{playing ? <Pause/> : <Play/>}</button>
    <button onClick={() => command('skip', 5)} title="On 5 s (→)">+5 s</button>
    <button className={'lt-mute'+(v?.muted ? ' active' : '')} onClick={() => command('toggleMute')} aria-label={v?.muted ? 'Unmute' : 'Mute'}
      title={(v?.muted ? 'Unmute' : 'Mute')+(view === 'tag' || view === 'players' ? '' : ' (M)')}>{v?.muted ? <Muted/> : <Sound/>}</button>
    <span className="lt-rates">{RATES.map(r => <button key={r} className={v?.rate === r ? 'active' : ''} onClick={() => command('rate', r)}>{r}×</button>)}</span>
  </div>;
}
