/* Dev only (npm run dev, then /harness.html): the extension's panel
   without Veo. A fake video clock stands in for the <video>, as the host;
   /harness.html?follower opens a window that follows it, as a detached
   window follows the Veo tab (over a BroadcastChannel instead of a port),
   and /harness.html?follower&kind=<kind> any of the other windows
   (windowDefs.ts: timeline, list, map, stats, keys, control), as
   Windows ▾ opens them.
   Not part of either build. */

import { startApp } from '../app';
import { state } from '../state';
import { changed, subscribe } from '../store';
import { suggestFromTrack } from '../engines';
import type { TimeSource, TrackMark } from '../types';
import { setExternalMarks } from '../track';
import { broadcastBus } from '../session/bus';
import { onCommand, postVideo } from '../session/link';
import { remoteTime } from '../session/remote-time';
import { videoLabelAt } from '../session/video';
import { mountPanel } from '../ext/ui/Panel';
import { mountWin } from '../ext/ui/windows';
import { WINDOWS, isWinKind, type WinKind } from '../windowDefs';
import { setWindowHost, type WindowHost } from '../windows';
import { listPlace, openingPass, passKey, watchScan } from '../ext/passes';
import { fixTagMode } from '../tagging';
import { createPlayFollower } from '../ext/play';
import { startPad } from '../ext/pad';
import { padSocket } from '../padLink';

const params = new URLSearchParams(location.search);
const follower = params.has('follower');
const k = params.get('kind');
const kind: WinKind | null = follower ? (isWinKind(k) ? k : 'panel') : null;
const fake = {t: 0, paused: true, rate: 1, muted: false, at: Date.now()};
const now = () => fake.paused ? fake.t : fake.t + (Date.now() - fake.at) / 1000 * fake.rate;
const DURATION = 5400;
const set = (t: number) => { fake.t = Math.min(DURATION, Math.max(0, t)); fake.at = Date.now(); };
// The halves as the Veo tab has them: H1's start as corrected in Confirm.
const starts = () => [state.veoTimes['veo-half-600'] ?? 60, 2700];
const send = () => postVideo({t: now(), at: Date.now(), paused: fake.paused, rate: fake.rate, muted: fake.muted, duration: DURATION,
  halfStarts: starts(), markers: [{label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420}], cam: null, noCam: true});

const fakeTime: TimeSource = {
  seconds: now, label: () => videoLabelAt(now(), starts()), labelAt: t => videoLabelAt(t, starts()),
  seek: s => { set(s); send(); }, play: () => { set(now()); fake.paused = false; send(); }, pause: () => { set(now()); fake.paused = true; send(); },
  playing: () => !fake.paused, half: () => now() >= 2700 ? 2 : 1,
};

if(!follower){
  onCommand('seek', (s: number) => fakeTime.seek(s));
  onCommand('play', () => fakeTime.play!());
  onCommand('pause', () => fakeTime.pause!());
  onCommand('togglePlay', () => fake.paused ? fakeTime.play!() : fakeTime.pause!());
  onCommand('skip', (d: number) => fakeTime.seek(now() + d));
  // Track's ⇧← ⇧→, over the fake markers (no Veo delays here).
  onCommand('nextVeoEvent', (d: number) => {
    const ts = [300, 420], t = now();
    const to = d < 0 ? ts.filter(x => x - 3 < t - 1).pop() : ts.find(x => x > t + 3.5);
    if(to !== undefined){ fakeTime.seek(to - 3); fakeTime.play!(); }
  });
  onCommand('rate', (r: number) => { set(now()); fake.rate = r; send(); });
  onCommand('toggleMute', () => { fake.muted = !fake.muted; send(); });
  // What each pass plays, as on Veo.
  const followPlay = createPlayFollower(s => fakeTime.seek(s), () => fakeTime.pause!());
  setInterval(() => {
    document.getElementById('fakevideo')!.textContent = 'video '+now().toFixed(1)+' s'+(fake.paused ? ' (paused)' : '');
    if(fake.paused) return;
    send();
    watchScan();
    followPlay(now(), true, DURATION);
  }, 250);
}

/* Windows as Windows ▾ opens them, each named for its kind (so asking
   again finds the open one). No ports here, as the Veo tab has: the host
   counts them from what they announce. */
const harnessWindows: WindowHost = {
  open: kind => {
    const size = WINDOWS[kind].size, s = size === 'strip' ? {width: 1400, height: 380} : size;
    window.open('/harness.html?follower&kind='+kind, 'livetag-'+kind, 'popup,width='+s.width+',height='+s.height);
  },
  raise: () => window.focus(),
  countsAnnounced: true,
};

startApp({timeSource: follower ? remoteTime : fakeTime, storage: {load: async () => null, save: () => {}, clear: () => {}},
  session: {bus: broadcastBus('livetag-harness'), role: follower ? 'follower' : 'host'}, followOnly: follower}).then(ok => {
  if(follower && !ok){ document.body.textContent = 'No harness host open.'; return; }
  fixTagMode('detailed');
  if(!follower){ state.view = 'tag'; send(); }
  // The StreamDock pad, if its plugin is running: straight to it from here.
  if(!follower) startPad(padSocket());
  const host = document.getElementById('host')!;
  setWindowHost(harnessWindows, kind);
  if(kind && kind !== 'panel'){ mountWin(host, kind); return; }
  if(follower) host.style.setProperty('--livetag-w', '100vw');
  // Docked, the host is the panel's width, and wider with the list beside it.
  else subscribe(() => host.style.setProperty('--livetag-w', listPlace() === 'side' ? '800px' : '440px'));
  mountPanel(host, {veo: true, detached: follower}, {hide: () => { if(follower) window.close(); }});
  // The fake markers as Veo's marks (content.ts readVeo), so Confirm has
  // something to ask about. Dismissed ones go, as in the Veo tab.
  const veo: TrackMark[] = [
    {id: 'veo-half-600', kind: 'period', value: 'start', half: 1, t: 60, time: '00:00'},
    {id: 'veo-lo-3000', kind: 'ball', value: 'live', how: 'throw', half: 1, t: 303, time: '04:03'},
    {id: 'veo-sc-4200', kind: 'ball', value: 'live', how: 'feed', half: 1, t: 423, time: '06:03'},
    {id: 'veo-score-5000', kind: 'ball', value: 'dead', label: 'Try', half: 1, t: 503, time: '07:23'},
    {id: 'veo-score-5600', kind: 'ball', value: 'dead', label: 'Conversion', half: 1, t: 563, time: '08:23'},
  ];
  // Corrected in Confirm as the Veo tab does (state.veoTimes), keeping Veo's own time.
  let dis: string | null = null;
  const applyVeo = () => {
    const sig = state.dismissed.join()+JSON.stringify(state.veoTimes);
    if(sig === dis) return;
    dis = sig;
    setExternalMarks(veo.filter(m => !state.dismissed.includes(m.id))
      .map(m => state.veoTimes[m.id] == null ? m : {...m, t: state.veoTimes[m.id], veoT: m.t}));
    send();
  };
  // The pass to open on, as the Veo tab picks it; with no names to keep
  // and no camera, the harness counts Setup as done.
  if(!follower){ applyVeo(); openingPass(true); changed(); }
  // As the Veo tab does: the host keeps the suggestions and app-made events
  // (goal kicks) in line with every change.
  subscribe(() => { if(follower) return; applyVeo(); if(suggestFromTrack()) changed(); });
});

document.addEventListener('keydown', e => {
  if(e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.composedPath()[0] as Element | undefined;
  const inField = !!target?.closest?.('input, textarea, select');
  if(passKey({key: e.key, shift: e.shiftKey, repeat: e.repeat, down: true, inField, onNudge: target?.id === 'ltNudgeRange'})){ e.preventDefault(); e.stopPropagation(); }
}, true);
