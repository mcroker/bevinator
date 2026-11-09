/* Football's guessers: why a dead ball went dead (SportLogic.deadReasons,
   for Check once football has it): an event tagged at the whistle, then
   every reason whose restart fits how play restarted, then the rest. */

import { contextAt, eventSeconds, isRejected, matchEvents, restartOf, type Stoppage, type TrackMark, type Why } from '../../../sport-sdk';
import { DEAD_REASONS, RESTART_HOWS } from '../data/reasons';

const KEYS = Object.keys(DEAD_REASONS) as Stoppage[];
const NEAR = 3;

export function deadReasons(dead: TrackMark): Why<Stoppage>[] {
  const out: Why<Stoppage>[] = [];
  // A foul or offside, or a goal, tagged round the whistle.
  for(const e of matchEvents()){
    const t = eventSeconds(e), k = KEYS.find(r => { const d = DEAD_REASONS[r as keyof typeof DEAD_REASONS]; return d.event === e.type || d.named === e.type; });
    if(k && !isRejected(e) && e.half === dead.half && t !== null && Math.abs(t - dead.t) <= NEAR) out.push({value: k, why: 'a '+e.type+' tagged at the whistle'});
  }
  const r = restartOf(dead);
  if(r){
    const had = contextAt(dead.t - 0.01, dead.half).poss;
    const rel = r.by && had ? (r.by === had ? 'had' : 'other') : undefined;
    const word = Object.values(RESTART_HOWS).find(h => h.kind === r.kind)?.name ?? (r.kind === 'play' ? 'play went on' : r.kind);
    for(const k of KEYS)
      if(DEAD_REASONS[k as keyof typeof DEAD_REASONS].restarts.some(([kind, by]) => kind === r.kind && (by === 'any' || !rel || by === rel)))
        out.push({value: k, why: word});
  }
  return out.filter((x, i) => out.findIndex(y => y.value === x.value) === i);
}
