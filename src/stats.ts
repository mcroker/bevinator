/* ---------------------------------------------------------------
   STATS
   The one place the match's numbers come from: the tagged events (the
   sport's numbers, sports/rugby/stats.ts) and Track's play (flowStats).
   Every view and report reads them from here and works nothing out for
   itself. Per-player numbers are players.ts's playerStats. Each is worked
   out once per change (perVersion).
---------------------------------------------------------------- */

import { state } from './state';
import { perVersion } from './store';
import { attrOf, fits, isSuggested } from './catalogue';
import { awardedAt, ballTracked, isSetPieceRestart, marksIn, setPieceWinner, setPieceZone, trackedEntries, ZONES, type Context } from './track';
import type { EventType, Half, HalfNum, Stats, TagEvent, ZoneKey } from './types';
import { sportLogic } from './sports/logic';

const pct = (a: number, b: number) => b ? Math.round((a / b) * 100) : null;

/* Time between Track's marks, attributed to what held, up to the half's
   end (marked in Track). Without an end, a half's last span has nothing
   to close it and isn't counted. */
export function flowStats(half: Half){
  const halves: HalfNum[] = half === 'all' ? [1, 2] : [half];
  let total = 0, live = 0, clockOff = 0;
  const poss = {us: 0, opp: 0, none: 0};
  const zone = Object.fromEntries(ZONES.map(z => [z.key, {us: 0, opp: 0, none: 0}])) as Record<ZoneKey, {us: number; opp: number; none: number}>;
  let zoneUnknown = 0;
  for(const h of halves){
    const ms = marksIn(h);
    // Dead before kick-off where the ball is tracked; else all of it counts.
    const c: Context = {ball: ballTracked(h) ? 'dead' : 'live', clock: 'on'};
    for(let i = 0; i < ms.length; i++){
      const m = ms[i];
      if(m.kind === 'zone'){ c.zone = m.value as ZoneKey; c.poss = m.poss; c.ball = 'live'; c.clock = 'on'; }
      else if(m.kind === 'ball'){
        c.ball = m.value === 'dead' ? 'dead' : 'live';
        // As contextAt: unknown after a stoppage, a set piece's confirmed winner's, where it was.
        if(m.value === 'dead' || isSetPieceRestart(m)) c.poss = setPieceWinner(m);
        const z = setPieceZone(m);
        if(z) c.zone = z;
        if(awardedAt(m)) c.ball = 'dead';
      }
      else if(m.kind === 'clock') c.clock = m.value === 'off' ? 'off' : 'on';
      // After the final whistle nothing more counts towards the half.
      else if(m.value === 'end') break;
      const next = ms[i + 1];
      if(!next) break;
      const d = next.t - m.t;
      total += d;
      if(c.clock === 'off') clockOff += d;
      if(c.ball !== 'live') continue;
      live += d;
      const who = c.poss ?? 'none';
      poss[who] += d;
      if(c.zone && zone[c.zone]) zone[c.zone][who] += d; else zoneUnknown += d;
    }
  }
  // Each zone's share of the ball-in-play time whose zone is known, and our share of the ball there.
  const placed = live - zoneUnknown;
  const zones = Object.fromEntries(ZONES.map(z => {
    const t = zone[z.key], secs = t.us + t.opp + t.none;
    return [z.key, {secs, us: t.us, opp: t.opp, pct: pct(secs, placed), usPct: pct(t.us, t.us + t.opp)}];
  })) as Record<ZoneKey, {secs: number; us: number; opp: number; pct: number | null; usPct: number | null}>;
  const ent = halves.flatMap(h => trackedEntries(h));
  return {
    tracked: state.marks.some(m => halves.includes(m.half)),
    total, live, livePct: pct(live, total),
    possSecs: poss,
    possPct: pct(poss.us, poss.us + poss.opp),
    oppPossPct: pct(poss.opp, poss.us + poss.opp),
    zones, zoneUnknownSecs: zoneUnknown,
    // Time in the zones that count as territory (rugby: their half), whoever had the ball.
    territoryPct: pct(ZONES.filter(z => z.territory).reduce((n, z) => n + zone[z.key].us + zone[z.key].opp + zone[z.key].none, 0), placed),
    clockOff,
    entries: ent.filter(x => x.side === 'us').length,
    oppEntries: ent.filter(x => x.side === 'opp').length,
  };
}

/* Ratios that depend on an outcome count only events that have one, so a
   match tagged in Detailed mode reads right as it's reviewed. Counts that
   don't depend on the outcome (tackle attempts for PAPDA, kicks tagged)
   take every event. */
function inHalf(half: Half): TagEvent[] {
  return state.events.filter(e => (half==='all' || e.half===half) && !isSuggested(e));
}

/** A half's events, and how a sport's stats count them: events of a type
    (with an outcome, and details), and a detail's values among them. */
export interface Counter {
  evs: TagEvent[];
  count: (type: EventType, outcome?: string, attrs?: Record<string, string>) => number;
  countBy: (type: EventType, key: string, outcome?: string, attrs?: Record<string, string>) => Record<string, number>;
}
function counter(evs: TagEvent[]): Counter {
  const count = (type: EventType, outcome?: string, attrs?: Record<string, string>) =>
    evs.filter(e => fits(e, type, outcome, attrs)).length;
  const countBy = (type: EventType, key: string, outcome?: string, attrs?: Record<string, string>) => {
    const out: Record<string, number> = {};
    for(const e of evs) if(fits(e, type, outcome, attrs)){ const v = attrOf(e, key); if(v) out[v] = (out[v] || 0) + 1; }
    return out;
  };
  return {evs, count, countBy};
}

/** The sport's numbers for a half (sports/rugby/stats.ts), and Track's play. */
export const computeStats = perVersion((half: Half): Stats =>
  ({...sportLogic().stats(counter(inHalf(half))), flow: flowStats(half)}));
