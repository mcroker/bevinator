/* ---------------------------------------------------------------
   THE VEO ENGINE — Veo's markers as suggested events
   Veo marks lineouts, scrums, tries and conversions. Each is the evidence
   for one suggested event (its `auto.from`, the marker's id), taken or
   rejected in Confirm like any suggestion. Set pieces carry the best guess
   at the throw or feed and who won it; a try or conversion is whoever's
   end the camera faced (cameraSide), else whoever had the ball before the
   try, else a question (`needs`), counted for neither side until answered.
   Veo's half starts and ends are marks, not events: not this engine's.
---------------------------------------------------------------- */

import { state } from '../state';
import type { EventType, HalfNum, TagEvent, TrackMark } from '../types';
import { putInKey, winnerOutcome } from '../catalogue';
import { attacksLeft, isExternal, marksIn } from '../track';
import { lastPoss, made, taggedNear, type Why } from '../infer';
// Rugby's, until Veo's markers map to each sport's types (the plan's Phase 4).
import { setPieceGuess } from '../sports/rugby/guess';
import { ENGINE_NAMES, type Engine, type Made } from './types';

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
function cameraSide(half: HalfNum, t: number): Why<'us' | 'opp'> | undefined {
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
  const noH2 = half === 1 && !marksIn(2).some(m => m.kind === 'period' && m.value === 'start');
  return {value, why: 'the camera faced its '+cam+' end, the end we '+(value === 'us' ? 'attack' : 'defend')+' in H'+half
    +' (we attack camera-'+(left ? 'left' : 'right')+')'+(noH2 ? '; no H2 start is marked, so every marker counts as H1' : '')};
}

/** Veo's markers in a half (evidence: not in Trace's play, but for its half starts and ends). */
const veoMarkers = (half: HalfNum) => state.external.filter(m => m.half === half && m.kind !== 'period');

/** Whose a Veo try or conversion was, and why: the end the camera faced
    at the marker, then at its try, else who had the ball before the try. */
function scoreSide(half: HalfNum, m: TrackMark, ext: TrackMark[]): Why<'us' | 'opp'> | undefined {
  const tr = m.label === 'Try' ? m : ext.filter(x => x.label === 'Try' && x.t < m.t && m.t - x.t < 300).pop();
  const here = cameraSide(half, m.t);
  if(here) return here;
  if(!tr) return undefined;
  const atTry = tr !== m ? cameraSide(half, tr.t) : undefined;
  if(atTry) return {value: atTry.value, why: 'at its try, '+atTry.why};
  const p = lastPoss(half, tr.t);
  return p && {value: p, why: (p === 'us' ? 'we' : 'they')+' had the ball before the try (Trace\'s clicks; the camera didn\'t clearly face one end)'};
}

function veoEvents(out: Made[]){
  for(const half of [1, 2] as HalfNum[]){
    const ext = veoMarkers(half);
    for(const m of ext){
      // By Veo's own time, so a marker moved in Confirm keeps its event.
      const at = half+'-'+Math.round(m.veoT ?? m.t);
      if(m.id.startsWith('veo-lo-') || m.id.startsWith('veo-sc-')){
        const lo = m.id.startsWith('veo-lo-'), type: EventType = lo ? 'lineout' : 'scrum';
        if(taggedNear([type], half, m.t - 8, m.t + 8)) continue;
        const e = made('auto-'+(lo ? 'lo' : 'sc')+'-'+at, type, m, {from: m.id});
        // The throw or feed as already chosen on it, for the winner's guess.
        const g = setPieceGuess({...e, attrs: state.events.find(x => x.id === e.id)?.attrs});
        if(g.winner) e.auto.outcome = winnerOutcome(type, g.winner);
        if(g.team) e.auto.attrs = {[putInKey(type)!]: g.team};
        out.push(e);
      } else if(m.label === 'Try' || m.label === 'Conversion'){
        const side = scoreSide(half, m, ext)?.value;
        const whose = side ? {attrs: {side}} : {};
        let e: Made;
        if(m.label === 'Try'){
          if(taggedNear(['try'], half, m.t - 90, m.t + 90)) continue;
          e = made('auto-try-'+at, 'try', m, {from: m.id, ...whose});
        } else {
          if(taggedNear(['conversion'], half, m.t - 90, m.t + 90)) continue;
          // Veo marks the kick, not whether it went over: made is the guess.
          e = made('auto-conv-'+at, 'conversion', m, {from: m.id, outcome: 'made', ...whose});
        }
        if(!side) e.needs = ['side'];
        out.push(e);
      }
    }
  }
}

/** Why a Veo try or conversion has the side it was suggested with (its marker, `from`). */
function scoreWhy(e: TagEvent): string | undefined {
  if(e.type !== 'try' && e.type !== 'conversion') return undefined;
  const ext = veoMarkers(e.half), m = ext.find(x => x.id === e.auto?.from);
  const w = m && scoreSide(e.half, m, ext)?.why;
  return w && 'Veo\'s marker; '+w;
}

export const VEO: Engine = {
  id: 'veo', name: ENGINE_NAMES.veo,
  rules: [{kind: 'make', id: 'veo', why: 'Veo\'s marker; a score\'s side from the end the camera faced, else who had the ball', make: out => veoEvents(out)}],
  ready: () => state.external.some(isExternal),
  explain: e => scoreWhy(e),
  idPrefix: /^auto-(lo|sc|try|conv)-/,
};
