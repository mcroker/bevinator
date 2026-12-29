/* ---------------------------------------------------------------
   THE RUGBY ENGINE — what the laws and Trace's clicks imply
   Who had the ball before and after a moment says a lot: the side that
   threw into a lineout and the side with the ball after it; the feed at a
   scrum; where a kick put the ball; a change of possession in open play.
   Each rule only suggests when the evidence is clean: a click soon after,
   and no new stoppage first.
---------------------------------------------------------------- */

import { periodNums, matchEvents, attrOf, isSetPiece, isSuggested, winnerOutcome, isRejected, eventSeconds, isExternal, marksIn, setPieceWinner, trackedEntries, isDeadMark, made, real, taggedNear, type TagEvent, type Engine, type Guess, type Made } from '../../../sport-sdk';
import { kickGuess, penaltyOptionGuess, setPieceFill } from './guess';

/** Possession changing hands in open play: no stoppage, scrum, lineout
    or restart in between, and no kick (a kick changing hands isn't a
    turnover). A click for nobody's ball (a contest) is passed over. After
    a lineout or scrum with a confirmed winner, clicks for the other side
    while it's still on (the throw, the feed) are the set piece's, not a
    turnover: the ball is the winner's from their first click. */
const SET_PIECE_FOR = 20; // seconds a set piece can take before its winner's first click
function turnoverEvents(out: Made[]){
  for(const half of periodNums()){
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
  for(const half of periodNums()){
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

/* Every kick at goal is one goal kick, by its kind (the catalogue's
   goalKick). One is made for each try (its conversion) and each penalty
   kicked at goal (Shot at goal, or missed and played on) that hasn't one:
   for an answer later, not a suggestion. Veo's Conversion marker, C or g
   tagged, or one already made is that one. */
const KICK_WINDOW = {conversion: 240, penalty: 180};
type GoalKind = keyof typeof KICK_WINDOW;
/** What a try or penalty calls for: a kick of this kind, by this side. */
function kickFor(e: TagEvent): {kind: GoalKind; side: 'us' | 'opp'} | null {
  const side = attrOf(e, 'side');
  if(side !== 'us' && side !== 'opp') return null;
  if(e.type === 'try') return {kind: 'conversion', side};
  // A penalty's side is who conceded it: the other side kicks.
  const option = e.attrs?.option ?? e.auto?.attrs?.option ?? '';
  if(e.type === 'penalty' && ['shot', 'shotMissed'].includes(option)) return {kind: 'penalty', side: side === 'us' ? 'opp' : 'us'};
  return null;
}
/** The goal kicks of a kind in the window after a try or penalty, by
    their time (the video's, else the match clock's): Veo's still to confirm
    too, its kind suggested; `rejected` too when asked (one rejected was
    said not to be a kick, so none is made in its place). */
const kicksAfter = (e: TagEvent, kind: GoalKind, rejected = false) => {
  const t = eventSeconds(e);
  if(t === null) return [];
  return matchEvents().filter(k => {
    const at = eventSeconds(k);
    return k.type === 'goalKick' && (rejected || !isRejected(k)) && k.half === e.half && (attrOf(k, 'kind') ?? k.auto?.attrs?.kind) === kind
      && at !== null && at >= t && at - t <= KICK_WINDOW[kind];
  });
};
function goalKickEvents(out: TagEvent[]){
  for(const e of matchEvents()){
    const want = isSuggested(e) ? null : kickFor(e), t = eventSeconds(e);
    if(!want || t === null || kicksAfter(e, want.kind, true).length) continue;
    // A shot known to have missed comes already answered.
    const missed = (e.attrs?.option ?? e.auto?.attrs?.option) === 'shotMissed';
    // At the try's or whistle's own time, not a guess at the kick's: a kick
    // with the ball dead is read where it is (Trace's scan for the restart,
    // ▶ Kick), and a guess there could be after the restart. ⟲ Set to video
    // time puts it on the kick.
    out.push({id: ('auto-gk-'+e.id).slice(0, 64), type: 'goalKick', half: e.half, time: e.time, videoTime: t,
      attrs: {kind: want.kind, side: want.side}, link: e.id, ...(missed ? {outcome: 'missed'} : {})});
  }
}
/** A goal kick's side, when none was given (g pressed with the ball dead):
    the side the try or penalty before it calls on to kick, of its kind. */
function goalKickSide(g: TagEvent): Guess | null {
  const kind = attrOf(g, 'kind') as GoalKind | undefined;
  if(!kind || !(kind in KICK_WINDOW)) return null;
  const src = matchEvents().filter(e => !isSuggested(e) && kickFor(e)?.kind === kind && kicksAfter(e, kind).includes(g)).pop();
  const side = src && kickFor(src)?.side;
  return side ? {attrs: {side}} : null;
}
/* Older builds kept a kick at goal twice: the goal kick made for a try or
   penalty beside the conversion Veo suggested or was tagged (both goal
   kicks now, LEGACY), and the conversion or penalty goal a made goal kick
   added for its points (linked to it). Each folds into the other record. */
function goalKickPairs(): {from: string; into: string}[] {
  const pairs: {from: string; into: string}[] = [];
  const gks = matchEvents().filter(e => e.type === 'goalKick' && !isRejected(e));
  for(const g of gks){
    // Its points, made by an older build: the goal kick it was made for is it.
    const of = g.link ? gks.find(x => x.id === g.link) : undefined;
    if(of){ pairs.push({from: g.id, into: of.id}); continue; }
    // Made for a try or penalty, beside another kick of that kind for it.
    const src = g.id.startsWith('auto-gk-') && g.link ? matchEvents().find(x => x.id === g.link) : undefined;
    const want = src && kickFor(src);
    const other = want && kicksAfter(src!, want.kind).find(x => x !== g && !x.id.startsWith('auto-gk-'));
    if(other) pairs.push({from: g.id, into: other.id});
  }
  return pairs;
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
    {kind: 'fill', id: 'goalKickSide', why: 'the side the try or penalty before it gave the kick to',
      applies: e => e.type === 'goalKick' && !e.attrs?.side, guess: e => goalKickSide(e)},
    {kind: 'real', id: 'goalKick', why: 'a conversion after a try, or a penalty kicked at goal', make: out => goalKickEvents(out)},
    {kind: 'merge', id: 'goalKickTwice', why: 'one kick at goal kept twice by an older build', pairs: goalKickPairs},
  ],
  idPrefix: /^auto-(to|e22|ko|gk)-/,
  oldBy: ['turnover', 'entry', 'knockOn', 'goalKick'],
};
