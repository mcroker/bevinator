import { $, $$, $input, appRoot } from './dom';
import { oppName, state, teamName, type MsgKey } from './state';
import { changed, storeVersion, subscribe } from './store';
import { isEditing } from './flash';
import { SHARE_LABELS } from './sync/sync';
import { KICK_OUTCOMES } from './constants';
import { eventLabel, fits, isEventType, isSuggested, needsReview, optionName } from './catalogue';
import { paintReview } from './review';
import { computeStats } from './stats';
import { paintTagMode, updateUndoBar } from './tagging';
import { canSeek, currentSeconds, fmtClock, paintClock } from './clock';
import { paintMapChips } from './maps/list';
import { drawPitch } from './maps/pitch';
import { contextAt, trackStats } from './track';
import { playerStats, playerTag } from './players';
import { escapeXml } from './maps/tools';

function txt(id: string, v: string | number){
  $(id).textContent = String(v);
}

/* Every tag button's count: data-count is the button's own data-arg
   (type, type:outcome, then details), counted in the half on show. */
function paintCounts(){
  const evs = state.events.filter(e => (state.currentHalf==='all' || e.half===state.currentHalf) && !isSuggested(e));
  $$<HTMLElement>('[data-count]').forEach(el => {
    const [type, outcome, ...kv] = el.dataset.count!.split(':');
    if(!isEventType(type)) return;
    const attrs = kv.length ? Object.fromEntries(kv.map(p => p.split('='))) : undefined;
    el.textContent = String(evs.filter(e => fits(e, type, outcome || undefined, attrs)).length);
  });
  $$<HTMLElement>('[data-todo]').forEach(el => {
    const n = evs.filter(e => e.type === el.dataset.todo && needsReview(e)).length;
    el.textContent = n ? n+' to review' : '';
  });
}

/** Something changed: mark it, and repaint. (Changes from other windows
    are repainted by the subscription below.) */
export function render(){
  changed();
  paint();
}

let painted = -1;
subscribe(() => {
  if(painted === storeVersion()) return;
  try{ paint(); }catch(e){ /* not mounted yet */ }
});

/* Ids of the elements each card's message goes in. */
const MSG_EL: Record<MsgKey, string> = {
  track: 'ltTrackMsg', meas: 'ltMeasMsg', ruck: 'ltRuckMsg', players: 'ltPlayersMsg', setup: 'ltSetupMsg', vid: 'ltVidMsg',
  review: 'reviewSuggestMsg', share: 'shareMsg', file: 'fileMsg', deck: 'deckMsg', map: 'mapMsg', obs: 'obsMsg', copy: 'copyMsg',
};

function paintBits(){
  const root = appRoot();
  for(const [k, id] of Object.entries(MSG_EL) as [MsgKey, string][]){
    const el = root.getElementById(id);
    if(!el) continue;
    const m = state.msg[k];
    el.textContent = m?.text ?? '';
    el.style.color = m?.error ? 'var(--negative)' : (k === 'file' || k === 'share') && m?.text ? 'var(--positive)' : '';
  }
  // The names: not while one is being typed into here.
  if(!isEditing('team')) $input('teamName').value = state.team;
  if(!isEditing('opp')) $input('oppName').value = state.opp;
  for(const [id, k] of [['obsDefence', 'defence'], ['obsAttack', 'attack'], ['obsSetpiece', 'setpiece'], ['obsKicking', 'kicking']] as const){
    if(!isEditing('obs-'+k)) $input(id).value = state.observations[k].join('\n');
  }
  $('resumeNote').style.display = state.resumeText ? 'flex' : 'none';
  $('resumeText').textContent = state.resumeText ?? '';
  $('kickOutcomeBox').style.display = state.pendingKickId ? 'block' : 'none';
  const sh = state.share;
  $('shareBar').classList.toggle('on', !!sh.code || sh.status === 'connecting');
  $('shareCodeShown').textContent = sh.code || '';
  const [label, cls] = SHARE_LABELS[sh.status];
  const dot = $('shareStatus');
  dot.textContent = label + (sh.status === 'error' && sh.error ? ' ('+sh.error+')' : '');
  dot.className = 'share-dot '+cls;
  paintClock();
  paintTagMode();
  paintMapChips();
  drawPitch();
  const btn = $('clockToggle');
  btn.textContent = state.clockRunning ? 'Pause' : 'Start';
  btn.classList.toggle('running', state.clockRunning);
}

function paint(){
  painted = storeVersion();
  paintBits();
  // button counts reflect current half only
  const s = computeStats(state.currentHalf);
  paintCounts();
  txt('scoreOurLabel', s.ourPoints);
  txt('scoreOppLabel', s.oppPoints);
  // Name the scoring panels so tagging the wrong side is obvious on the spot.
  txt('scoreOurTeam', teamName() || 'Your team');
  txt('scoreOppTeam', oppName() || 'Opposition');

  // stats panel
  const halfLabel = state.currentHalf==='all' ? 'Full Match' : 'H'+state.currentHalf;
  txt('statHalfLabel', halfLabel);
  txt('logHalfLabel', halfLabel);
  txt('statReviewNote', s.toReview ? s.toReview+' event'+(s.toReview===1?'':'s')+' still to review. Percentages count reviewed events only.' : '');

  // Defence
  txt('statTackle', s.tacklePct!==null ? s.tacklePct+'%' : '—');
  txt('statTackleSub', s.tackleTotal ? (s.tackleMade+'/'+s.tackleTotal+' made') : s.tackleAttempts ? 'tackles still to review' : 'no tackles logged');
  txt('statPapda', s.papda!==null ? s.papda : '—');
  txt('statPapdaSub', s.tackleAttempts ? (s.oppPass+' passes / '+s.tackleAttempts+' tackle attempts') : 'no tackle attempts');
  txt('statPens', s.penalties);
  txt('statPensSub', [
    ...Object.entries(s.penaltyReasons).sort((a, b) => b[1]-a[1]).map(([k, n]) => n+' '+optionName('penalty', 'reason', k).toLowerCase()),
    ...(s.freeKicks ? [s.freeKicks+' free kick'+(s.freeKicks === 1 ? '' : 's')] : []),
    ...(s.penaltiesWon ? [s.penaltiesWon+' won'] : []),
  ].join(', '));
  txt('statTurnovers', s.turnoverWon+'/'+s.turnoverLost);
  txt('statOppCarries', s.oppCarries);
  txt('statOppCarriesSub', s.oppCarries ? (s.gainlineConceded+' past the gainline, '+s.oppNoGainline+' stopped') : 'no opposition carries logged');
  txt('statGainlineConceded', s.gainlineConcededPct!==null ? s.gainlineConcededPct+'%' : '—');
  txt('statGainlineConcededSub', s.oppCarries ? (s.gainlineConceded+' of '+s.oppCarries+' opposition carries') : 'no opposition carries logged');
  txt('statOppLineBreak', s.oppLineBreak);
  txt('statOppLineBreakSub', s.oppLineBreakPct!==null ? (s.oppLineBreakPct+'% of opposition carries') : 'no opposition carries logged');
  txt('statOppEntries', s.oppEntries);
  txt('statOppEntriesSub', s.oppPointsPer22!==null ? (s.oppPointsPer22+' pts conceded per entry') : 'no opposition entries');

  // Attack
  txt('statGainlinePct', s.gainlinePct+'%');
  txt('statGainlineSub', s.carries ? (s.gainlineMade+' of '+s.carries+' carries') : 'no carries logged');
  txt('statCarries', s.carries);
  txt('statLineBreak', s.lineBreakPct!==null ? s.lineBreakPct+'%' : '—');
  txt('statLineBreakSub', s.carries ? (s.lineBreaks+' of '+s.carries+' carries') : 'no carries logged');
  txt('statHandling', s.handlingErrors);
  txt('statHandlingSub', s.handlingPer100!==null ? (s.handlingPer100+' per 100 carries') : 'no carries logged');
  txt('statEntries', s.entries);
  txt('statEntriesSub', s.entriesSplit || 'no entries yet');
  txt('statPointsPer22', s.pointsPer22!==null ? s.pointsPer22 : '—');
  txt('statPointsPer22Sub', s.entries ? (s.ourPoints+' pts / '+s.entries+' entries') : 'no 22m entries');
  txt('statOurPapda', s.ourPapda!==null ? s.ourPapda : '—');
  txt('statOurPapdaSub', s.oppTackleAttempt ? (s.ourPass+' team passes / '+s.oppTackleAttempt+' opp tackle attempts') : 'no opp tackle attempts');

  // Set piece
  txt('statLineouts', s.lineoutWon+'/'+s.lineoutLost);
  txt('statLineoutSub', s.lineoutSteals ? 'including '+s.lineoutSteals+' stolen on their throw' : 'including steals');
  const zones = Object.entries(s.lineoutByZone);
  txt('statLineoutZone', zones.length ? zones.map(([z, n]) => optionName('lineout', 'zone', z)+' '+n.won+'/'+n.lost).join(' · ') : '—');
  txt('statScrums', s.scrumWon+'/'+s.scrumLost);
  txt('statScrumSub', s.scrumAgainstHead+' won against head');

  // Kicking
  txt('statKick', s.kickAdvantage!==null ? s.kickAdvantage+'%' : '—');
  txt('statKickSub', s.kicksTotal ? (s.kicksWithAdvantage+' of '+s.kicksTotal+' kicks from hand with positive outcome') : s.kicksTagged ? 'kicks still to review' : 'no kicks tagged yet');
  txt('statKicksTotal', s.kicksTagged);
  const outBox = $('statKickOutcomes');
  outBox.innerHTML = '';
  KICK_OUTCOMES.forEach(o => {
    const c = s.kickOutcomes[o.key] || 0;
    const sub = s.kicksTotal ? Math.round((c/s.kicksTotal)*100)+'% of kicks from hand' : 'no kicks tagged yet';
    const el = document.createElement('div');
    el.className = 'stat';
    el.innerHTML = '<div class="label"></div><div class="value"></div><div class="sub"></div>';
    el.children[0].textContent = o.name;
    el.children[1].textContent = String(c);
    el.children[2].textContent = sub;
    outBox.appendChild(el);
  });

  // Match flow, from Pass 1
  const f = trackStats(state.currentHalf);
  txt('statInPlay', f.tracked && f.total ? fmtClock(f.live) : '—');
  txt('statInPlaySub', f.tracked && f.total ? f.livePct+'% of '+fmtClock(f.total)+' tracked' : 'mark the ball live / dead in Track');
  txt('statPossession', f.possPct !== null ? f.possPct+'%' : '—');
  txt('statTerritory', f.territoryPct !== null ? f.territoryPct+'%' : '—');
  txt('statTrackedEntries', f.tracked ? f.entries+' / '+f.oppEntries : '—');
  const ball = state.currentHalf === 'all' ? null : contextAt(currentSeconds(), state.currentHalf).ball;
  $$<HTMLElement>('.ball-tog').forEach(b => { b.textContent = ball === 'dead' ? 'Ball dead' : 'Ball live'; b.classList.toggle('off', ball === 'dead'); });

  // Distance and ruck speed, from Pass 4
  const ms = s.measured;
  const signed = (m: number) => (m >= 0 ? '+' : '')+m.toFixed(1)+' m';
  txt('statCarryGain', ms.carries ? Math.round(ms.carryGainTotal)+' m' : '—');
  txt('statCarryGainSub', ms.carries ? signed(ms.carryGainAvg!)+' per carry, '+ms.carries+' carries measured' : 'measure carries in Measure');
  txt('statKickLength', ms.kickLengthAvg !== null ? Math.round(ms.kickLengthAvg)+' m' : '—');
  txt('statKickLengthSub', ms.kicks ? 'average length; '+signed(ms.kickGainAvg!)+' territory each, '+Math.round(ms.kickGainTotal)+' m in all ('+ms.kicks+' kicks)' : 'measure kicks in Measure');
  txt('statKickTarget', ms.outside15Pct !== null ? ms.outside15Pct+'% wide' : '—');
  txt('statKickTargetSub', ms.kicks ? ms.outside15+' landed outside the 15s, '+ms.inside15+' inside' : 'where measured kicks landed');
  txt('statRuck', ms.ruckAvg !== null ? ms.ruckAvg.toFixed(1)+' s' : '—');
  txt('statRuckSub', ms.rucks ? ms.ruckQuickPct+'% inside 3 s, '+ms.rucks+' of our rucks timed' : 'time our rucks in Measure');

  txt('statGoals', s.goalPct !== null ? s.goalPct+'%' : '—');
  txt('statGoalsSub', s.goalsTried ? s.goalsMade+' of '+s.goalsTried+' made' : 'goal kicks placed in Locate');
  const choices = Object.entries(s.penChoices);
  txt('statPenChoices', choices.length ? choices.sort((a, b) => b[1]-a[1]).map(([k, n]) => n+' '+optionName('penalty', 'option', k).toLowerCase()).join(' · ') : '—');

  // Players, from pass 6
  const pl = playerStats(state.currentHalf);
  $('statPlayersGroup').style.display = pl.length ? '' : 'none';
  $('statPlayers').innerHTML = pl.length ? '<table class="ptable"><tr><th>Player</th><th>Tackles</th><th>Missed</th><th>Carries</th><th>Kicks</th><th>Breaks</th><th>T/O won</th><th>Errors</th></tr>'+
    pl.map(p => '<tr><td>'+escapeXml(playerTag(p.num))+'</td><td>'+p.tackles+'</td><td>'+p.missed+'</td><td>'+p.carries+'</td><td>'+p.kicks+'</td><td>'+p.lineBreaks+'</td><td>'+p.turnovers+'</td><td>'+p.errors+'</td></tr>').join('')+'</table>' : '';

  // Scoring
  txt('statOurPoints', s.ourPoints);
  txt('statOurPointsSub', s.ourTry+'T '+s.ourConv+'C '+s.ourPen+'P');
  txt('statOppPoints', s.oppPoints);
  txt('statOppPointsSub', s.oppTry+'T '+s.oppConv+'C '+s.oppPen+'P');

  const full = computeStats('all');
  txt('sbTeam', teamName() || 'Team');
  txt('sbOpp', oppName() || 'Opposition');
  txt('sbTeamScore', full.ourPoints);
  txt('sbOppScore', full.oppPoints);
  txt('sbHalf', 'running total · H1 '+computeStats(1).ourPoints+'-'+computeStats(1).oppPoints+' · H2 '+computeStats(2).ourPoints+'-'+computeStats(2).oppPoints);

  // event log (most recent first, current half)
  const logEl = $('eventLog');
  const halfEvents = state.events.filter(e=>state.currentHalf==='all' || e.half===state.currentHalf).slice().reverse();
  if(halfEvents.length===0){
    logEl.innerHTML = '<div class="empty">No events tagged yet.</div>';
  } else {
    logEl.innerHTML = halfEvents.map(e=>{
      // From files and other people's devices: escape before innerHTML.
      const label = '<span class="'+(needsReview(e) ? 'todo-label' : '')+'">'+escapeXml(eventLabel(e))+'</span>';
      const hm = state.currentHalf==='all' ? '<span class="lh">H'+e.half+'</span>' : '';
      // Tagged against a recording: tapping the entry jumps the video there.
      const seek = e.videoTime != null && canSeek() ? ' class="seekable" data-action="seekEvent" data-arg="'+escapeXml(e.id)+'" title="Play from here"' : '';
      return '<div class="log-item"><span'+seek+'><span class="lt">'+escapeXml(e.time)+'</span>'+hm+label+'</span><span class="log-btns"><button class="ed" data-action="editEvent" data-arg="'+escapeXml(e.id)+'" title="Add or change the outcome and details">✎</button><button data-action="removeEvent" data-arg="'+escapeXml(e.id)+'" title="Remove">✕</button></span></div>';
    }).join('');
  }

  paintReview();
  updateUndoBar();
}

export { eventLabel };
