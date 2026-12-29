/* ---------------------------------------------------------------
   THE VEO ENGINE — Veo's markers as suggested events
   Each marker of a kind the sport names (its `cues`: rugby's lineouts,
   scrums, tries and conversions) is the evidence for one suggested event
   of the type it says (its `auto.from`, the marker's id), taken or
   rejected in Confirm like any suggestion. The sport guesses its blanks
   (`cueGuess`: a set piece's throw or feed and who won it); one whose
   side is read (a score's) is whoever's end the camera faced
   (cameraSide), else whoever had the ball before it, else a question
   (`needs`), counted for neither side until answered.
   Veo's half starts and ends are marks, not events: not this engine's.
---------------------------------------------------------------- */

import { periodCount, periodNums, periodWords } from '../periods';
import { state } from '../state';
import type { PeriodNum, TagEvent, TrackMark } from '../types';
import { attacksLeft, isExternal, marksIn } from '../track';
import { lastPoss, made, taggedNear, type Why } from '../infer';
import { sport, sportLogic, type CueDef } from '../sports';
import { roleKey } from '../catalogue';
import type { Engine, Made } from './types';

/** What a marker of Veo's means in the sport, if anything. */
const cueOf = (m: TrackMark): CueDef | undefined => m.cue ? sport().cues?.[m.cue] : undefined;

/* Where the follow-cam looked (the Veo tab sets it once Veo's camera data
   has loaded: 0 at the camera's left dead-ball line, 1 at its right).
   Elsewhere (the web build, a detached window, the harness) it's null. */
let cameraLook: ((t: number) => number | null) | null = null;
export const setCameraLook = (fn: typeof cameraLook) => { cameraLook = fn; };

/* After a score the players walk back to halfway for the restart kick, and
   the follow-cam with them: the first moment from `from` (up to `within`
   s on) that it looks at the middle of the pitch, and holds there for
   HOLD_FOR s (so a pan sweeping past doesn't count). Null without the
   camera data (a detached window, the harness), or if it never does. */
const MIDDLE = 0.08, STEP = 0.5, HOLD_FOR = 2;
export function cameraCentredAfter(from: number, within = 180): number | null {
  if(!cameraLook) return null;
  let since: number | null = null;
  for(let s = from; s <= from + within; s += STEP){
    const f = cameraLook(s);
    if(f != null && isFinite(f) && Math.abs(f - 0.5) < MIDDLE){
      since ??= s;
      if(s - since >= HOLD_FOR) return since;
    } else since = null;
  }
  return null;
}

/* A try is scored at the end the camera has followed play to, and a
   conversion kicked at the posts there, so that end says who scored it:
   ours if it's the end we attack (state.camera.attack, swapped for the
   second half). Averaged over a few seconds round the marker, and only
   when it's clearly one end (outside the middle 40%). */
const LOOK_FROM = -5, LOOK_TO = 2, LOOK_EDGE = 0.3;
function cameraSide(half: PeriodNum, t: number): Why<'us' | 'opp'> | undefined {
  if(!cameraLook || !state.camera.attack) return undefined;
  const at: number[] = [];
  for(let s = t + LOOK_FROM; s <= t + LOOK_TO; s += 0.5){ const f = cameraLook(s); if(f != null && isFinite(f)) at.push(f); }
  if(at.length < 4) return undefined;
  const f = at.reduce((a, b) => a + b, 0) / at.length;
  // 0 at the line we attack, 1 at the one we defend (maps' attack-up).
  const left = attacksLeft(state.camera.attack === 'left', half);
  const up = left ? f : 1 - f;
  const value = up < LOOK_EDGE ? 'us' : up > 1 - LOOK_EDGE ? 'opp' : undefined;
  if(!value) return undefined;
  // Said in full, so a wrong side can be traced: the half it was read in is the usual culprit.
  const cam = f < 0.5 ? 'left' : 'right';
  const noNext = half < periodCount() && !marksIn(half + 1).some(m => m.kind === 'period' && m.value === 'start');
  return {value, why: 'the camera faced its '+cam+' end, the end we '+(value === 'us' ? 'attack' : 'defend')+' in '+periodWords(half).short
    +' (we attack camera-'+(left ? 'left' : 'right')+')'+(noNext ? '; no '+periodWords(half + 1).start+' is marked, so every marker after counts as '+periodWords(half).short : '')};
}

/** Veo's markers in a half (evidence: not in Trace's play, but for its half starts and ends). */
const veoMarkers = (half: PeriodNum) => state.external.filter(m => m.half === half && m.kind !== 'period');

/** Whose a marker's event was (a score's), and why: the end the camera
    faced at the marker, then at the one it follows (a conversion's try),
    else who had the ball before that. */
function scoreSide(half: PeriodNum, m: TrackMark, ext: TrackMark[]): Why<'us' | 'opp'> | undefined {
  const after = cueOf(m)?.side?.after;
  const tr = !after ? m : ext.filter(x => x.cue === after && x.t < m.t && m.t - x.t < 300).pop();
  const here = cameraSide(half, m.t);
  if(here) return here;
  if(!tr) return undefined;
  const atTry = tr !== m ? cameraSide(half, tr.t) : undefined;
  if(atTry) return {value: atTry.value, why: 'at its try, '+atTry.why};
  const p = lastPoss(half, tr.t);
  return p && {value: p, why: (p === 'us' ? 'we' : 'they')+' had the ball before the try (Trace\'s clicks; the camera didn\'t clearly face one end)'};
}

function veoEvents(out: Made[]){
  for(const half of periodNums()){
    const ext = veoMarkers(half), ids = new Set<string>();
    for(const m of ext){
      const c = cueOf(m);
      if(!c || taggedNear([c.type], half, m.t - c.near, m.t + c.near)) continue;
      // By Veo's own time, so a marker moved in Confirm keeps its event. A
      // second of one kind in the same second gets its tenths too: with one
      // id between them the suggestion swapped from one to the other on
      // every run. The first keeps the plain id, as stored before.
      const vt = m.veoT ?? m.t;
      let id = 'auto-'+c.id+'-'+half+'-'+Math.round(vt);
      if(ids.has(id)) id += '-'+Math.round(vt * 10);
      ids.add(id);
      // Whose: the type's side detail (role 'side'), whatever the sport calls it.
      const key = c.side ? roleKey(c.type, 'side') : undefined;
      const side = key ? scoreSide(half, m, ext)?.value : undefined;
      const attrs = {...c.attrs, ...(key && side ? {[key]: side} : {})};
      const e = made(id, c.type, m, {from: m.id, ...(c.outcome ? {outcome: c.outcome} : {}), ...(Object.keys(attrs).length ? {attrs} : {})});
      if(key && !side) e.needs = [key];
      // The sport's guess, with what's already chosen on it (a set piece's throw).
      const g = sportLogic().cueGuess?.({...e, attrs: state.events.find(x => x.id === e.id)?.attrs});
      if(g?.outcome) e.auto.outcome = g.outcome;
      if(g?.attrs) e.auto.attrs = {...e.auto.attrs, ...g.attrs};
      out.push(e);
    }
  }
}

/** Why an event from a Veo marker has the side it was suggested with (its marker, `from`). */
function scoreWhy(e: TagEvent): string | undefined {
  const ext = veoMarkers(e.half), m = ext.find(x => x.id === e.auto?.from);
  const w = m && cueOf(m)?.side && cueOf(m)?.type === e.type && scoreSide(e.half, m, ext)?.why;
  return w ? 'Veo\'s marker; '+w : undefined;
}

export const VEO: Engine = {
  id: 'veo', name: 'Veo',
  rules: [{kind: 'make', id: 'veo', why: 'Veo\'s marker; a score\'s side from the end the camera faced, else who had the ball', make: out => veoEvents(out)}],
  ready: () => state.external.some(isExternal),
  explain: e => scoreWhy(e),
  // Older builds' events from the sport's markers, by id.
  get idPrefix(){ return new RegExp('^auto-('+Object.values(sport().cues ?? {}).map(c => c.id).join('|')+')-'); },
};
