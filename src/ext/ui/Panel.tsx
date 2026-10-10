/* The Live Tag panel in the extension: the pass stepper and each pass's
   cards. The same panel sits docked on Veo's page (content.ts) and fills
   a window detached from it (panel.tsx); the docked one can be hidden,
   the detached one docked again. */

import { createRoot, type Root } from 'react-dom/client';
import { state } from '../../state';
import { useStore, useVideo, EnvContext, useEnv, type Env } from '../../ui/hooks';
import { modeClasses } from '../../ui/WebApp';
import { HalfToggle, ResumeNote, Tabs, TimeBar, UndoBar } from '../../ui/Top';
import { AttackPanel, DefencePanel, ScoringPanel, SetPiecePanel } from '../../ui/TagPanels';
import { ReviewPanel } from '../../ui/Review';
import { MapsPanel } from '../../ui/Maps';
import { StatsPanel } from '../../ui/Stats';
import { openReview } from '../../review';
import { getVideo, halvesKnown } from '../../session/video';
import { setView, possTracked, toggleKeys } from '../passes';
import { KeysPane } from './Keys';
import { ControlDetach } from './PlayBar';
import { MeasureCard, PassBar, PassPlayback, PlayersCard, PTagCard, RucksCard, SetupCard, TagLogCard, TrackCard, VeoEvents, VideoMapBar, VideoOverlay } from './Cards';
import appCss from '../../styles.css?inline';
import extCss from '../ext.css?inline';

/* styles.css is written for a whole page. In a shadow root :root and body
   match nothing, and viewport media queries would see the full-width Veo
   window rather than our narrow column — so they become container queries
   on the panel itself. */
export const PANEL_CSS = appCss
  .replace(/:root\s*\{/g, ':host{')
  .replace(/(^|\})\s*body\s*\{/g, '$1 .lt-body{')
  .replace(/@media\s*\(max-width/g, '@container (max-width')
  + extCss;

export interface PanelControls {
  /** Docked: hide the panel (Veo full width). Detached: dock it again. */
  hide(): void;
  /** Docked: move the panel to its own window. */
  detach?(): void;
  /** Docked and hidden: the tab on the right edge brings it back. */
  show?(): void;
  /** Open the timeline in a window of its own. */
  timeline?(): void;
  /** Open the keys pane in a window of its own. */
  keys?(): void;
  /** Open the video control in a window of its own. */
  control?(): void;
}

function Head({controls}: {controls: PanelControls}){
  const env = useEnv();
  return <div className="lt-head">
    <span>Live Tag<span className="ver">V12</span></span>
    <span className="lt-head-btns">
      <button className={'lt-hide'+(state.keysOpen ? ' on' : '')} onClick={toggleKeys} title="The keyboard shortcuts for this view (?)">Keys ⌨</button>
      {controls.timeline && <button className="lt-hide" onClick={controls.timeline} title="Open a timeline of the match in its own window: Track's play and every tag against the video, following it. Put it on a second screen.">Timeline ⧉</button>}
      {controls.detach && <button className="lt-hide" onClick={controls.detach} title="Move Live Tag to its own window, with Veo full width here. It stays in step with this tab, which keeps the video.">Detach ⧉</button>}
      <button className="lt-hide" onClick={controls.hide} title={env.detached ? 'Put Live Tag back beside the video' : 'Hide Live Tag and show Veo full width'}>{env.detached ? 'Dock ‹' : 'Hide ›'}</button>
    </span>
  </div>;
}

function Panel({controls}: {controls: PanelControls}){
  useStore();
  useVideo();
  const v = state.view;
  const tag = v === 'tag';
  const cls = 'app veo-mode'+modeClasses()+' '+v+'-view'+(possTracked() ? ' poss-tag' : '')+(state.allTags ? ' all-tags' : '')
    +(halvesKnown(getVideo()?.halfStarts ?? []) ? '' : ' no-halves')+(getVideo()?.cam ? ' has-camera' : '');
  const edit = (id: string) => { openReview(id); setView('review'); };
  return <><div className="lt-body"><div className="lt-scroll">
    <Head controls={controls}/>
    <div className={cls}>
      <PassBar/>
      <header><div className="meta-inputs"><HalfToggle/></div></header>
      <ResumeNote/>
      <div className="topstrip"><TimeBar/></div>
      <VideoOverlay/>
      <PassPlayback/>
      {v === 'players' && <PlayersCard/>}
      {v === 'rucks' && <RucksCard/>}
      {v === 'measure' && <MeasureCard/>}
      {v === 'track' && <TrackCard/>}
      {v === 'setup' && <SetupCard/>}
      <div className="viewnote">Match view — showing H1 and H2 combined. Tagging is disabled here because every event has to belong to a half; switch back to H1 or H2 to carry on tagging.</div>
      {tag && <PTagCard/>}
      <Tabs only={['defence', 'attack', 'setpiece', 'scoring']}/>
      <DefencePanel active={tag && state.tab === 'defence'}/>
      <AttackPanel active={tag && state.tab === 'attack'}/>
      <SetPiecePanel active={tag && state.tab === 'setpiece'}/>
      <ScoringPanel active={tag && state.tab === 'scoring'}/>
      {tag && <TagLogCard/>}
      <ReviewPanel active={v === 'review'}/>
      {/* The maps sit under Locate. */}
      <MapsPanel active={v === 'measure'}><VideoMapBar/></MapsPanel>
      <StatsPanel active={v === 'stats'} onEdit={edit}/>
      <VeoEvents/>
    </div>
    <UndoBar/>
  </div>
  {state.keysOpen && <KeysPane detach={controls.keys}/>}
  </div>
  {controls.show && <button className="lt-tab" onClick={controls.show} title="Show Live Tag">Live Tag</button>}
  </>;
}

/** The panel in a shadow root on `host`, styled as the docked panel. */
export function mountPanel(host: HTMLElement, env: Env, controls: PanelControls): {root: ShadowRoot; react: Root} {
  const root = host.attachShadow({mode: 'open'});
  const style = document.createElement('style');
  style.textContent = PANEL_CSS;
  root.appendChild(style);
  const box = document.createElement('div');
  box.style.display = 'contents';
  root.appendChild(box);
  const react = createRoot(box);
  react.render(<EnvContext.Provider value={env}><ControlDetach value={controls.control ?? null}><Panel controls={controls}/></ControlDetach></EnvContext.Provider>);
  return {root, react};
}
