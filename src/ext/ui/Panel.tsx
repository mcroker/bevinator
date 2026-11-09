/* The Live Tag panel in the extension: the pass stepper and each pass's
   cards. The same panel sits docked on Veo's page (content.ts) and fills
   a window detached from it (panel.tsx); the docked one can be hidden,
   the detached one docked again. */

import { periodList, usualWords } from '../../periods';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { state, type Tab, type View } from '../../state';
import { sport } from '../../sports';
import { APP_VERSION } from '../../constants';
import { useStore, useVideoSelect, EnvContext, useEnv, type Env } from '../../ui/hooks';
import { changed } from '../../store';
import { modeClasses } from '../../ui/WebApp';
import { HalfToggle, ResumeNote, Tabs, UndoBar } from '../../ui/Top';
import { TagPanels } from '../../ui/TagPanels';
import { ReportPanel } from '../../ui/Report';
import { openReview } from '../../review';
import { getVideo, periodsKnown } from '../../session/video';
import { PASS_DEFS, listPlace, setView, toggleKeys, toggleListSide } from '../passes';
import { KeysPane } from './Keys';
import { NowBar } from './PlayBar';
import { DiscreteCard, ListPane, PassBar, PTagCard, SetupCard, TrackCard, VeoEvents, ViewOptions } from './Cards';
import { WINDOWS, WIN_KINDS } from '../../windowDefs';
import { closeWindow, openWindow, windowOpen } from '../../windows';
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

/* Every other window (the timeline, the list, the maps, …) opens from
   Windows ▾, the same way in every build (windows.ts). */
export interface PanelControls {
  /** Docked: hide the panel (Veo full width). Detached: dock it again. */
  hide(): void;
  /** Docked and hidden: the tab on the right edge brings it back. */
  show?(): void;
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

/* Every window beside the panel, in one menu: lit while open (choosing
   it again brings it to the front), ✕ to close it. */
function WindowsMenu(){
  const open = state.windowsMenu;
  const set = (on: boolean) => { state.windowsMenu = on; changed(); };
  return <span className="lt-viewmenu">
    <button className={'lt-hide'+(open ? ' on' : '')} onClick={() => set(!open)} aria-expanded={open}
      title="Open the timeline, the event list, the maps, the stats, the keys or the playback controls in a window of its own">Windows ▾</button>
    {open && <>
      <div className="lt-pop-shade" onClick={() => set(false)}/>
      <div className="lt-pop lt-winmenu">{WIN_KINDS.filter(k => WINDOWS[k].menu).map(k => {
        const on = windowOpen(k);
        return <div key={k} className={'lt-winrow'+(on ? ' on' : '')}>
          <button className="lt-winopen" onClick={() => { set(false); openWindow(k); }} title={WINDOWS[k].tip+(on ? ' (open: bring it to the front)' : '')}>
            {WINDOWS[k].name}<span>{on ? 'open ↗' : '⧉'}</span></button>
          {on && <button className="lt-winclose" onClick={() => closeWindow(k)} title={'Close the '+WINDOWS[k].name.toLowerCase()+' window'}>✕</button>}
        </div>;
      })}</div>
    </>}
  </span>;
}

/* List ◧: the event list beside the panel, or not (a discrete pass's
   starts hidden, a continuous one's under the pad). In a window, it
   brings that to the front. */
function ListButton(){
  const place = listPlace();
  if(PASS_DEFS[state.view].kind === 'special') return null;
  return <button className={'lt-hide'+(place === 'side' || place === 'out' ? ' on' : '')} onClick={() => place === 'out' ? openWindow('list') : toggleListSide()}
    title={place === 'out' ? 'The list is in its own window: bring it to the front' : place === 'side' ? 'Put the list away from beside the panel' : 'Show the event list beside the panel'}>List ◧</button>;
}

function Head({controls}: {controls: PanelControls}){
  const env = useEnv();
  return <div className="lt-head">
    <span>Live Tag<span className="ver">V{APP_VERSION.split('.')[0]}</span></span>
    <span className="lt-head-btns">
      <ListButton/>
      <ViewMenu/>
      <WindowsMenu/>
      <button className={'lt-hide'+(state.keysOpen ? ' on' : '')} onClick={toggleKeys} title="The keyboard shortcuts for this view (?)">Keys ⌨</button>
      {!env.detached && <button className="lt-hide" onClick={() => openWindow('panel')} title="Move Live Tag to its own window, with Veo full width here. It stays in step with this tab, which keeps the video.">Detach ⧉</button>}
      <button className="lt-hide" onClick={controls.hide} title={env.detached ? 'Put Live Tag back beside the video' : 'Hide Live Tag and show Veo full width'}>{env.detached ? 'Dock ‹' : 'Hide ›'}</button>
    </span>
  </div>;
}

/* What each pass shows, under the match bar: its
   cards, in order. What it does is its definition (passes.ts PASS_DEFS). */
const PASS_CARDS: Record<View, (edit: (id: string) => void) => ReactNode> = {
  setup: () => <SetupCard/>,
  confirm: () => <DiscreteCard view="confirm"/>,
  track: () => <TrackCard/>,
  check: () => <DiscreteCard view="check"/>,
  tag: () => <>
    <PTagCard/>
    {/* With All buttons, the catalogue's tabs. */}
    <Tabs only={Object.keys(sport().webPanels) as Tab[]}/>
    <TagPanels/>
  </>,
  review: () => <DiscreteCard view="review"/>,
  rucks: () => <DiscreteCard view="rucks"/>,
  players: () => <DiscreteCard view="players"/>,
  stats: edit => <ReportPanel active onEdit={edit} popOut={() => openWindow('stats')}/>,
};

function Panel({controls}: {controls: PanelControls}){
  useStore();
  /* Only what the root reads of the video: the whole panel redrew on every
     time update (about five a second while playing). What follows the
     video subscribes itself (useVideo: the cards, the pad, the lists, the
     match bar). */
  useVideoSelect(() => periodsKnown(getVideo()?.periodStarts ?? []) + '|' + !!getVideo()?.cam);
  const v = state.view;
  const cls = 'app veo-mode'+modeClasses()+' '+v+'-view'+(state.allTags ? ' all-tags' : '')
    +(periodsKnown(getVideo()?.periodStarts ?? []) ? '' : ' no-halves')+(getVideo()?.cam ? ' has-camera' : '');
  const edit = (id: string) => { openReview(id); setView('review'); };
  const place = listPlace(v);
  // The panel is the screen's height: the header and the match bar at the
  // top, Undo last at the bottom, the pass between; only the event list
  // scrolls (Setup's and Report's pages scroll in their place).
  return <><div className={'lt-body lt-panel'+(place === 'side' ? ' lt-side' : '')}><div className="lt-main">
    <Head controls={controls}/>
    <div className={cls}>
      <PassBar/>
      <header><div className="meta-inputs"><HalfToggle/></div></header>
      <ResumeNote/>
      <NowBar/>
      <div className="viewnote">{'Match view — showing '+periodList('and')+' combined. Tagging is disabled here because every event has to belong to a '+usualWords(1).noun+'; switch back to '+periodList()+' to carry on tagging.'}</div>
      <div className={'lt-pass lt-pass-'+PASS_DEFS[v].kind}>
        {PASS_CARDS[v](edit)}
        {place === 'below' && <ListPane view={v} where="below"/>}
        {place === 'out' && PASS_DEFS[v].kind === 'continuous' && <p className="lt-vc-out">Event list: in its own window</p>}
      </div>
      <VeoEvents/>
    </div>
    <UndoBar/>
    {state.keysOpen && <KeysPane/>}
  </div>
  {place === 'side' && <div className={'lt-sidelist app veo-mode'+modeClasses()+' '+v+'-view'}><ListPane view={v} where="side"/></div>}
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

/** A window beside the panel (ui/windows.tsx mountWin): `node` full
    width, in the panel's styles plus `css`. */
export function mountWindow(host: HTMLElement, node: ReactNode, css = ''){
  host.style.setProperty('--livetag-w', '100vw');
  createRoot(shadow(host, PANEL_CSS + css).box).render(node);
}


/** The panel in a shadow root on `host`, styled as the docked panel. */
export function mountPanel(host: HTMLElement, env: Env, controls: PanelControls): {root: ShadowRoot; react: Root} {
  const {root, box} = shadow(host, PANEL_CSS);
  const react = createRoot(box);
  react.render(<EnvContext.Provider value={env}><Panel controls={controls}/></EnvContext.Provider>);
  return {root, react};
}
