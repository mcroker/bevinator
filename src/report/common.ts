/* Every sport's metrics: the score, and Track's play (possession,
   territory, ball in play, entries), built once on what every sport has
   (types.ts MatchStats). Their words that name the game (what territory
   is, an entry) are the sport's (words.ts). */

import { fmtClock } from '../clock';
import { ZONES } from '../track';
import { word } from '../words';
import { sportLogic } from '../sports/logic';
import { pc, NONE } from './format';
import type { Metric } from './metric';

const flowHint = 'mark the ball live / dead and its position in Trace';
const TRACK = {passes: ['track']};

export function commonMetrics(): Metric[] {
  const entryZones = ZONES.some(z => z.entry);
  return [
    {key: 'points', label: 'Team Points', value: s => s.score.us, sub: s => sportLogic().scoreDetail(s, 'us'),
      about: 'points scored', define: 'Points we scored.'},
    {key: 'oppPoints', label: 'Opposition Points', value: s => s.score.opp, sub: s => sportLogic().scoreDetail(s, 'opp'),
      about: 'points conceded', define: 'Points the opposition scored.'},
    {key: 'possession', label: 'Possession', needs: TRACK, value: s => pc(s.flow.possPct),
      sub: s => s.flow.possPct !== null ? 'our share of ball-in-play time: '+fmtClock(s.flow.possSecs.us)+' to '+fmtClock(s.flow.possSecs.opp) : flowHint,
      about: 'our share of ball in play', define: 'Our share of the ball-in-play time whose possession is known, from Trace.',
      bar: s => s.flow.possPct !== null ? [{pct: s.flow.possPct, tone: 'us', label: 'Ours'}, {pct: s.flow.oppPossPct!, tone: 'opp', label: 'Theirs'}] : null},
    // Where the ball was, whoever had it: each zone's share of ball-in-play time.
    {key: 'territory', label: word('report.territory'), needs: TRACK, value: s => pc(s.flow.territoryPct),
      sub: s => s.flow.territoryPct !== null ? ZONES.map(z => z.name+' '+pc(s.flow.zones[z.key].pct)).join(' · ') : flowHint,
      about: word('report.territoryAbout'), define: word('report.territoryDefine'),
      bar: s => s.flow.territoryPct !== null ? ZONES.map(z => ({pct: s.flow.zones[z.key].pct ?? 0, tone: z.tone, label: z.name})) : null},
    // Whose ball it was in each zone.
    {key: 'zoneBall', label: 'Our Ball by Zone', small: true, needs: TRACK,
      value: s => s.flow.territoryPct !== null ? ZONES.filter(z => s.flow.zones[z.key].usPct !== null).map(z => z.name+' '+pc(s.flow.zones[z.key].usPct)).join(' · ') || NONE : NONE,
      sub: () => 'our share of the ball in each zone',
      about: 'our share of the ball in each zone', define: 'In each zone, our share of the ball-in-play time there whose possession is known.'},
    {key: 'inPlay', label: 'Ball in Play', needs: TRACK, value: s => s.flow.tracked && s.flow.total ? fmtClock(s.flow.live) : NONE,
      sub: s => s.flow.tracked && s.flow.total ? s.flow.livePct+'% of '+fmtClock(s.flow.total)+' tracked' : flowHint,
      about: 'time the ball was live', define: 'Time the ball was live, from Trace, and its share of the time tracked.'},
    ...(entryZones ? [{key: 'entriesTracked', label: word('report.entriesTracked'), needs: TRACK,
      value: s => s.flow.tracked ? s.flow.entries+' / '+s.flow.oppEntries : NONE, sub: () => word('report.entriesTrackedSub'),
      about: word('report.entriesTrackedSub'), define: word('report.entriesTrackedDefine')} satisfies Metric] : []),
  ];
}
