/* A simulated Veo, for playing a whole match through the app standalone.

   Veo is mocked only at its edge: a page with Veo's player (a <video> in
   `section.player`) and its progress-bar markers, as veo.ts reads them.
   Everything past that is the app's own code, as the Veo tab runs it:
   VEO's cues → cueTrackMarks (Trace's marks from Veo's), playerTime (the
   video as the clock), rehalveEvents and the half from the video, and the
   suggestion rules after every change (host.ts's readCues / onTime /
   autoSuggest, without the page's timers).

   The match is then played as an analyst would: seek, click the ball's
   zone on Trace, press Tag's keys, answer Confirm and Check. There is no
   camera data, so nothing is placed by a click on the video. */

import { ZONES } from '../../src/track';
import { state } from '../../src/state';
import { changed } from '../../src/store';
import { startApp } from '../../src/app';
import { suggestFromTrack, acceptSuggestion } from '../../src/engines';
import { markZone, setExternalMarks } from '../../src/track';
import { setHalf } from '../../src/tagging';
import { periodOf, periodsKnown } from '../../src/session/video';
import { VEO, type VeoMarker } from '../../src/ext/veo';
import { cueTrackMarks, periodStarts, playerTime, rehalveEvents, setCues } from '../../src/ext/cues';
import { checkWhy, confirmDecide, decideEvent, detailsClick, PASS_DEFS, passKey, setVeoTime, setView, veoChoice } from '../../src/ext/passes';
import { chooseOn, reviewChoose } from '../../src/review';
import { setSquadFromText } from '../../src/players';
import type { Stoppage } from '../../src/catalogue';
import type { TrackMark, ZoneKey } from '../../src/types';
import type { View } from '../../src/state';

/** Veo's page: the player and the markers on its progress bar. */
function veoPage(markers: VeoMarker[], duration: number): HTMLVideoElement {
  document.body.innerHTML = '<section class="player"><video></video></section><div class="progress-bar-markers"></div>';
  const video = document.querySelector('video')!;
  let t = 0, paused = true;
  Object.defineProperties(video, {
    duration: {get: () => duration},
    currentTime: {get: () => t, set: (v: number) => { t = Math.min(Math.max(0, v), duration); }},
    paused: {get: () => paused},
    play: {value: () => { paused = false; return Promise.resolve(); }},
    pause: {value: () => { paused = true; }},
  });
  const bar = document.querySelector('.progress-bar-markers')!;
  for(const m of markers){
    const el = document.createElement('div');
    el.className = 'marker';
    el.setAttribute('aria-label', m.label);
    el.style.left = (m.seconds / duration * 100)+'%';
    bar.appendChild(el);
  }
  return video;
}

/** Where to click for each zone: the middle of it, mid-pitch (map units,
    our attack up). */
const ZONE_Y: Record<ZoneKey, number> = {opp22: 160, oppHalf: 460, ourHalf: 740, our22: 1040};
/* Rugby's spots as above (its snapshots record them); any other sport's zone, its middle. */
const zoneY = (zone: ZoneKey) => ZONE_Y[zone] ?? (z => z ? (z.from + z.to) / 2 : 600)(ZONES.find(z => z.key === zone));

export async function simVeo(markers: VeoMarker[], duration = 5400){
  const video = veoPage(markers, duration);
  setCues(() => VEO.cues!());
  await startApp({timeSource: playerTime(() => VEO.player()), storage: {load: async () => null, save: () => {}, clear: () => {}}});
  state.storageArmed = true;

  /* What the Veo tab does after anything changes. */
  function settle(){
    setExternalMarks(cueTrackMarks(VEO.cues!()).filter(m => !state.dismissed.includes(m.id)));
    const starts = periodStarts();
    if(periodsKnown(starts)){
      rehalveEvents(starts);
      const h = periodOf(video.currentTime, starts);
      if(state.currentHalf !== 'all' && state.view !== 'stats' && h !== state.currentHalf) setHalf(h, true);
    }
    for(let i = 0; i < 10 && suggestFromTrack(); i++);
    changed();
  }
  const did = <T>(r: T) => { settle(); return r; };
  const mark = (id: string): TrackMark => {
    const m = [...state.external, ...state.marks].find(x => x.id === id);
    if(!m) throw new Error('No mark '+id+' (marks: '+[...state.external, ...state.marks].map(x => x.id).join(', ')+')');
    return m;
  };

  settle();
  return {
    video,
    settle,
    mark,
    /** The video to this second (paused). */
    at(t: number){ video.pause(); video.currentTime = t; return did(this); },
    view(v: View){ setView(v); return did(this); },
    /** A click on the ball on Trace: ours, theirs (Shift) or nobody's (Ctrl). */
    click(zone: ZoneKey, poss?: 'us' | 'opp'){ markZone({x: 350, y: zoneY(zone)}, poss); return did(this); },
    /** A key on the pass on show, as typed: 'P' is Shift+p, '⇧ArrowRight' Shift+→. */
    key(k: string){
      const shift = k.startsWith('⇧') || (k.length === 1 && k !== k.toLowerCase());
      const key = k.startsWith('⇧') ? k.slice(1) : k;
      if(!passKey({key, shift, repeat: false, down: true, inField: false, onNudge: false})) throw new Error('Key '+k+' did nothing on '+state.view);
      return did(this);
    },
    /** Confirm's box for one of Veo's markers: a half marker's Accept or
        Reject; any other marker's event (the one suggested from it, by its
        `from`, or an event's own id), its choices, then Accept or Reject. */
    confirm(id: string, choices: string[], ok = true){
      const m = state.external.find(x => x.id === id);
      if(m && veoChoice(m)){ confirmDecide(m, ok); return did(this); }
      const ev = () => state.events.find(e => e.id === id) ?? state.events.find(e => e.auto?.from === id);
      if(!ev()) throw new Error('No event for '+id+' (events: '+state.events.map(e => e.id).join(', ')+')');
      for(const c of choices) chooseOn(ev()!, c);
      decideEvent('confirm', ev()!, ok);
      return did(this);
    },
    /** Confirm's Time row: a Veo marker moved to where the video is. */
    veoTime(id: string, t: number | null){ setVeoTime(mark(id), t); return did(this); },
    /** Check's why for a dead ball. */
    why(id: string, r: Stoppage | 'other'){ checkWhy(mark(id), r); return did(this); },
    /** A tap on a row of the pass's list: opens it in the box (and plays its clip). */
    open(id: string){
      const x = state.events.find(e => e.id === id) ?? [...state.external, ...state.marks].find(m => m.id === id);
      if(!x) throw new Error('No event or mark '+id);
      const d = PASS_DEFS[state.view].discrete;
      if(!d) throw new Error(state.view+' opens nothing');
      d.open(x, true);
      return did(this);
    },
    /** A choice in Details' box for the open event ('out:won', 'attr:side:us'). */
    choose(...keys: string[]){ for(const k of keys) reviewChoose(k); return did(this); },
    /** A click on the video while the open event wants placing, as Veo's
        camera would project it (map units, our attack up). */
    place(x: number, y: number){ detailsClick({x, y}); return did(this); },
    /** Setup's squad: a line per player, number then name. */
    squad(text: string){ setSquadFromText(text); return did(this); },
    /** ✓ on a suggestion. */
    accept(eventId: string){
      const e = state.events.find(x => x.id === eventId);
      if(!e) throw new Error('No event '+eventId);
      acceptSuggestion(e);
      return did(this);
    },
  };
}
