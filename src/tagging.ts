/* ---------------------------------------------------------------
   TAGGING
---------------------------------------------------------------- */

import { $, $$, appEl } from './dom';
import { state } from './state';
import type { EventType, Half, KickOutcomeKey, TagEvent } from './types';
import { currentTime, currentVideoSeconds, videoHalf } from './clock';
import { render, eventLabel } from './render';
import { refreshObservationsIfUntouched } from './observations';
import { drawPitch } from './maps/pitch';

export function onMetaChange(){
  render();
}

export function setHalf(h: Half, silent?: boolean){
  state.currentHalf = h;
  $('h1btn').classList.toggle('active', h===1);
  $('h2btn').classList.toggle('active', h===2);
  $('allbtn').classList.toggle('active', h==='all');
  appEl().classList.toggle('viewonly', h==='all');
  if(!silent){
    render();
  }
}

function dismissResumeIfOpen(){
  const note = $('resumeNote');
  if(note.style.display === 'flex'){
    note.style.display = 'none';
    state.storageArmed = true;
  }
}

/* Against a recording, the half comes from the video at the moment of the
   tag — not from the last half the display caught up with, which lags
   behind a long jump that is still buffering. */
function syncHalfToVideo(){
  const h = videoHalf();
  if(h && state.currentHalf !== 'all' && h !== state.currentHalf) setHalf(h, true);
}

/* Only set when tagging against a recording, so live match files are
   byte-for-byte what they were. */
function stamp(e: TagEvent): TagEvent {
  const v = currentVideoSeconds();
  if(v !== undefined) e.videoTime = v;
  return e;
}

export function scoreTry(){
  if(state.currentHalf==='all') return;
  syncHalfToVideo();
  dismissResumeIfOpen();
  state.events.push(stamp({id: ++state.idCounter, type:'ourTry', half: state.currentHalf, time: currentTime()}));
  render();
}

export function setTab(name: string, tab: Element){
  $$('.tab').forEach(t=>t.classList.remove('active'));
  $$('.panel').forEach(p=>p.classList.remove('active'));
  tab.classList.add('active');
  $('panel-'+name).classList.add('active');
  if(name==='stats'){ render(); refreshObservationsIfUntouched(); }
  if(name==='maps') drawPitch();
}

export function log(type: EventType, detail?: KickOutcomeKey){
  if(state.currentHalf==='all') return;
  syncHalfToVideo();
  dismissResumeIfOpen();
  state.events.push(stamp({id: ++state.idCounter, type, half: state.currentHalf, time: currentTime(), detail: detail||null}));
  render();
}

export function startKick(){
  if(state.currentHalf==='all') return;
  syncHalfToVideo();
  dismissResumeIfOpen();
  const ev: TagEvent = stamp({id: ++state.idCounter, type:'kick', half: state.currentHalf, time: currentTime(), detail:null});
  state.events.push(ev);
  state.pendingKickId = ev.id;
  $('kickOutcomeBox').style.display = 'block';
  render();
}

export function resolveKick(outcome: KickOutcomeKey){
  const ev = state.events.find(e=>e.id===state.pendingKickId);
  if(ev) ev.detail = outcome;
  state.pendingKickId = null;
  $('kickOutcomeBox').style.display = 'none';
  render();
}

export function dismissKick(){
  state.pendingKickId = null;
  $('kickOutcomeBox').style.display = 'none';
  render();
}

export function removeEvent(id: number){
  if(state.pendingKickId === id){
    state.pendingKickId = null;
    $('kickOutcomeBox').style.display = 'none';
  }
  state.events = state.events.filter(e=>e.id!==id);
  render();
}

export function undoLast(){
  if(!state.events.length) return;
  removeEvent(state.events[state.events.length-1].id);
}

export function updateUndoBar(){
  const btn = $<HTMLButtonElement>('undoBtn');
  const label = $('undoLabel');
  if(!state.events.length){
    btn.disabled = true;
    label.textContent = 'Nothing tagged yet';
    return;
  }
  const last = state.events[state.events.length-1];
  btn.disabled = false;
  label.textContent = 'Last tagged: H'+last.half+' '+last.time+' — '+eventLabel(last);
}
