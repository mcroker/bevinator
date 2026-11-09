/* ---------------------------------------------------------------
   THE RUGBY ENGINE — what the laws and Trace's clicks imply
   Who had the ball before and after a moment says a lot: the side that
   threw into a lineout and the side with the ball after it; the feed at a
   scrum; where a kick put the ball; a change of possession in open play.
   Each rule only suggests when the evidence is clean: a click soon after,
   and no new stoppage first.
---------------------------------------------------------------- */

import { matchEvents, attrOf, def, isSetPiece, isSuggested, winnerOutcome, isRejected, eventSeconds, isExternal, marksIn, setPieceWinner, trackedEntries, isDeadMark, made, real, taggedNear, type PeriodNum, type TagEvent, type Engine, type Made } from '../../../sport-sdk';
import { kickGuess, penaltyOptionGuess, setPieceFill } from './guess';

/** Possession changing hands in open play: no stoppage, scrum, lineout
    or restart in between, and no kick (a kick changing hands isn't a
    turnover). A click for nobody's ball (a contest) is passed over. After
    a lineout or scrum with a confirmed winner, clicks for the other side
    while it's still on (the throw, the feed) are the set piece's, not a
    turnover: the ball is the winner's from their first click. */
const SET_PIECE_FOR = 20; // seconds a set piece can take before its winner's first click
function turnoverEvents(out: Made[]){
  for(const half of [1, 2] as PeriodNum[]){
    let poss: 'us' | 'opp' | undefined, since = 0;
    let sp: {winner: 'us' | 'opp'; until: number} | null = null;
    for(const m of marksIn(half)){
      if(isDeadMark(m) || (m.kind === 'ball' && m.value === 'live')){
        poss = undefined;
        const w = setPieceWinner(m);
        sp = w ? {winner: w, until: m.t + SET_PIECE_FOR} : null;
        continue;
      }
      if(m.kind !== 'zone') continue;
      if(sp && m.t <= sp.until){
        if(m.poss !== sp.winner) continue;
        sp = null;
      } else sp = null;
      if(m.how){ poss = m.how === 'kickOff' ? undefined : m.poss; since = m.t; continue; }
      if(!m.poss) continue;
      if(poss && m.poss !== poss && m.tv !== 'no' && !isExternal(m)
        && !taggedNear(['kick', 'kickOff'], half, since - 1, m.t + 1) && !taggedNear(['turnover'], half, m.t - 5, m.t + 5)
        // A turnover suggested by an earlier build, under a random id.
        && !matchEvents().some(e => e.type === 'turnover' && e.auto?.from === m.id && !e.id.startsWith('auto-to-'))){
        out.push(made('auto-to-'+m.id, 'turnover', m, {outcome: winnerOutcome('turnover', m.poss), from: m.id}));
      }
      poss = m.poss; since = m.t;
    }
  }
}

/** Into their 22 with our ball, or ours with theirs, carried or kicked
    (`via`). Our kicked entry is our kick's own outcome, so it isn't made
    again here; theirs is, as their kicks have no entry outcome counted. */
const KICK_LEAD = 12; // seconds: an entry this soon after the side's kick was made by the kick

function entryEvents(out: Made[]){
  for(const half of [1, 2] as PeriodNum[]){
    const kicksBy = (opp: boolean) => matchEvents().filter(e => e.type === 'kick' && e.half === half && (e.attrs?.by === 'opp') === opp)
      .map(eventSeconds).filter((t): t is number => t !== null);
    const kicks = {us: kicksBy(false), opp: kicksBy(true)};
    for(const e of trackedEntries(half)){
      const x = {...e, via: kicks[e.side].some(k => k <= e.t && e.t - k <= KICK_LEAD) ? 'kick' : 'carry'};
      if(x.via === 'kick' && x.side === 'us') continue;
      if(real().some(e => e.type === 'entry22' && e.half === half && attrOf(e, 'side') === x.side
        && Math.abs((eventSeconds(e) ?? -1e9) - x.t) <= 10)) continue;
      out.push(made('auto-e22-'+x.m.id, 'entry22', x.m, {attrs: {side: x.side, via: x.via}, from: x.m.id}));
    }
  }
}

/* A conversion attempt for each of our tries, and a penalty attempt for
   each of our penalties taken as a shot, for Locate: not suggestions, but
   events for an answer later. Timed at the conversion itself when it's
   there (tagged, or Veo's), else a little after. */
function goalKickEvents(out: TagEvent[]){
  const linked = new Set(matchEvents().filter(e => e.type === 'goalKick' && e.link).map(e => e.link));
  for(const e of matchEvents()){
    const kind = e.type === 'try' && attrOf(e, 'side') === 'us' ? 'conversion'
      : e.type === 'penalty' && attrOf(e, 'side') === 'opp' && ['shot', 'shotMissed'].includes(e.attrs?.option ?? e.auto?.attrs?.option ?? '') ? 'penalty' : '';
    const t = eventSeconds(e);
    if(!kind || linked.has(e.id) || t === null || isSuggested(e)) continue;
    const conv = matchEvents().find(k => def(k.type).deadKick && !isSuggested(k) && k.half === e.half && k.videoTime != null && k.videoTime > t && k.videoTime - t < 240)
      ?? matchEvents().find(k => def(k.type).deadKick && !isRejected(k) && k.half === e.half && k.videoTime != null && k.videoTime > t && k.videoTime - t < 240);
    const at = conv?.videoTime ?? t + (kind === 'conversion' ? 60 : 30);
    // A shot known to have missed comes already answered.
    const missed = (e.attrs?.option ?? e.auto?.attrs?.option) === 'shotMissed';
    out.push({id: ('auto-gk-'+e.id).slice(0, 64), type: 'goalKick', half: e.half, time: conv?.time ?? e.time, videoTime: missed ? t + 2 : at,
      attrs: {kind}, link: e.id, ...(missed ? {outcome: 'missed'} : {})});
  }
}

export const RUGBY: Engine = {
  id: 'rugby', name: 'rugby inference',
  rules: [
    {kind: 'fill', id: 'setPiece', why: 'the throw or feed from the whistle, won by whoever had the ball next, else whoever put it in',
      applies: e => isSetPiece(e.type) && !e.outcome, guess: e => setPieceFill(e)},
    {kind: 'fill', id: 'kick', why: 'where the ball was next, and whose',
      applies: e => e.type === 'kick' && !e.outcome && e.attrs?.by !== 'opp', guess: e => kickGuess(e)},
    {kind: 'fill', id: 'penaltyOption', why: 'how play restarted after the whistle, and by whom',
      applies: e => (e.type === 'penalty' || e.type === 'freeKick') && (!e.attrs?.option || !e.attrs?.side), guess: e => penaltyOptionGuess(e)},
    {kind: 'make', id: 'turnover', why: 'possession changed hands in open play', make: out => turnoverEvents(out)},
    {kind: 'make', id: 'entry', why: 'carried into the 22 (Track)', make: out => entryEvents(out)},
    {kind: 'real', id: 'goalKick', why: 'a conversion after our try, or our penalty kicked at goal', make: out => goalKickEvents(out)},
  ],
  idPrefix: /^auto-(to|e22|ko|gk)-/,
  oldBy: ['turnover', 'entry', 'knockOn', 'goalKick'],
};
