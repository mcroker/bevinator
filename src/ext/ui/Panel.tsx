/* The Live Tag panel in the extension: the pass stepper and each pass's
   cards. The same panel sits docked on Veo's page (content.ts) and fills
   a window detached from it (panel.tsx); the docked one can be hidden,
   the detached one docked again. */

import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { state, type View } from '../../state';
import { APP_VERSION } from '../../constants';
import { useStore, useVideo, EnvContext, useEnv, type Env } from '../../ui/hooks';
import { changed } from '../../store';
import { modeClasses } from '../../ui/WebApp';
import { HalfToggle, ResumeNote, Tabs, UndoBar } from '../../ui/Top';
import { AttackPanel, DefencePanel, ScoringPanel, SetPiecePanel } from '../../ui/TagPanels';
import { ReportPanel } from '../../ui/Report';
import { StatsWindow } from '../../ui/StatsWindow';
import { openReview } from '../../review';
import { getVideo, halvesKnown } from '../../session/video';
import { setView, toggleKeys } from '../passes';
import { KeysPane } from './Keys';
import { ControlDetach, NowBar } from './PlayBar';
import { DiscreteCard, PassBar, PTagCard, SetupCard, TagLogCard, TrackCard, VeoEvents, ViewOptions } from './Cards';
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
  /** Open the stats in a window of their own. */
  stats?(): void;
}

/* The view options (what's drawn over the video, the tab's list filter,
   what the pass plays) are a pop-over from the top bar, to
   keep the column for the pass. A tap outside closes it. */
function ViewMenu(){
  const open = state.viewOpen;
  const set = (on: boolean) => { state.viewOpen = on; changed(); };
  return <span className="lt-viewmenu">
    <button className={'lt-hide'+(open ? ' on' : '')} onClick={() => set(!open)} aria-expanded={open}
      title="What's drawn over the video, which events this tab lists, and what it plays">View ▾</button>
    {open && <>
      <div className="lt-pop-shade" onClick={() => set(false)}/>
      <div className="lt-pop"><ViewOptions/></div>
    </>}
  </span>;
}

function Head({controls}: {controls: PanelControls}){
  const env = useEnv();
  return <div className="lt-head">
    <span>Live Tag<span className="ver">V{APP_VERSION.split('.')[0]}</span></span>
    <span className="lt-head-btns">
      <ViewMenu/>
      <button className={'lt-hide'+(state.keysOpen ? ' on' : '')} onClick={toggleKeys} title="The keyboard shortcuts for this view (?)">Keys ⌨</button>
      {controls.timeline && <button className="lt-hide" onClick={controls.timeline} title="Open a timeline of the match in its own window: Track's play and every tag against the video, following it. Put it on a second screen.">Timeline ⧉</button>}
      {controls.stats && <button className="lt-hide" onClick={controls.stats} title="Open the stats in their own window: H1, H2 and the match side by side (possession, time in each zone and the rest), kept up to date as you tag. Put it on a second screen.">Stats ⧉</button>}
      {controls.detach && <button className="lt-hide" onClick={controls.detach} title="Move Live Tag to its own window, with Veo full width here. It stays in step with this tab, which keeps the video.">Detach ⧉</button>}
      <button className="lt-hide" onClick={controls.hide} title={env.detached ? 'Put Live Tag back beside the video' : 'Hide Live Tag and show Veo full width'}>{env.detached ? 'Dock ‹' : 'Hide ›'}</button>
    </span>
  </div>;
}

/* What each pass shows, under the match bar: its
   cards, in order. What it does is its definition (passes.ts PASS_DEFS). */
const PASS_CARDS: Record<View, (edit: (id: string) => void, controls: PanelControls) => ReactNode> = {
  setup: () => <SetupCard/>,
  confirm: () => <DiscreteCard view="confirm"/>,
  track: () => <TrackCard/>,
  check: () => <DiscreteCard view="check"/>,
  tag: () => <>
    <PTagCard/>
    {/* With All buttons, the catalogue's tabs. */}
    <Tabs only={['defence', 'attack', 'setpiece', 'scoring']}/>
    <DefencePanel active={state.tab === 'defence'}/>
    <AttackPanel active={state.tab === 'attack'}/>
    <SetPiecePanel active={state.tab === 'setpiece'}/>
    <ScoringPanel active={state.tab === 'scoring'}/>
    <TagLogCard/>
  </>,
  review: () => <DiscreteCard view="review"/>,
  rucks: () => <DiscreteCard view="rucks"/>,
  players: () => <DiscreteCard view="players"/>,
  stats: (edit, controls) => <ReportPanel active onEdit={edit} popOut={controls.stats}/>,
};

function Panel({controls}: {controls: PanelControls}){
  useStore();
  useVideo();
  const v = state.view;
  const cls = 'app veo-mode'+modeClasses()+' '+v+'-view'+(state.allTags ? ' all-tags' : '')
    +(halvesKnown(getVideo()?.halfStarts ?? []) ? '' : ' no-halves')+(getVideo()?.cam ? ' has-camera' : '');
  const edit = (id: string) => { openReview(id); setView('review'); };
  return <><div className="lt-body"><div className="lt-scroll">
    <Head controls={controls}/>
    <div className={cls}>
      <PassBar/>
      <header><div className="meta-inputs"><HalfToggle/></div></header>
      <ResumeNote/>
      <NowBar/>
      <div className="viewnote">Match view — showing H1 and H2 combined. Tagging is disabled here because every event has to belong to a half; switch back to H1 or H2 to carry on tagging.</div>
      {PASS_CARDS[v](edit, controls)}
      <VeoEvents/>
    </div>
    <UndoBar/>
  </div>
  {state.keysOpen && <KeysPane detach={controls.keys}/>}
  </div>
  {controls.show && <button className="lt-tab" onClick={controls.show} title="Show Live Tag">Live Tag</button>}
  </>;
}

/** A shadow root on `host` with the panel's styles, and a box in it to render into. */
function shadow(host: HTMLElement, css: string){
  const root = host.attachShadow({mode: 'open'});
  const style = document.createElement('style');
  style.textContent = css;
  root.appendChild(style);
  const box = document.createElement('div');
  box.style.display = 'contents';
  root.appendChild(box);
  return {root, box};
}

/** One of the windows opened from the panel (the timeline, keys, video
    control, stats): `node` full width, in the panel's styles plus `css`. */
export function mountWindow(host: HTMLElement, node: ReactNode, css = ''){
  host.style.setProperty('--livetag-w', '100vw');
  createRoot(shadow(host, PANEL_CSS + css).box).render(node);
}

export function mountStatsWindow(host: HTMLElement){
  mountWindow(host, <StatsWindow/>);
}

/** The panel in a shadow root on `host`, styled as the docked panel. */
export function mountPanel(host: HTMLElement, env: Env, controls: PanelControls): {root: ShadowRoot; react: Root} {
  const {root, box} = shadow(host, PANEL_CSS);
  const react = createRoot(box);
  react.render(<EnvContext.Provider value={env}><ControlDetach value={controls.control ?? null}><Panel controls={controls}/></ControlDetach></EnvContext.Provider>);
  return {root, react};
}
