/* Rugby's metrics: each of its numbers (sports/rugby/logic/stats.ts) as every
   report shows it, defined once (report/metric.ts says what a metric is).
   The score and Track's play are every sport's (report/common.ts). */

import { optionName, or, pc, plural, signed, NONE, type Metric as M } from '../../../sport-sdk';
import { KICK_OUTCOMES } from '../data/kicks';
import type { RugbyStats } from './stats';

type Metric = M<RugbyStats>;

/* A set piece's penalties and free kicks won and conceded, when any. */
const awards = (pf: number, pa: number, ff: number, fa: number) =>
  (pf || pa ? ' · penalties '+pf+' won, '+pa+' conceded' : '')+(ff || fa ? ' · free kicks '+ff+' won, '+fa+' conceded' : '');

/* A kick outcome's line before any kick has one. */
const noKicks = (s: RugbyStats) => s.kicksTagged ? 'kicks still to review' : 'no kicks tagged yet';

/** How each side's points came, under its points. */
export const scoreDetail = (s: RugbyStats, side: 'us' | 'opp') => side === 'us'
  ? s.ourTry+'T '+s.ourConv+'C '+s.ourPen+'P'
  : s.oppTry+'T '+s.oppConv+'C '+s.oppPen+'P';

/** Each side's line under its name in the Stats window: its tries. */
export const sideLine = (s: RugbyStats, side: 'us' | 'opp') => { const n = side === 'us' ? s.ourTry : s.oppTry; return n+(n === 1 ? ' try' : ' tries'); };

export const METRICS: Metric[] = [
  // Scoring
  {key: 'tries', label: 'Tries', value: s => s.ourTry+' – '+s.oppTry, sub: () => 'ours – theirs',
    about: 'ours – theirs', define: 'Tries scored by each side.'},
  {key: 'goals', label: 'Goal Kicking', value: s => pc(s.goalPct), sub: s => s.goalsTried ? s.goalsMade+' of '+s.goalsTried+' made' : 'goal kicks placed in Details',
    tone: 'pos', about: 'goal kicks made', define: 'Our conversions and penalty goals made, as a share of those attempted.'},
  {key: 'penChoices', label: 'Our Penalties Taken As', small: true, value: s => {
    const c = Object.entries(s.penChoices);
    return c.length ? c.sort((a, b) => b[1] - a[1]).map(([k, n]) => n+' '+optionName('penalty', 'option', k).toLowerCase()).join(' · ') : NONE;
  }, about: 'how our penalties were taken', define: 'What we did with the penalties we were awarded: kick to touch, at goal, tap, scrum.'},

  // Defence
  {key: 'tackles', label: 'Tackle Success', tone: 'pos', value: s => pc(s.tacklePct),
    sub: s => s.tackleTotal ? s.tackleMade+'/'+s.tackleTotal+' made' : s.tackleAttempts ? 'tackles still to review' : 'no tackles logged',
    about: 'completed of attempted', define: 'Completed tackles as a share of all tackle attempts.'},
  {key: 'papda', label: 'Opposition PAPDA', short: 'Opp PAPDA', value: s => or(s.papda),
    sub: s => s.tackleAttempts ? s.oppPass+' passes / '+s.tackleAttempts+' tackle attempts' : 'no tackle attempts',
    about: 'passes per tackle attempt', define: 'Opposition passes per team tackle attempt. A low figure means the defence forces contact early.'},
  {key: 'penalties', label: 'Penalties Conceded', tone: 'neg', value: s => s.penalties, sub: s => [
    ...Object.entries(s.penaltyReasons).sort((a, b) => b[1] - a[1]).map(([k, n]) => n+' '+optionName('penalty', 'reason', k).toLowerCase()),
    ...(s.freeKicks ? [plural(s.freeKicks, 'free kick')] : []),
    ...(s.penaltiesWon ? [s.penaltiesWon+' won'] : []),
  ].join(', '), about: 'discipline', define: 'All penalties awarded against the team, by offence where given.'},
  {key: 'turnovers', label: 'Turnovers Won/Lost', short: 'Turnovers W/L', value: s => s.turnoverWon+'/'+s.turnoverLost,
    about: 'breakdown contest', define: 'Possession won back, or given away, at the breakdown or in the tackle.'},
  {key: 'oppCarries', label: 'Opposition Carries', short: 'Opp Carries', value: s => s.oppCarries,
    sub: s => s.oppCarries ? s.gainlineConceded+' past the gainline, '+s.oppNoGainline+' stopped' : 'no opposition carries logged',
    about: 'carries into contact', define: 'Every opposition carry into contact, split by whether it got past the gainline.'},
  {key: 'gainlineConceded', label: 'Gainline Conceded', tone: 'neg', value: s => pc(s.gainlineConcededPct),
    sub: s => s.oppCarries ? s.gainlineConceded+' of '+s.oppCarries+' opposition carries' : 'no opposition carries logged',
    about: 'share of opposition carries', define: 'Opposition carries that get past the point of contact, as a share of all opposition carries.'},
  {key: 'oppLineBreaks', label: 'Opposition Line Breaks', short: 'Opp Line Breaks', tone: 'neg', value: s => s.oppLineBreak,
    sub: s => s.oppLineBreakPct !== null ? s.oppLineBreakPct+'% of opposition carries' : 'no opposition carries logged',
    about: 'defensive line breached', define: 'Opposition carrier breaches the defensive line entirely into open space.'},
  {key: 'oppEntries', label: 'Opposition 22m Entries', short: 'Opp 22m Entries', tone: 'neg', value: s => s.oppEntries,
    sub: s => s.oppPointsPer22 !== null ? s.oppPointsPer22+' pts conceded per entry' : 'no opposition entries',
    about: 'entries into our 22', define: 'Times the opposition brings the ball into the team’s 22.'},

  // Attack
  {key: 'gainline', label: 'Gainline Success', tone: 'pos', value: s => pc(s.gainlinePct),
    sub: s => s.carries ? s.gainlineMade+' of '+s.carries+' carries' : 'no carries logged',
    about: 'share of carries', define: 'Carries that get past the point of contact, as a share of all carries.'},
  {key: 'carries', label: 'Carries', value: s => s.carries,
    about: 'ball carries logged', define: 'Every ball carry into contact logged for the team.'},
  {key: 'lineBreaks', label: 'Line Break %', tone: 'pos', value: s => pc(s.lineBreakPct),
    sub: s => s.carries ? s.lineBreaks+' of '+s.carries+' carries' : 'no carries logged',
    about: 'share of carries', define: 'Carries that breach the defensive line entirely, as a share of all carries.'},
  {key: 'handling', label: 'Handling Errors', tone: 'neg', value: s => s.handlingErrors,
    sub: s => s.handlingPer100 !== null ? s.handlingPer100+' per 100 carries' : 'no carries logged',
    about: 'knock-ons and forward passes', define: 'Ball lost through knock-ons and forward passes. Also shown per 100 carries.'},
  {key: 'entries', label: '22m Entries', value: s => s.entries, sub: s => s.entriesSplit || 'no entries yet',
    about: 'carried and kicked combined', define: 'Times the team brings the ball into the opposition 22, split by whether the ball was carried or kicked in.'},
  {key: 'pointsPer22', label: 'Points per 22m Entry', short: 'Points per Entry', value: s => or(s.pointsPer22),
    sub: s => s.entries ? s.ourPoints+' pts / '+s.entries+' entries' : 'no 22m entries',
    about: 'territory converted', define: 'Points scored divided by all 22m entries, carried and kicked — territory converted into score.'},
  {key: 'ourPapda', label: 'Team PAPDA', value: s => or(s.ourPapda),
    sub: s => s.oppTackleAttempt ? s.ourPass+' team passes / '+s.oppTackleAttempt+' opp tackle attempts' : 'no opp tackle attempts',
    about: 'passes per opposition tackle', define: 'Team passes per opposition tackle attempt. A high figure means time and space on the ball.'},

  // Set piece
  {key: 'lineouts', label: 'Lineouts Won/Lost', short: 'Lineouts W/L', value: s => s.lineoutWon+'/'+s.lineoutLost,
    sub: s => (s.lineoutSteals ? 'including '+s.lineoutSteals+' stolen on their throw' : 'including steals')+awards(s.lineoutPensFor, s.lineoutPensAgainst, s.lineoutFKsFor, s.lineoutFKsAgainst),
    about: 'including steals', define: 'Own throw retained or lost, including steals against the opposition throw.'},
  {key: 'lineoutZones', label: 'Our Lineouts by Zone (won/lost)', small: true, needs: {details: ['lineout.zone']}, value: s => {
    const z = Object.entries(s.lineoutByZone);
    return z.length ? z.map(([k, n]) => optionName('lineout', 'zone', k)+' '+n.won+'/'+n.lost).join(' · ') : NONE;
  }, about: 'by where on the line we threw', define: 'Our throws won and lost, by where on the line they went (front, middle, back).'},
  {key: 'scrums', label: 'Scrums Won/Lost', short: 'Scrums W/L', value: s => s.scrumWon+'/'+s.scrumLost,
    sub: s => s.scrumAgainstHead+' won against head'+awards(s.scrumPensFor, s.scrumPensAgainst, s.scrumFKsFor, s.scrumFKsAgainst),
    about: 'own feed (against head)', define: 'Own feed retained or lost. Scrums won against the head are shown separately.'},

  // Kicking
  {key: 'kpao', label: 'KPAO %', tone: 'pos', value: s => pc(s.kickAdvantage),
    sub: s => s.kicksTotal ? s.kicksWithAdvantage+' of '+s.kicksTotal+' kicks from hand with positive outcome' : s.kicksTagged ? 'kicks still to review' : 'no kicks tagged yet',
    about: 'positive attacking outcome', define: 'Kick with Positive Attacking Outcome — share of kicks from hand that gained an advantage.'},
  {key: 'kicks', label: 'Kicks from Hand', value: s => s.kicksTagged,
    sub: s => s.kicksTagged > s.kicksTotal ? s.kicksTotal+' with an outcome so far' : 'open play only',
    about: 'open play only', define: 'Our kicks in open play — place kicks and restarts are excluded. Their outcomes count once reviewed.'},
  ...KICK_OUTCOMES.map((o): Metric => ({key: 'kick-'+o.key, label: o.name, minor: true, value: s => s.kickOutcomes[o.key] || 0,
    sub: s => s.kicksTotal ? s.kickOutcomePct[o.key]+'% of kicks from hand' : noKicks(s),
    define: 'Kicks from hand whose outcome was '+o.name.toLowerCase()+'.'})),
  {key: 'kick-none', label: 'No Advantage', minor: true, value: s => s.kicksNoAdvantage,
    sub: s => s.kicksTotal ? s.kicksNoAdvantagePct+'% of kicks from hand' : noKicks(s),
    define: 'Kicks from hand that gained nothing.'},

  // Distance and ruck speed
  {key: 'carryDist', label: 'Carry Distance', value: s => s.measured.carries ? Math.round(s.measured.carryGainTotal)+' m' : NONE,
    sub: s => s.measured.carries ? signed(s.measured.carryGainAvg!)+' per carry, '+s.measured.carries+' carries measured' : 'place carries in Details',
    about: 'metres gained carrying', define: 'Metres gained by our carries that were placed, in all and per carry.'},
  {key: 'kickDist', label: 'Kick Distance', needs: {locate: ['kick']}, value: s => s.measured.kickLengthAvg !== null ? Math.round(s.measured.kickLengthAvg)+' m' : NONE,
    sub: s => { const m = s.measured; return m.kicks ? 'average length; '+signed(m.kickGainAvg!)+' territory each, '+Math.round(m.kickGainTotal)+' m in all ('+m.kicks+' kicks)' : 'place kicks in Details'; },
    about: 'average kick length', define: 'The average length of our placed kicks from hand, and the territory each gained.'},
  {key: 'kickTarget', label: 'Kick Target', needs: {locate: ['kick']}, value: s => s.measured.outside15Pct !== null ? s.measured.outside15Pct+'% wide' : NONE,
    sub: s => s.measured.kicks ? s.measured.outside15+' landed outside the 15s, '+s.measured.inside15+' inside' : 'where placed kicks landed',
    about: 'landed outside the 15s', define: 'Where our placed kicks landed: outside the 15m lines or inside them.'},
  {key: 'ruckSpeed', label: 'Ruck Speed', needs: {passes: ['rucks']}, value: s => s.measured.ruckAvg !== null ? s.measured.ruckAvg.toFixed(1)+' s' : NONE,
    sub: s => s.measured.rucks ? s.measured.ruckQuickPct+'% inside 3 s, '+s.measured.rucks+' of our rucks timed' : 'time our rucks in Timing',
    about: 'tackle to ball out', define: 'Our rucks’ time from the tackle to the ball out, timed in Timing, and the share inside 3 s.'},
];
