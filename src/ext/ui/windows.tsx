/* What each window beside the panel shows (the kinds are windowDefs.ts),
   and the one way they mount: in a shadow root filling the window, in the
   panel's styles, titled from their row and following the pass where it
   says. A new window is a row there and a root here. */

import type { ReactNode } from 'react';
import { state } from '../../state';
import { subscribe } from '../../store';
import { useStore } from '../../ui/hooks';
import { modeClasses } from '../../ui/WebApp';
import { StatsWindow } from '../../ui/StatsWindow';
import { WINDOWS, type WinKind } from '../../windowDefs';
import { passName } from '../passes';
import { mountWindow } from './Panel';
import { ListPane, MapWindow } from './Cards';
import { KeysWindow } from './Keys';
import { ControlWindow } from './PlayBar';
import { Timeline, tlCss } from './Timeline';

/** The pass's event list (Windows ▾ › Event list), following the pass on show. */
function ListWindow(){
  useStore();
  return <div className="lt-body lt-win lt-list-window">
    <div className={'app veo-mode'+modeClasses()+' '+state.view+'-view'}><ListPane view={state.view} where="window"/></div>
  </div>;
}

const ROOTS: Record<Exclude<WinKind, 'panel'>, {node: () => ReactNode; css?: string}> = {
  timeline: {node: () => <Timeline/>, css: tlCss},
  list: {node: () => <ListWindow/>},
  map: {node: () => <MapWindow/>},
  stats: {node: () => <StatsWindow/>},
  keys: {node: () => <KeysWindow/>},
  control: {node: () => <ControlWindow/>},
};

/** A window of this kind on `host`. `slug`: the match, for its title. */
export function mountWin(host: HTMLElement, kind: Exclude<WinKind, 'panel'>, slug = ''){
  const def = WINDOWS[kind], root = ROOTS[kind];
  const title = () => { const of = def.followsPass ? passName(state.view) : slug; document.title = def.title+(of ? ' · '+of : ''); };
  title();
  // The rest keep theirs (the stats' names their teams).
  if(def.followsPass) subscribe(title);
  mountWindow(host, root.node(), (root.css ?? '') + (def.fit ? FIT_CSS : ''));
  if(def.fit) fitWindow(host);
}

/* A window sized to what it shows: its body takes its natural height (up
   to the window's, then scrolls) and the window follows it, up to the
   screen's height. */
const FIT_CSS = ':host{ bottom: auto; } .lt-body{ height: auto; max-height: 100vh; overflow-y: auto; }';

function fitWindow(host: HTMLElement){
  let queued = false, last = 0;
  const ro = new ResizeObserver(() => queue());
  const fit = () => {
    queued = false;
    const body = host.shadowRoot?.querySelector<HTMLElement>('.lt-body');
    if(!body) return queue();
    for(const c of body.children) ro.observe(c);
    const chrome_ = window.outerHeight - window.innerHeight;
    const want = Math.min(screen.availHeight, Math.ceil(body.scrollHeight) + chrome_);
    if(Math.abs(want - last) < 3 && Math.abs(want - window.outerHeight) < 3) return;
    last = want;
    // An extension page sizes its own window; a page opened by script can resize itself.
    const ext = typeof chrome !== 'undefined' ? chrome.windows : undefined;
    if(ext) ext.update(ext.WINDOW_ID_CURRENT, {height: want}).catch(() => {});
    else window.resizeTo(window.outerWidth, want);
  };
  const queue = () => { if(!queued){ queued = true; requestAnimationFrame(fit); } };
  subscribe(queue);
  queue();
}
