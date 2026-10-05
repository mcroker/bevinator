/* ---------------------------------------------------------------
   MATCH CLOCK
---------------------------------------------------------------- */

import { $, $input } from './dom';
import { state } from './state';
import { changed } from './store';
import type { HalfNum, TimeSource } from './types';
import { pushClock } from './sync/sync';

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
  const el = (() => { try{ return $input('matchTime'); }catch(e){ return null; } })();
  if(el && !(el.ownerDocument.activeElement === el || (el.getRootNode() as ShadowRoot).activeElement === el)) el.value = clockLabel();
}

/** The time shown: the recording's, else the match clock. */
export function clockLabel(): string {
  return timeSource ? timeSource.label() : fmtClock(runningSeconds());
}

/* While running, the time is worked out from when the clock last started
   rather than counted tick by tick, so it never drifts and every device
   on a shared match shows the same time. Devices compare their own
   Date.now(); phones keep that within a second or so of each other. */
let runFrom: { seconds: number; at: number } | null = null;

function runningSeconds(): number {
  return runFrom ? runFrom.seconds + Math.floor((Date.now() - runFrom.at) / 1000) : state.clockSeconds;
}

function tickClock(){
  state.clockSeconds = runningSeconds();
  paintClock();
}

function setRunning(on: boolean){
  if(state.clockTimer) clearInterval(state.clockTimer);
  state.clockTimer = on ? setInterval(tickClock, 250) : null;
  state.clockRunning = on;
  if(!on) runFrom = null;
  try{
    const btn = $('clockToggle');
    btn.textContent = on ? 'Pause' : 'Start';
    btn.classList.toggle('running', on);
  }catch(e){ /* not drawn in this window */ }
}

/** The clock now, as shared with the other devices on a match. */
export interface SharedClock { running: boolean; seconds: number; at: number; }

export function sharedClock(): SharedClock {
  return {running: state.clockRunning, seconds: state.clockSeconds, at: Date.now()};
}

/** Someone on the shared match started, stopped, reset or typed the clock. */
export function applySharedClock(c: SharedClock){
  if(timeSource) return; // tagging against a video: the clock isn't used
  const seconds = typeof c.seconds === 'number' && Number.isFinite(c.seconds) ? Math.max(0, c.seconds) : 0;
  const at = typeof c.at === 'number' && Number.isFinite(c.at) ? c.at : Date.now();
  setRunning(!!c.running);
  if(c.running) runFrom = {seconds, at};
  state.clockSeconds = c.running ? runningSeconds() : seconds;
  paintClock();
}

/* Each change restarts the run from now, so the shared value is exact. */
function restartRun(){
  if(state.clockRunning) runFrom = {seconds: state.clockSeconds, at: Date.now()};
}

export function toggleClock(){
  if(state.clockRunning){
    state.clockSeconds = runningSeconds();
    setRunning(false);
  } else {
    setRunning(true);
    runFrom = {seconds: state.clockSeconds, at: Date.now()};
  }
  paintClock();
  pushClock();
  changed();
}

export function resetClock(){
  state.clockSeconds = 0;
  restartRun();
  paintClock();
  pushClock();
  changed();
}

export function syncClockFromField(){
  const raw = ($input('matchTime').value || '').trim();
  const m = raw.match(/^(\d{1,3})(?::([0-5]?\d))?$/);
  if(m){
    state.clockSeconds = parseInt(m[1],10)*60 + (m[2] ? parseInt(m[2],10) : 0);
    restartRun();
    pushClock();
  }
  paintClock();
  changed();
}

export function currentTime(): string {
  return clockLabel();
}

/** The time label for another moment on the same scale as currentSeconds(). */
export function timeLabelAt(seconds: number): string {
  return timeSource?.labelAt?.(seconds) ?? fmtClock(seconds);
}

/** Position in the recording, or undefined when tagging live. */
export function currentVideoSeconds(): number | undefined {
  return timeSource ? Math.round(timeSource.seconds()*10)/10 : undefined;
}

/** Seconds for ordering Pass 1 marks: the recording's position, else the
    match clock. */
export function currentSeconds(): number {
  return timeSource ? Math.round(timeSource.seconds()*10)/10 : runningSeconds();
}

/** The recording's position as it is, unrounded (0 with no recording). */
export function videoSeconds(): number {
  return timeSource ? timeSource.seconds() : 0;
}

/** The half the recording is in right now, when the time source knows. */
export function videoHalf(): HalfNum | null {
  return timeSource?.half?.() ?? null;
}

export function canSeek(): boolean { return !!timeSource; }

export function seekVideo(seconds: number){
  if(timeSource) timeSource.seek(Math.max(0, seconds));
}

/** Play from wherever the recording is: the queue passes move on by
    seeking and playing. */
export function playVideo(){ timeSource?.play?.(); }
export function pauseVideo(){ timeSource?.pause?.(); }
export function videoPlaying(): boolean { return !!timeSource?.playing?.(); }
