/* Dev only (npm run dev, then /harness.html): the extension's panel
   without Veo. A fake video source stands in for Veo's page: a fake clock
   as its player, five fake markers as its cues, its records giving the
   names and a recording that started at 10:00, and no camera (so no
   placing on the video), the way a source without Veo's extras would be.
   It's mounted by the same host as Veo's (ext/host.ts).
   /harness.html?follower opens a window that follows it, as a detached
   window follows the Veo tab (over a BroadcastChannel instead of a port),
   and /harness.html?follower&kind=<kind> any of the other windows
   (windowDefs.ts: timeline, list, map, stats, keys, control), as
   Windows ▾ opens them.
   Not part of either build. */

import { startApp } from '../app';
import { subscribe } from '../store';
import { broadcastBus } from '../session/bus';
import { remoteTime } from '../session/remote-time';
import { mountPanel } from '../ext/ui/Panel';
import { mountWin } from '../ext/ui/windows';
import { WINDOWS, isWinKind, type WinKind } from '../windowDefs';
import { setWindowHost, type WindowHost } from '../windows';
import { listPlace, passKey } from '../ext/passes';
import { fixTagMode } from '../tagging';
import { padSocket } from '../padLink';
import { mountRecording } from '../ext/host';
import { veoCue } from '../ext/veo';
import { pageSport, sport } from '../sports';
import type { Player, VideoSource } from '../ext/source';

const params = new URLSearchParams(location.search);
const follower = params.has('follower');
const k = params.get('kind');
const kind: WinKind | null = follower ? (isWinKind(k) ? k : 'panel') : null;

/* The fake video: a clock that runs while "playing". */
const DURATION = 5400;
const fake = {t: 0, paused: true, rate: 1, muted: false, at: Date.now()};
const now = () => fake.paused ? fake.t : Math.min(DURATION, fake.t + (Date.now() - fake.at) / 1000 * fake.rate);
const set = (t: number) => { fake.t = Math.min(DURATION, Math.max(0, t)); fake.at = Date.now(); };
const watchers = new Set<(what: 'time' | 'state' | 'meta') => void>();
const tell = (what: 'time' | 'state' | 'meta') => { for(const fn of [...watchers]) fn(what); };
const fakePlayer: Player = {
  time: now, duration: () => DURATION, paused: () => fake.paused, rate: () => fake.rate, muted: () => fake.muted,
  status: () => 'ready', rates: [1, 1.5, 2, 3, 5],
  play: () => { set(now()); fake.paused = false; tell('state'); },
  pause: () => { set(now()); fake.paused = true; tell('state'); },
  seek: s => { set(s); tell('time'); },
  setRate: r => { set(now()); fake.rate = r; tell('state'); },
  setMuted: m => { fake.muted = m; tell('state'); },
  watch: fn => { watchers.add(fn); return () => { watchers.delete(fn); }; },
};

/* Veo's page, as far as a source goes: the sport's sample markers
   (its `dev.harnessMarkers`) through Veo's own reading of them (veoCue:
   kinds, ids and delays as Veo's). */
const MARKERS = sport().dev?.harnessMarkers ?? [];
const today = new Date();
const FAKE: VideoSource = {
  id: 'veo', name: 'Veo',
  recording: () => 'harness',
  player: () => fakePlayer,
  clubId: key => 'harness-'+key,
  storageKey: key => 'livetag:'+key,
  cues: () => MARKERS.map(veoCue),
  info: async () => ({teams: ['Harness XV', 'Visitors'], recordedFrom: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 10, 0).getTime()}),
};

/* Windows as Windows ▾ opens them, each named for its kind (so asking
   again finds the open one). No ports here, as the Veo tab has: the host
   counts them from what they announce. */
const harnessWindows: WindowHost = {
  open: kind => {
    const size = WINDOWS[kind].size, s = size === 'strip' ? {width: 1400, height: 380} : size;
    window.open('/harness.html?follower&kind='+kind+'&sport='+pageSport(), 'livetag-'+kind, 'popup,width='+s.width+',height='+s.height);
  },
  raise: () => window.focus(),
  countsAnnounced: true,
};

const host = document.getElementById('host')!;
const bus = broadcastBus('livetag-harness');

if(!follower){
  // The clock ticks on while playing, as a <video> sends time updates.
  setInterval(() => {
    document.getElementById('fakevideo')!.textContent = 'video '+now().toFixed(1)+' s'+(fake.paused ? ' (paused)' : '');
    if(!fake.paused) tell('time');
  }, 250);
  // Docked, the host is the panel's width, and wider with the list beside it.
  subscribe(() => host.style.setProperty('--livetag-w', listPlace() === 'side' ? '800px' : '440px'));
  void mountRecording(FAKE, 'harness', {
    storage: {load: async () => null, save: () => {}, clear: () => {}},
    bus,
    panel: {el: host, env: {veo: true}, controls: {hide: () => {}}},
    // The StreamDock pad, if its plugin is running: straight to it from here.
    pad: padSocket(),
    isCurrent: () => true,
    // Set sport: into the address, which the harness boots on (harness.tsx).
    keepSport: k => { const u = new URL(location.href); u.searchParams.set('sport', k); history.replaceState(null, '', u.toString()); },
    afterStart: () => setWindowHost(harnessWindows),
  });
} else {
  startApp({timeSource: remoteTime, storage: {load: async () => null, save: () => {}, clear: () => {}},
    session: {bus, role: 'follower'}, followOnly: true}).then(ok => {
    if(!ok){ document.body.textContent = 'No harness host open.'; return; }
    fixTagMode('detailed');
    setWindowHost(harnessWindows, kind);
    if(kind && kind !== 'panel'){ mountWin(host, kind); return; }
    host.style.setProperty('--livetag-w', '100vw');
    mountPanel(host, {veo: true, detached: true}, {hide: () => window.close()});
  });
  // The pass keys anywhere in a follower window, as a detached window takes them.
  document.addEventListener('keydown', e => {
    if(e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.composedPath()[0] as Element | undefined;
    const inField = !!target?.closest?.('input, textarea, select');
    if(passKey({key: e.key, shift: e.shiftKey, repeat: e.repeat, down: true, inField, onNudge: target?.id === 'ltNudgeRange'})){ e.preventDefault(); e.stopPropagation(); }
  }, true);
}
