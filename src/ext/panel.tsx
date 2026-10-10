/* Live Tag detached from the Veo tab: the same panel, in its own window,
   holding a copy of the match and the session. It talks to the tab that
   opened it over a port (session/bus.ts portBus); the tab has the video,
   and does what needs it (commands), and tells this window where the
   video is (remote-time.ts). Closing the window, or Dock, puts the panel
   back on Veo's page. With ?kind=timeline it is the timeline instead
   (ui/Timeline.tsx), with ?kind=keys the keys pane (ui/Keys.tsx), and with
   ?kind=control the video control (ui/PlayBar.tsx); the panel then stays
   where it is. */

import { startApp } from '../app';
import { state } from '../state';
import { portBus } from '../session/bus';
import { remoteTime } from '../session/remote-time';
import { mountPanel } from './ui/Panel';
import { mountTimeline } from './ui/Timeline';
import { mountKeys } from './ui/Keys';
import { mountControl } from './ui/PlayBar';
import { passKey } from './passes';
import { reviewKey } from '../review';

const params = new URLSearchParams(location.search);
const tab = Number(params.get('tab'));
const slug = params.get('slug') ?? '';
// The same page serves the timeline window (kind=timeline), the keys (kind=keys) and the video control (kind=control).
const kind = params.get('kind');
const timeline = kind === 'timeline', keys = kind === 'keys', control = kind === 'control';
document.title = (timeline ? 'Live Tag timeline · ' : keys ? 'Live Tag keys' : control ? 'Live Tag video' : 'Live Tag · ')+slug;

const host = document.getElementById('host')!;
// The panel's own styles, full width.
host.style.setProperty('--livetag-w', '100vw');

function lost(text: string){
  document.body.innerHTML = '<p style="padding:24px;font:500 15px Barlow,sans-serif;">'+text+
    ' <button style="margin-left:8px;font:600 13px Barlow,sans-serif;padding:6px 12px;border-radius:6px;cursor:pointer;">Reconnect</button></p>';
  document.querySelector('button')!.onclick = () => location.reload();
}

const port = chrome.tabs.connect(tab, {name: timeline ? 'livetag-timeline' : keys ? 'livetag-keys' : control ? 'livetag-control' : 'livetag'});
const bus = portBus(port, () => lost('Lost the Veo tab: it was closed, or moved to another page.'));

startApp({timeSource: remoteTime, storage: {load: async () => null, save: () => {}, clear: () => {}}, session: {bus, role: 'follower'}, followOnly: true})
  .then(synced => {
    if(!synced){ lost('No Live Tag on the Veo tab that opened this window.'); return; }
    if(timeline) mountTimeline(host);
    else if(keys) mountKeys(host);
    else if(control) mountControl(host);
    else mountPanel(host, {veo: true, detached: true}, {
      hide: () => window.close(),
      timeline: () => { chrome.runtime.sendMessage({open: slug, kind: 'timeline', tab}).catch(() => {}); },
      keys: () => { chrome.runtime.sendMessage({open: slug, kind: 'keys', tab}).catch(() => {}); },
      control: () => { chrome.runtime.sendMessage({open: slug, kind: 'control', tab}).catch(() => {}); },
    });
  });

/* The pass keys, and Review's, with the focus anywhere in this window. */
const onKey = (e: KeyboardEvent) => {
  if(e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.composedPath()[0] as Element | undefined;
  const inField = !!target?.closest?.('input, textarea, select, [contenteditable]');
  const taken = passKey({key: e.key, shift: e.shiftKey, repeat: e.repeat, down: e.type === 'keydown', inField, onNudge: target?.id === 'ltNudgeRange'})
    || (e.type === 'keydown' && !inField && state.view === 'review' && reviewKey(e.key, e.shiftKey));
  if(!taken) return;
  e.preventDefault();
  e.stopPropagation();
};
for(const type of ['keydown', 'keyup', 'keypress'] as const) document.addEventListener(type, onKey, true);
