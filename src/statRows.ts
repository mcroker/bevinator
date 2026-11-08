/* ---------------------------------------------------------------
   STAT ROWS
   What the stats views show, as config: sections of rows, each a label
   and how to show its number (and the detail under it) from computeStats.
   The Report tab draws them as tiles for the half on show, the Stats
   window as a table of H1 | H2 | Match. The numbers are all stats.ts's;
   here is only how they read.
---------------------------------------------------------------- */

import { KICK_OUTCOMES } from './constants';
import { optionName } from './catalogue';
import { fmtClock } from './clock';
import { ZONES } from './track';
import type { Stats } from './types';

export interface StatRow {
  key: string;
  label: string;
  value: (s: Stats) => string | number;
  sub?: (s: Stats) => string;
  /** A long value, drawn smaller. */
  small?: boolean;
  /** A bar of shares, left to right, each with its tone and a label for
      the part (shown in it when there's room). */
  bar?: (s: Stats) => BarPart[] | null;
}

/** Ours blue, theirs red; the lighter ones the halves outside the 22s. */
export type BarTone = 'us' | 'us-light' | 'opp-light' | 'opp';
export interface BarPart { pct: number; tone: BarTone; label: string; }

/* Where the ball was, our attack first: blue in their 22 through red in ours. */
const ZONE_TONES: Record<string, BarTone> = {opp22: 'us', oppHalf: 'us-light', ourHalf: 'opp-light', our22: 'opp'};

export interface StatSection { title: string; note?: string; rows: StatRow[]; }

const pc = (v: number | null) => v !== null ? v+'%' : '—';
const or = (v: string | null) => v !== null ? v : '—';
const plural = (n: number, one: string) => n+' '+one+(n === 1 ? '' : 's');
const signed = (m: number) => (m >= 0 ? '+' : '')+m.toFixed(1)+' m';
/* A set piece's penalties and free kicks won and conceded, when any. */
const awards = (pf: number, pa: number, ff: number, fa: number) =>
  (pf || pa ? ' · penalties '+pf+' won, '+pa+' conceded' : '')+(ff || fa ? ' · free kicks '+ff+' won, '+fa+' conceded' : '');
const flowHint = 'mark the ball live / dead and its position in Track';

export const STAT_SECTIONS: StatSection[] = [
  {title: 'Match Flow', note: 'from Track', rows: [
    {key: 'possession', label: 'Possession', value: s => pc(s.flow.possPct),
      sub: s => s.flow.possPct !== null ? 'our share of ball-in-play time: '+fmtClock(s.flow.possSecs.us)+' to '+fmtClock(s.flow.possSecs.opp) : flowHint,
      bar: s => s.flow.possPct !== null ? [{pct: s.flow.possPct, tone: 'us', label: 'Ours'}, {pct: s.flow.oppPossPct!, tone: 'opp', label: 'Theirs'}] : null},
    // Where the ball was, whoever had it: each zone's share of ball-in-play time.
    {key: 'territory', label: 'Territory (their half)', value: s => pc(s.flow.territoryPct),
      sub: s => s.flow.territoryPct !== null ? ZONES.map(z => z.name+' '+pc(s.flow.zones[z.key].pct)).join(' · ') : flowHint,
      bar: s => s.flow.territoryPct !== null ? ZONES.map(z => ({pct: s.flow.zones[z.key].pct ?? 0, tone: ZONE_TONES[z.key], label: z.name})) : null},
    {key: 'inPlay', label: 'Ball in Play', value: s => s.flow.tracked && s.flow.total ? fmtClock(s.flow.live) : '—',
      sub: s => s.flow.tracked && s.flow.total ? s.flow.livePct+'% of '+fmtClock(s.flow.total)+' tracked' : flowHint},
    {key: 'entriesTracked', label: '22m Entries (tracked)', value: s => s.flow.tracked ? s.flow.entries+' / '+s.flow.oppEntries : '—', sub: () => 'ours / theirs, from the ball\'s position'},
  ]},
  {title: 'Scoring', rows: [
    {key: 'tries', label: 'Tries', value: s => s.ourTry+' – '+s.oppTry, sub: () => 'ours – theirs'},
    {key: 'points', label: 'Team Points', value: s => s.ourPoints, sub: s => s.ourTry+'T '+s.ourConv+'C '+s.ourPen+'P'},
    {key: 'oppPoints', label: 'Opposition Points', value: s => s.oppPoints, sub: s => s.oppTry+'T '+s.oppConv+'C '+s.oppPen+'P'},
    {key: 'goals', label: 'Goal Kicking', value: s => pc(s.goalPct), sub: s => s.goalsTried ? s.goalsMade+' of '+s.goalsTried+' made' : 'goal kicks placed in Details'},
    {key: 'penChoices', label: 'Our Penalties Taken As', small: true, value: s => {
      const c = Object.entries(s.penChoices);
      return c.length ? c.sort((a, b) => b[1] - a[1]).map(([k, n]) => n+' '+optionName('penalty', 'option', k).toLowerCase()).join(' · ') : '—';
    }},
  ]},
  {title: 'Defence', rows: [
    {key: 'tackles', label: 'Tackle Success', value: s => pc(s.tacklePct),
      sub: s => s.tackleTotal ? s.tackleMade+'/'+s.tackleTotal+' made' : s.tackleAttempts ? 'tackles still to review' : 'no tackles logged'},
    {key: 'papda', label: 'Opposition PAPDA', value: s => or(s.papda), sub: s => s.tackleAttempts ? s.oppPass+' passes / '+s.tackleAttempts+' tackle attempts' : 'no tackle attempts'},
    {key: 'penalties', label: 'Penalties Conceded', value: s => s.penalties, sub: s => [
      ...Object.entries(s.penaltyReasons).sort((a, b) => b[1] - a[1]).map(([k, n]) => n+' '+optionName('penalty', 'reason', k).toLowerCase()),
      ...(s.freeKicks ? [plural(s.freeKicks, 'free kick')] : []),
      ...(s.penaltiesWon ? [s.penaltiesWon+' won'] : []),
    ].join(', ')},
    {key: 'turnovers', label: 'Turnovers Won/Lost', value: s => s.turnoverWon+'/'+s.turnoverLost},
    {key: 'oppCarries', label: 'Opposition Carries', value: s => s.oppCarries, sub: s => s.oppCarries ? s.gainlineConceded+' past the gainline, '+s.oppNoGainline+' stopped' : 'no opposition carries logged'},
    {key: 'gainlineConceded', label: 'Gainline Conceded', value: s => pc(s.gainlineConcededPct), sub: s => s.oppCarries ? s.gainlineConceded+' of '+s.oppCarries+' opposition carries' : 'no opposition carries logged'},
    {key: 'oppLineBreaks', label: 'Opposition Line Breaks', value: s => s.oppLineBreak, sub: s => s.oppLineBreakPct !== null ? s.oppLineBreakPct+'% of opposition carries' : 'no opposition carries logged'},
    {key: 'oppEntries', label: 'Opposition 22m Entries', value: s => s.oppEntries, sub: s => s.oppPointsPer22 !== null ? s.oppPointsPer22+' pts conceded per entry' : 'no opposition entries'},
  ]},
  {title: 'Attack', rows: [
    {key: 'gainline', label: 'Gainline Success', value: s => s.gainlinePct+'%', sub: s => s.carries ? s.gainlineMade+' of '+s.carries+' carries' : 'no carries logged'},
    {key: 'carries', label: 'Carries', value: s => s.carries},
    {key: 'lineBreaks', label: 'Line Break %', value: s => pc(s.lineBreakPct), sub: s => s.carries ? s.lineBreaks+' of '+s.carries+' carries' : 'no carries logged'},
    {key: 'handling', label: 'Handling Errors', value: s => s.handlingErrors, sub: s => s.handlingPer100 !== null ? s.handlingPer100+' per 100 carries' : 'no carries logged'},
    {key: 'entries', label: '22m Entries', value: s => s.entries, sub: s => s.entriesSplit || 'no entries yet'},
    {key: 'pointsPer22', label: 'Points per 22m Entry', value: s => or(s.pointsPer22), sub: s => s.entries ? s.ourPoints+' pts / '+s.entries+' entries' : 'no 22m entries'},
    {key: 'ourPapda', label: 'Team PAPDA', value: s => or(s.ourPapda), sub: s => s.oppTackleAttempt ? s.ourPass+' team passes / '+s.oppTackleAttempt+' opp tackle attempts' : 'no opp tackle attempts'},
  ]},
  {title: 'Set Piece', rows: [
    {key: 'lineouts', label: 'Lineouts Won/Lost', value: s => s.lineoutWon+'/'+s.lineoutLost,
      sub: s => (s.lineoutSteals ? 'including '+s.lineoutSteals+' stolen on their throw' : 'including steals')+awards(s.lineoutPensFor, s.lineoutPensAgainst, s.lineoutFKsFor, s.lineoutFKsAgainst)},
    {key: 'lineoutZones', label: 'Our Lineouts by Zone (won/lost)', small: true, value: s => {
      const z = Object.entries(s.lineoutByZone);
      return z.length ? z.map(([k, n]) => optionName('lineout', 'zone', k)+' '+n.won+'/'+n.lost).join(' · ') : '—';
    }},
    {key: 'scrums', label: 'Scrums Won/Lost', value: s => s.scrumWon+'/'+s.scrumLost,
      sub: s => s.scrumAgainstHead+' won against head'+awards(s.scrumPensFor, s.scrumPensAgainst, s.scrumFKsFor, s.scrumFKsAgainst)},
  ]},
  {title: 'Kicking', rows: [
    {key: 'kpao', label: 'KPAO %', value: s => pc(s.kickAdvantage),
      sub: s => s.kicksTotal ? s.kicksWithAdvantage+' of '+s.kicksTotal+' kicks from hand with positive outcome' : s.kicksTagged ? 'kicks still to review' : 'no kicks tagged yet'},
    {key: 'kicks', label: 'Kicks from Hand', value: s => s.kicksTagged},
    ...KICK_OUTCOMES.map((o): StatRow => ({key: 'kick-'+o.key, label: o.name, value: s => s.kickOutcomes[o.key] || 0,
      sub: s => s.kicksTotal ? s.kickOutcomePct[o.key]+'% of kicks from hand' : 'no kicks tagged yet'})),
  ]},
  {title: 'Distance & Ruck Speed', note: 'from Details and Timing', rows: [
    {key: 'carryDist', label: 'Carry Distance', value: s => s.measured.carries ? Math.round(s.measured.carryGainTotal)+' m' : '—',
      sub: s => s.measured.carries ? signed(s.measured.carryGainAvg!)+' per carry, '+s.measured.carries+' carries measured' : 'place carries in Details'},
    {key: 'kickDist', label: 'Kick Distance', value: s => s.measured.kickLengthAvg !== null ? Math.round(s.measured.kickLengthAvg)+' m' : '—',
      sub: s => { const m = s.measured; return m.kicks ? 'average length; '+signed(m.kickGainAvg!)+' territory each, '+Math.round(m.kickGainTotal)+' m in all ('+m.kicks+' kicks)' : 'place kicks in Details'; }},
    {key: 'kickTarget', label: 'Kick Target', value: s => s.measured.outside15Pct !== null ? s.measured.outside15Pct+'% wide' : '—',
      sub: s => s.measured.kicks ? s.measured.outside15+' landed outside the 15s, '+s.measured.inside15+' inside' : 'where placed kicks landed'},
    {key: 'ruckSpeed', label: 'Ruck Speed', value: s => s.measured.ruckAvg !== null ? s.measured.ruckAvg.toFixed(1)+' s' : '—',
      sub: s => s.measured.rucks ? s.measured.ruckQuickPct+'% inside 3 s, '+s.measured.rucks+' of our rucks timed' : 'time our rucks in Timing'},
  ]},
];
