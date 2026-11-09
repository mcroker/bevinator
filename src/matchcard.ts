/* ---------------------------------------------------------------
   MATCH CARD — an optional extra
   The RFU's competition match card, as the PDF the clubs download from
   GMS: both team sheets, the points and tries, and the scoring sequence
   when it's filled in. Importing it fills the team names (if blank) and
   our squad, and keeps the card on the match to set against what was
   tagged. Nothing else depends on it.
---------------------------------------------------------------- */

import { changed } from './store';
import { state } from './state';
import type { MatchCard } from './types';
import { readMatchCard } from './cardpdf';
import { cleanCard } from './sanitize';
import { pushCard, pushSquad, pushTeams } from './sync/sync';
import { computeStats } from './stats';
// Rugby's: the RFU's card, read only when the sport has one (sport().matchCard).
import type { RugbyStats } from './sports/rugby/stats';
import { say } from './flash';

/* ---- on the match ---- */

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !['rfc', 'rugby', 'club', 'the'].includes(w)));
const overlap = (a: string, b: string) => { const w = words(b); return [...words(a)].filter(x => w.has(x)).length; };

/** Which side is ours: the one sharing most words with our team's name
    (else not the opposition's), else home. Swap fixes a wrong guess. */
function guessOurs(card: MatchCard): 'home' | 'away' {
  const home = overlap(state.team, card.home.name) - overlap(state.opp, card.home.name);
  const away = overlap(state.team, card.away.name) - overlap(state.opp, card.away.name);
  return away > home ? 'away' : 'home';
}

export const ourCard = (c: MatchCard) => c[c.ours];
export const theirCard = (c: MatchCard) => c[c.ours === 'home' ? 'away' : 'home'];

/** Our sheet as the squad, and the names where they're blank. */
function applyOurSide(card: MatchCard, renameFrom?: {team: string; opp: string}){
  const us = ourCard(card), them = theirCard(card);
  if(us.players.length){ state.squad = us.players.map(p => ({num: p.num, name: p.name})).sort((a, b) => a.num - b.num); pushSquad(); }
  const was = renameFrom;
  const team = !state.team || (was && state.team === was.team) ? us.name : state.team;
  const opp = !state.opp || (was && state.opp === was.opp) ? them.name : state.opp;
  if(team !== state.team || opp !== state.opp){ state.team = team.slice(0, 80); state.opp = opp.slice(0, 80); pushTeams(); }
}

export async function importMatchCard(file: File){
  try{
    const card = cleanCard(await readMatchCard(new Uint8Array(await file.arrayBuffer())))!;
    card.ours = guessOurs(card);
    state.card = card;
    pushCard();
    applyOurSide(card);
    const us = ourCard(card);
    say('card', 'Read: '+card.home.name+' v '+card.away.name+'. Squad set from '+us.name+'\'s sheet ('+us.players.length+' players).');
  }catch(err){
    say('card', 'Couldn\'t read that: '+(err instanceof Error ? err.message : String(err)), true);
  }
}

/** We were the other side: our squad and names follow. */
export function swapCardSides(){
  const c = state.card;
  if(!c) return;
  const was = {team: ourCard(c).name, opp: theirCard(c).name};
  c.ours = c.ours === 'home' ? 'away' : 'home';
  pushCard();
  applyOurSide(c, was);
  say('card', 'Squad set from '+ourCard(c).name+'\'s sheet.');
  changed();
}

/** Take the card off the match. The squad and names stay. */
export function removeMatchCard(){
  state.card = null;
  pushCard();
  say('card', '');
  changed();
}

/** The card's tries and points beside what was tagged, ours first:
    a line saying where they differ, or null when they agree. */
export function cardCheck(): string | null {
  const c = state.card;
  if(!c) return null;
  const s = computeStats('all') as RugbyStats, us = ourCard(c), them = theirCard(c);
  const off: string[] = [];
  if(us.tries !== null && us.tries !== s.ourTry) off.push('our tries '+s.ourTry+' (card '+us.tries+')');
  if(them.tries !== null && them.tries !== s.oppTry) off.push('their tries '+s.oppTry+' (card '+them.tries+')');
  if(us.pts !== null && them.pts !== null && (us.pts !== s.score.us || them.pts !== s.score.opp)) off.push('score '+s.score.us+'–'+s.score.opp+' (card '+us.pts+'–'+them.pts+')');
  return off.length ? 'Tagged: '+off.join(', ') : null;
}
