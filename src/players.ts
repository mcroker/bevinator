/* ---------------------------------------------------------------
   PLAYERS — Pass 6
   Who was involved: each event of the chosen types plays from just
   before, and its shirt numbers are typed (Enter after each; Enter on
   nothing moves on). Names come from the squad set in Setup.
---------------------------------------------------------------- */

import { changed, perVersion } from './store';
import { state } from './state';
import type { Half, TagEvent } from './types';
import { CATALOGUE, PLAYER_TYPES, attrOf, isEventType, isSuggested, isRejected } from './catalogue';
import { playVideo, seekVideo } from './clock';
import { shifted } from './clip';
import { offenceTime } from './track';
import { patchEvent, pushSettings, pushSquad } from './sync/sync';
import { cleanSquad } from './sanitize';

export const playerName = (num: number) => state.squad.find(p => p.num === num)?.name ?? '';
export const playerTag = (num: number) => '#'+num+(playerName(num) ? ' '+playerName(num) : '');

/** The events to name players for, in match order (against the video). */
export function playerList(): TagEvent[] {
  return state.events
    .filter(e => e.videoTime != null && state.playerTypes.includes(e.type) && !isRejected(e))
    .sort((a, b) => a.half - b.half || a.videoTime! - b.videoTime!);
}

export const toName = () => playerList().filter(e => !e.players?.length);

/** An event's clip: from 2 s before to 4 s after. */
// From the offence, where advantage was played: that's who did it.
export const playerClip = (e: TagEvent) => e.videoTime == null ? null : {start: Math.max(0, offenceTime(e)! - 2), end: offenceTime(e)! + 4};

/** Open an event to name; `play`: its clip plays (and stops at its end). */
export function selectPlayerEvent(id: string | null, play = true){
  state.measureId = id;
  state.playerQuery = '';
  const e = state.events.find(x => x.id === id);
  const c = e && playerClip(e);
  if(play && c){ state.clip = e!.id; seekVideo(shifted(e!.id, c).start); playVideo(); }
}

const openOne = () => state.events.find(x => x.id === state.measureId && state.playerTypes.includes(x.type)) ?? null;
export const openPlayerEvent = openOne;

/** Add a shirt number to the open event (a second number adds a second player). */
export function addPlayer(num: number): string {
  const e = openOne();
  if(!e) return 'Pick one from the list.';
  if(!Number.isInteger(num) || num < 1 || num > 99) return '';
  if(!e.players?.some(p => p.num === num)){
    e.players = [...(e.players ?? []), {num}];
    patchEvent(e.id, {players: e.players});
  }
  changed();
  return playerTag(num)+' added';
}

export function removePlayer(id: string, num: number){
  const e = state.events.find(x => x.id === id);
  if(!e?.players) return;
  e.players = e.players.filter(p => p.num !== num);
  patchEvent(e.id, {players: e.players.length ? e.players : null});
  if(!e.players.length) delete e.players;
  changed();
}

/** On to the next event still without anyone named. */
export function nextPlayerEvent(): string {
  const list = playerList();
  const at = list.findIndex(e => e.id === state.measureId);
  const next = list.slice(at + 1).find(e => !e.players?.length) ?? list.find(e => !e.players?.length && e.id !== state.measureId) ?? null;
  selectPlayerEvent(next?.id ?? null);
  changed();
  return next ? '' : 'Everyone named.';
}

/** The squad from Setup's text: one player a line, number then name. */
export function setSquadFromText(text: string){
  state.squad = cleanSquad(text.split('\n').map(l => {
    const m = /^\s*#?(\d{1,2})\b[\s.:-]*(.*)$/.exec(l);
    return m ? {num: Number(m[1]), name: m[2].trim()} : null;
  }).filter(Boolean));
  pushSquad();
  changed();
}

export const squadText = () => state.squad.map(p => p.num+' '+p.name).join('\n');

export function setPlayerType(type: string, on: boolean){
  if(!isEventType(type)) return;
  state.playerTypes = on ? [...new Set([...state.playerTypes, type])] : state.playerTypes.filter(t => t !== type);
  pushSettings();
  changed();
}

/* ---- numbers ---- */

export interface PlayerLine {
  num: number; name: string;
  tackles: number; missed: number; carries: number; kicks: number; lineBreaks: number; turnovers: number; errors: number;
}

/** What each named player was in on: the one place per-player numbers
    come from, as stats.ts is for the team's. */
export const playerStats = perVersion((half: Half): PlayerLine[] => {
  const lines = new Map<number, PlayerLine>();
  const line = (num: number) => {
    if(!lines.has(num)) lines.set(num, {num, name: playerName(num), tackles: 0, missed: 0, carries: 0, kicks: 0, lineBreaks: 0, turnovers: 0, errors: 0});
    return lines.get(num)!;
  };
  for(const e of state.events){
    if(isSuggested(e)) continue;
    if(!e.players?.length || (half !== 'all' && e.half !== half)) continue;
    for(const p of e.players){
      const l = line(p.num);
      if(e.type === 'tackle'){ if(e.outcome === 'missed') l.missed++; else l.tackles++; }
      else if(e.type === 'carry'){ l.carries++; if(e.outcome === 'lineBreak') l.lineBreaks++; }
      else if(e.type === 'kick') l.kicks++;
      else if(e.type === 'lineBreak') l.lineBreaks++;
      else if(e.type === 'turnover' && e.outcome === 'won') l.turnovers++;
      else if(e.type === 'handlingError' && attrOf(e, 'side') === 'us') l.errors++;
    }
  }
  return [...lines.values()].sort((a, b) => a.num - b.num);
});

/** The types offered in Setup for pass 6: ours, in the catalogue's order. */
export const PLAYER_TYPE_CHOICES = PLAYER_TYPES.map(t => ({type: t, name: CATALOGUE[t].name}));
