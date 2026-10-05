/* ---------------------------------------------------------------
   STATISTICAL OBSERVATIONS
   A rules engine, not a language model. It reads the tagged numbers
   against the reference points the reports already work to, and
   drafts bullets to edit rather than a blank page.
---------------------------------------------------------------- */

import { $, $input } from './dom';
import { state } from './state';
import { KICK_OUTCOMES } from './constants';
import type { Observations } from './types';
import { computeStats } from './stats';
import { saveState } from './persistence';
import { pushObservations } from './sync/sync';

function n1(v: number){ return (Math.round(v*10)/10).toFixed(1); }
function plural(n: number, one: string, many: string){ return n === 1 ? one : many; }

export function generateObservations(): Observations {
  const s = computeStats('all');
  const a = computeStats(1);
  const b = computeStats(2);
  const bothHalves = (a.tackleAttempts + a.carries) > 0 && (b.tackleAttempts + b.carries) > 0;

  const D: string[] = [], A: string[] = [], S: string[] = [], K: string[] = [];

  /* ---- defence ---- */
  // Reviewed tackles only: one tagged in Detailed mode has no result yet.
  if(s.tackleTotal){
    const p = s.tacklePct!;
    const from = s.tackleMade+' from '+s.tackleTotal+' '+plural(s.tackleTotal,'attempt','attempts');
    if(s.tackleTotal < 10) D.push('Tackle success of '+p+'%, '+from+'. Too few attempts to read much into the percentage.');
    else if(p >= 90) D.push('Tackle success of '+p+'%, '+from+'. That is excellent and both the individual technique and the defensive system are holding up.');
    else if(p >= 80) D.push('Tackle success of '+p+'%, '+from+'. Solid, though where the misses happened matters as much as how many there were.');
    else D.push('Tackle success of '+p+'%, '+from+'. That is below where it needs to be, and the location of the misses is worth a watch back.');
  }
  if(s.papda !== null){
    const pv = parseFloat(s.papda), v = n1(pv);
    if(pv <= 1.5) D.push('A PAPDA of '+v+' is very good, with the opposition stopped before they could string passes together.');
    else if(pv <= 3) D.push('A PAPDA of '+v+' sits in the aggressive band, so the line was getting off and forcing contact early.');
    else if(pv <= 4) D.push('A PAPDA of '+v+' is on the passive side, with the opposition given time to move the ball before contact.');
    else D.push('A PAPDA of '+v+' is passive. The opposition kept the ball moving with little pressure on them.');
  }
  if(bothHalves && a.papda !== null && b.papda !== null && Math.abs(parseFloat(a.papda) - parseFloat(b.papda)) >= 0.4){
    if(parseFloat(b.papda) > parseFloat(a.papda)) D.push('PAPDA moved from '+n1(Number(a.papda))+' in H1 to '+n1(Number(b.papda))+' in H2, so defensive intensity and organisation dropped off after the break.');
    else D.push('PAPDA came down from '+n1(Number(a.papda))+' in H1 to '+n1(Number(b.papda))+' in H2, so the defence tightened up after the break.');
  }
  if(s.oppCarries >= 10){
    const g = s.gainlineConcededPct!;
    if(g >= 50) D.push('The opposition got past the gainline on '+g+'% of their carries, '+s.gainlineConceded+' of '+s.oppCarries+'. At or above half is too often and it puts the defence on the back foot for the next phase.');
    else if(g <= 35) D.push('Gainline conceded on '+g+'% of opposition carries, '+s.gainlineConceded+' of '+s.oppCarries+', which is a good return and a marker of a dominant defence.');
  }
  if(s.oppLineBreak > 0 && s.gainlineConceded > 0){
    D.push(s.oppLineBreak+' opposition line break'+(s.oppLineBreak===1?'':'s')+' from '+s.gainlineConceded+' gainlines conceded. Getting past the point of contact is one thing, breaking the line entirely is what turns into points.');
  }
  if(s.oppEntries > 0){
    const per = n1(s.oppPoints / s.oppEntries);
    D.push(s.oppEntries+' opposition entries into the 22 for '+s.oppPoints+' points, '+per+' per entry. Holding that under 3 is what keeps a defence in the game.');
  }
  if(s.penalties >= 10) D.push(s.penalties+' penalties conceded is too many. Worth checking on the footage whether they cluster around one part of the pitch or one type of offence.');
  else if(s.penalties >= 6) D.push(s.penalties+' penalties conceded. Not alarming on its own, but worth seeing whether they cluster in our own half.');
  if(s.turnoverLost > s.turnoverWon) D.push('Turnovers went against us, '+s.turnoverWon+' won against '+s.turnoverLost+' lost. Usually that is arrival speed at the ruck in attack rather than anything at the tackle.');

  /* ---- attack ---- */
  if(s.carries){
    const p = s.gainlinePct;
    const from = s.carries+' '+plural(s.carries,'carry','carries');
    if(s.carries < 10) A.push('Gainline success of '+p+'% from '+from+'. Too few carries to read much into the percentage.');
    else if(p >= 50) A.push('Gainline success of '+p+'% from '+from+'. Anything near half is the mark to hold and it is a good indicator of dominance.');
    else if(p >= 40) A.push('Gainline success of '+p+'% from '+from+'. Closer to 50% will increase the chances of winning the game.');
    else A.push('Gainline success of '+p+'% from '+from+'. That may speak to differences in size and to good opposition defence, but the carrier winning the collision is the thing to work on.');
  }
  if(s.entries > 0){
    const ppv = parseFloat(s.pointsPer22!), v = n1(ppv);
    if(ppv >= 3) A.push(s.ourPoints+' points from '+s.entries+' entries into the 22, '+v+' per entry. Anything over 3 increases the chance of winning.');
    else if(ppv >= 2.7) A.push(s.ourPoints+' points from '+s.entries+' entries into the 22, '+v+' per entry, which is about where it needs to be. Above 3 is the target.');
    else A.push('Points efficiency is '+v+' per 22m entry, '+s.ourPoints+' points from '+s.entries+' entries. The ideal is 2.7 or better, so there are points being left out there.');
  } else if(s.carries){
    A.push('No entries into the opposition 22 were tagged, so points efficiency cannot be read from this half.');
  }
  if(s.carries && s.lineBreakPct !== null){
    if(s.lineBreakPct >= 10) A.push('Line breaks on '+s.lineBreakPct+'% of carries, '+s.lineBreaks+' of '+s.carries+'. That is a strong return and suggests the strike runners are getting the ball in space.');
    else if(s.lineBreaks === 0 && s.carries >= 10) A.push('No line breaks logged across '+s.carries+' carries. Worth looking at whether the ball is getting beyond the first few defenders.');
  }
  if(s.carries && s.handlingPer100 !== null && parseFloat(s.handlingPer100) >= 10){
    A.push(s.handlingErrors+' handling errors, '+s.handlingPer100+' per 100 carries. Worth noting where on the pitch they happen and whether they come in contact or in the pass.');
  }
  if(s.ourPapda !== null){
    const opv = parseFloat(s.ourPapda), v = n1(opv);
    if(opv >= 2) A.push('A team PAPDA of '+v+' shows time and space on the ball, with more than two passes going in before contact on average.');
    else if(opv < 1.3) A.push('A team PAPDA of '+v+' means we were being closed down quickly, with contact coming after roughly one pass.');
  }
  if(bothHalves && a.carries >= 8 && b.carries > 0 && (a.carries - b.carries) / a.carries >= 0.25){
    A.push('Carries fell from '+a.carries+' in H1 to '+b.carries+' in H2. That can be tiredness, or it can be losing the ball more, and the footage will say which.');
  }

  /* ---- set piece ---- */
  const lTotal = s.lineoutWon + s.lineoutLost;
  if(lTotal){
    const lp = Math.round((s.lineoutWon/lTotal)*100);
    if(lp === 100) S.push('Lineout returned '+s.lineoutWon+' from '+lTotal+' on our own throw. A platform that reliable is worth attacking from, and shortened lineouts with a pass off the top would get the ball wider quicker.');
    else if(lp >= 80) S.push('Lineout returned '+s.lineoutWon+' from '+lTotal+', '+lp+'% on our own throw. Sound, and it is the set piece that most increases the speed of attack when it works.');
    else S.push('Lineout returned '+s.lineoutWon+' from '+lTotal+', '+lp+'% on our own throw. Losing that much of our own ball costs attacking platform, and a shorter lineout may be the simpler fix.');
  }
  const scTotal = s.scrumWon + s.scrumLost;
  if(scTotal){
    if(s.scrumLost === 0) S.push('Scrum held '+s.scrumWon+' from '+scTotal+' on our own feed with nothing lost.');
    else S.push('Scrum returned '+s.scrumWon+' from '+scTotal+' on our own feed, with '+s.scrumLost+' lost.');
  }
  if(s.scrumAgainstHead > 0) S.push(s.scrumAgainstHead+' scrum'+(s.scrumAgainstHead===1?'':'s')+' won against the head, which is a real positive and hands us possession in a settled position.');
  if(!lTotal && !scTotal) S.push('No set piece was tagged in this period.');

  /* ---- kicking ---- */
  if(!s.kicksTotal && s.kicksTagged){
    K.push(s.kicksTagged+' kick'+(s.kicksTagged===1?'':'s')+' from hand tagged, with the outcomes still to review.');
  } else if(!s.kicksTotal){
    K.push('No kicks from hand were tagged. Teams that kick more win close to 80% of their matches, so it is worth asking whether kicking is being left out of the game plan.');
  } else {
    const p = s.kickAdvantage!;
    if(p >= 50) K.push(s.kicksTotal+' kicks from hand with '+p+'% leading to a positive attacking outcome. Above the 40 to 50% band that a good kicking performance sits in.');
    else if(p >= 40) K.push(s.kicksTotal+' kicks from hand with '+p+'% leading to a positive attacking outcome, which is a good return. Not every kick can come off.');
    else K.push(s.kicksTotal+' kicks from hand with '+p+'% leading to a positive attacking outcome. That is below the 40 to 50% band, so kicking presents an opportunity to improve the attacking game.');

    const ranked = KICK_OUTCOMES
      .map(o => ({name:o.name, c:s.kickOutcomes[o.key]||0}))
      .filter(o => o.c > 0)
      .sort((x,y) => y.c - x.c);
    if(ranked.length){
      const top = ranked[0];
      K.push(top.name.toLowerCase().charAt(0).toUpperCase()+top.name.toLowerCase().slice(1)+' was the most common outcome, '+top.c+' of '+s.kicksTotal+' kicks, '+Math.round((top.c/s.kicksTotal)*100)+'%.');
    }
    const none = s.kicksTotal - s.kicksWithAdvantage;
    if(none > 0) K.push(none+' of '+s.kicksTotal+' kicks gained nothing, '+Math.round((none/s.kicksTotal)*100)+'%. Worth looking at the starting position and the angle to touch on those.');
    if(s.kicksTotal <= 3) K.push('Only '+s.kicksTotal+' kick'+(s.kicksTotal===1?'':'s')+' from hand, so there is not much to read into the percentage.');
  }

  return {
    defence: D.slice(0,6),
    attack: A.slice(0,6),
    setpiece: S.slice(0,4),
    kicking: K.slice(0,4)
  };
}


export function paintObservations(){
  $input('obsDefence').value  = state.observations.defence.join('\n');
  $input('obsAttack').value   = state.observations.attack.join('\n');
  $input('obsSetpiece').value = state.observations.setpiece.join('\n');
  $input('obsKicking').value  = state.observations.kicking.join('\n');
}

export function readObservations(): Observations {
  const grab = (id: string) => $input(id).value.split('\n').map(l=>l.trim()).filter(Boolean);
  state.observations = {
    defence:  grab('obsDefence'),
    attack:   grab('obsAttack'),
    setpiece: grab('obsSetpiece'),
    kicking:  grab('obsKicking')
  };
  return state.observations;
}

export function onObsEdit(){
  state.observationsTouched = true;
  readObservations();
  pushObservations();
  saveState();
}

export function regenerateObservations(){
  state.observations = generateObservations();
  state.observationsTouched = false;
  paintObservations();
  pushObservations();
  saveState();
  const el = $('obsMsg');
  el.textContent = 'Redrafted from the current numbers';
  setTimeout(()=>{ el.textContent=''; }, 3000);
}

export function refreshObservationsIfUntouched(){
  if(state.observationsTouched) return;
  state.observations = generateObservations();
  paintObservations();
}
