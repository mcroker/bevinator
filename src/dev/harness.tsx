/* Dev only (npm run dev, then /harness.html): the extension's panel
   without Veo. A fake video clock stands in for the <video>, as the host;
   /harness.html?follower opens a window that follows it, as a detached
   window follows the Veo tab (over a BroadcastChannel instead of a port),
   /harness.html?follower&timeline is the timeline window and
   /harness.html?follower&keys the keys window and
   /harness.html?follower&control the video control's.
   Not part of either build. */

import { startApp } from '../app';
import { state } from '../state';
import { changed, subscribe } from '../store';
import { suggestFromTrack } from '../infer';
import type { TimeSource } from '../types';
import { broadcastBus } from '../session/bus';
import { onCommand, postVideo } from '../session/link';
import { remoteTime } from '../session/remote-time';
import { videoLabelAt } from '../session/video';
import { mountPanel } from '../ext/ui/Panel';
import { mountTimeline } from '../ext/ui/Timeline';
import { mountKeys } from '../ext/ui/Keys';
import { mountControl } from '../ext/ui/PlayBar';
import { passKey, watchWhistles } from '../ext/passes';
import { reviewKey, reviewPlayback } from '../review';
import { fixTagMode } from '../tagging';
import { createPlayFollower } from '../ext/play';

const follower = location.search.includes('follower');
const timeline = follower && location.search.includes('timeline');
const keys = follower && location.search.includes('keys');
const control = follower && location.search.includes('control');
const fake = {t: 0, paused: true, rate: 1, muted: false, at: Date.now()};
const now = () => fake.paused ? fake.t : fake.t + (Date.now() - fake.at) / 1000 * fake.rate;
const set = (t: number) => { fake.t = Math.max(0, t); fake.at = Date.now(); };
const DURATION = 5400;
const send = () => postVideo({t: now(), at: Date.now(), paused: fake.paused, rate: fake.rate, muted: fake.muted, duration: DURATION,
  halfStarts: [60, 2700], markers: [{label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420}], cam: null});

const fakeTime: TimeSource = {
  seconds: now, label: () => videoLabelAt(now(), [60, 2700]), labelAt: t => videoLabelAt(t, [60, 2700]),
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
    watchWhistles(now());
    followPlay(now(), true, DURATION);
    if(state.view === 'review') reviewPlayback(now(), true);
  }, 250);
}

/* The control's window. No port to watch here, as the Veo tab has, so
   whether it's still open is polled. */
function openControl(){
  const w = window.open('/harness.html?follower&control', '_blank', 'popup,width=480,height=190');
  if(!w) return;
  state.controlOut = true;
  changed();
  const poll = setInterval(() => { if(w.closed){ clearInterval(poll); state.controlOut = false; changed(); } }, 500);
}

startApp({timeSource: follower ? remoteTime : fakeTime, storage: {load: async () => null, save: () => {}, clear: () => {}},
  session: {bus: broadcastBus('livetag-harness'), role: follower ? 'follower' : 'host'}, followOnly: follower}).then(ok => {
  if(follower && !ok){ document.body.textContent = 'No harness host open.'; return; }
  fixTagMode('detailed');
  if(!follower){ state.view = 'tag'; send(); }
  const host = document.getElementById('host')!;
  if(timeline){ mountTimeline(host); return; }
  if(keys){ mountKeys(host); return; }
  if(control){ mountControl(host); return; }
  if(follower) host.style.setProperty('--livetag-w', '100vw');
  mountPanel(host, {veo: true, detached: follower}, {hide: () => {},
    timeline: () => { window.open('/harness.html?follower&timeline', '_blank', 'popup,width=1400,height=380'); },
    keys: () => { window.open('/harness.html?follower&keys', '_blank', 'popup,width=380,height=620'); },
    control: openControl});
  // As the Veo tab does: the host keeps the suggestions and app-made events
  // (goal kicks) in line with every change.
  subscribe(() => { if(!follower && suggestFromTrack()) changed(); });
});

document.addEventListener('keydown', e => {
  if(e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.composedPath()[0] as Element | undefined;
  const inField = !!target?.closest?.('input, textarea, select');
  if(passKey({key: e.key, shift: e.shiftKey, repeat: e.repeat, down: true, inField, onNudge: target?.id === 'ltNudgeRange'})
    || (!inField && state.view === 'review' && reviewKey(e.key, e.shiftKey))){ e.preventDefault(); e.stopPropagation(); }
}, true);
