/* Dev only (npm run dev, then /harness.html): the extension's panel
   without Veo. A fake video clock stands in for the <video>, as the host;
   /harness.html?follower opens a window that follows it, as a detached
   window follows the Veo tab (over a BroadcastChannel instead of a port),
   and /harness.html?follower&timeline is the timeline window.
   Not part of either build. */

import { startApp } from '../app';
import { state } from '../state';
import { subscribe } from '../store';
import type { TimeSource } from '../types';
import { broadcastBus } from '../session/bus';
import { onCommand, postVideo } from '../session/link';
import { remoteTime } from '../session/remote-time';
import { videoLabelAt } from '../session/video';
import { mountPanel } from '../ext/ui/Panel';
import { mountTimeline } from '../ext/ui/Timeline';
import { passKey, watchWhistles } from '../ext/passes';
import { reviewKey, reviewPlayback } from '../review';
import { fixTagMode } from '../tagging';

const follower = location.search.includes('follower');
const timeline = follower && location.search.includes('timeline');
const fake = {t: 0, paused: true, rate: 1, muted: false, at: Date.now()};
const now = () => fake.paused ? fake.t : fake.t + (Date.now() - fake.at) / 1000 * fake.rate;
const set = (t: number) => { fake.t = Math.max(0, t); fake.at = Date.now(); };
const send = () => postVideo({t: now(), at: Date.now(), paused: fake.paused, rate: fake.rate, muted: fake.muted, duration: 5400,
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
  onCommand('rate', (r: number) => { set(now()); fake.rate = r; send(); });
  onCommand('toggleMute', () => { fake.muted = !fake.muted; send(); });
  setInterval(() => {
    document.getElementById('fakevideo')!.textContent = 'video '+now().toFixed(1)+' s'+(fake.paused ? ' (paused)' : '');
    if(fake.paused) return;
    send();
    watchWhistles(now());
    if(state.view === 'review') reviewPlayback(now(), true);
  }, 250);
}

startApp({timeSource: follower ? remoteTime : fakeTime, storage: {load: async () => null, save: () => {}, clear: () => {}},
  session: {bus: broadcastBus('livetag-harness'), role: follower ? 'follower' : 'host'}, followOnly: follower}).then(ok => {
  if(follower && !ok){ document.body.textContent = 'No harness host open.'; return; }
  fixTagMode('detailed');
  if(!follower){ state.view = 'tag'; send(); }
  const host = document.getElementById('host')!;
  if(timeline){ mountTimeline(host); return; }
  if(follower) host.style.setProperty('--livetag-w', '100vw');
  mountPanel(host, {veo: true, detached: follower}, {hide: () => {},
    timeline: () => { window.open('/harness.html?follower&timeline', '_blank', 'popup,width=1400,height=380'); }});
  subscribe(() => {});
});

document.addEventListener('keydown', e => {
  if(e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.composedPath()[0] as Element | undefined;
  const inField = !!target?.closest?.('input, textarea, select');
  if(passKey({key: e.key, shift: e.shiftKey, repeat: e.repeat, down: true, inField, onNudge: target?.id === 'ltNudgeRange'})
    || (!inField && state.view === 'review' && reviewKey(e.key))){ e.preventDefault(); e.stopPropagation(); }
}, true);
