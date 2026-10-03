/* ---------------------------------------------------------------
   MATCH CLOCK
---------------------------------------------------------------- */

import { $, $input } from './dom';
import { state } from './state';
import { saveState } from './persistence';
import type { HalfNum, TimeSource } from './types';

let timeSource: TimeSource | null = null;

/** Tag against a recording instead of the match clock (Veo extension). */
export function setTimeSource(ts: TimeSource | null){ timeSource = ts; }

export function fmtClock(total: number): string {
  const s = Math.max(0, Math.round(total));
  const mm = Math.floor(s/60);
  const ss = s % 60;
  return String(mm).padStart(2,'0')+':'+String(ss).padStart(2,'0');
}

export function paintClock(){
  $input('matchTime').value = timeSource ? timeSource.label() : fmtClock(state.clockSeconds);
}

function tickClock(){
  state.clockSeconds++;
  paintClock();
}

export function toggleClock(){
  const btn = $('clockToggle');
  if(state.clockRunning){
    if(state.clockTimer) clearInterval(state.clockTimer);
    state.clockTimer = null;
    state.clockRunning = false;
    btn.textContent = 'Start';
    btn.classList.remove('running');
  } else {
    state.clockRunning = true;
    state.clockTimer = setInterval(tickClock, 1000);
    btn.textContent = 'Pause';
    btn.classList.add('running');
  }
  saveState();
}

export function resetClock(){
  state.clockSeconds = 0;
  paintClock();
  saveState();
}

export function syncClockFromField(){
  const raw = ($input('matchTime').value || '').trim();
  const m = raw.match(/^(\d{1,3})(?::([0-5]?\d))?$/);
  if(m){
    state.clockSeconds = parseInt(m[1],10)*60 + (m[2] ? parseInt(m[2],10) : 0);
  }
  paintClock();
  saveState();
}

export function currentTime(): string {
  if(timeSource) return timeSource.label();
  return $input('matchTime').value || '00:00';
}

/** Position in the recording, or undefined when tagging live. */
export function currentVideoSeconds(): number | undefined {
  return timeSource ? Math.round(timeSource.seconds()*10)/10 : undefined;
}

/** The half the recording is in right now, when the time source knows. */
export function videoHalf(): HalfNum | null {
  return timeSource?.half?.() ?? null;
}

export function canSeek(): boolean { return !!timeSource; }

export function seekVideo(seconds: number){
  if(timeSource) timeSource.seek(Math.max(0, seconds));
}
