/* Every window detached from the Veo tab (windowDefs.ts): the panel
   itself (?kind=panel), or with another kind the timeline, the event
   list, the maps, the stats, the keys or the match bar. Each holds a copy
   of the match and the session, and talks to the tab that opened it over
   a port named for its kind (session/bus.ts portBus); the tab has the
   video, does what needs it (commands), and tells this window where the
   video is (remote-time.ts). Closing the panel's window, or Dock, puts
   the panel back on Veo's page; the others leave it where it is. */

import { startApp } from '../app';
import { subscribe } from '../store';
import { portBus } from '../session/bus';
import { remoteTime } from '../session/remote-time';
import { isWinKind, portName, WINDOWS, type WinKind } from '../windowDefs';
import { setWindowHost } from '../windows';
import { mountPanel } from './ui/Panel';
import { mountWin } from './ui/windows';
import { extWindowHost } from './windowHost';
import { listPlace, passKey } from './passes';

const params = new URLSearchParams(location.search);
const tab = Number(params.get('tab'));
const slug = params.get('slug') ?? '';
const k = params.get('kind');
const kind: WinKind = isWinKind(k) ? k : 'panel';
document.title = WINDOWS[kind].title+' · '+slug;

const host = document.getElementById('host')!;
// The panel's own styles, full width.
host.style.setProperty('--livetag-w', '100vw');

function lost(text: string){
  document.body.innerHTML = '<p style="padding:24px;font:500 15px Barlow,sans-serif;">'+text+
    ' <button style="margin-left:8px;font:600 13px Barlow,sans-serif;padding:6px 12px;border-radius:6px;cursor:pointer;">Reconnect</button></p>';
  document.querySelector('button')!.onclick = () => location.reload();
}

const port = chrome.tabs.connect(tab, {name: portName(kind)});
const bus = portBus(port, () => lost('Lost the Veo tab: it was closed, or moved to another page.'));

/* The panel's window is as wide as the panel, and wider by the list's
   column while the list is beside it. */
const SIDE_W = 360;
function followListWidth(){
  let side = false;
  subscribe(() => {
    const now = listPlace() === 'side';
    if(now === side) return;
    side = now;
    chrome.windows.getCurrent().then(w => {
      if(w.id != null && w.width != null) chrome.windows.update(w.id, {width: w.width + (now ? SIDE_W : -SIDE_W)});
    }).catch(() => {});
  });
}

startApp({timeSource: remoteTime, storage: {load: async () => null, save: () => {}, clear: () => {}}, session: {bus, role: 'follower'}, followOnly: true})
  .then(synced => {
    if(!synced){ lost('No Live Tag on the Veo tab that opened this window.'); return; }
    setWindowHost(extWindowHost(slug, tab), kind);
    if(kind !== 'panel'){ mountWin(host, kind, slug); return; }
    mountPanel(host, {veo: true, detached: true}, {hide: () => window.close()});
    followListWidth();
  });

/* The pass keys (Details' among them), with the focus anywhere in this window. */
const onKey = (e: KeyboardEvent) => {
  if(e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.composedPath()[0] as Element | undefined;
  const inField = !!target?.closest?.('input, textarea, select, [contenteditable]');
  const taken = passKey({key: e.key, shift: e.shiftKey, repeat: e.repeat, down: e.type === 'keydown', inField, onNudge: target?.id === 'ltNudgeRange'});
  if(!taken) return;
  e.preventDefault();
  e.stopPropagation();
};
for(const type of ['keydown', 'keyup', 'keypress'] as const) document.addEventListener(type, onKey, true);
