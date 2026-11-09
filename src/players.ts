/* ---------------------------------------------------------------
   PLAYERS — Pass 6
   Who was involved: each event of the chosen types plays from just
   before, and its shirt numbers are typed (Enter after each; Enter on
   nothing moves on). Names come from the squad set in Setup.
---------------------------------------------------------------- */

import { changed, perVersion } from './store';
import { state } from './state';
import type { Half, TagEvent } from './types';
import { isSuggested, isRejected, ourEvent } from './catalogue';
import { sportLogic } from './sports/logic';
import { playClip } from './clip';
import { offenceTime } from './track';
import { patchEvent, pushSquad } from './sync/sync';
import { cleanSquad } from './sanitize';
import { namesPlayersOn } from './workflow';

export const playerName = (num: number) => state.squad.find(p => p.num === num)?.name ?? '';
export const playerTag = (num: number) => '#'+num+(playerName(num) ? ' '+playerName(num) : '');

/** The events to name players for, in match order (against the video). */
export function playerList(): TagEvent[] {
  return state.events
    .filter(e => e.videoTime != null && namesPlayersOn(e) && !isRejected(e))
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
  if(play && c) playClip(e!.id, c);
}

const openOne = () => state.events.find(x => x.id === state.measureId && namesPlayersOn(x)) ?? null;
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

/* ---- numbers ---- */

/** A player's numbers: one field per column of the sport's (sportLogic().players). */
export interface PlayerLine { num: number; name: string; [column: string]: number | string }

/** A player's number for a column. */
export const playerNum = (l: PlayerLine, key: string) => l[key] as number;

/** What each named player was in on: the one place per-player numbers
    come from, as stats.ts is for the team's. */
export const playerStats = perVersion((half: Half): PlayerLine[] => {
  const cols = sportLogic().players;
  const lines = new Map<number, PlayerLine>();
  const line = (num: number) => {
    if(!lines.has(num)) lines.set(num, {num, name: playerName(num), ...Object.fromEntries(cols.map(c => [c.key, 0]))});
    return lines.get(num)!;
  };
  for(const e of state.events){
    // A name left on an event that turned out theirs counts for nobody.
    if(isSuggested(e) || !ourEvent(e)) continue;
    if(!e.players?.length || (half !== 'all' && e.half !== half)) continue;
    for(const p of e.players){
      const l = line(p.num);
      for(const c of cols) if(c.counts(e)) l[c.key] = playerNum(l, c.key) + 1;
    }
  }
  return [...lines.values()].sort((a, b) => a.num - b.num);
});


/** The events naming a player, ours and taken, in the order tagged (the
    event log's): what the player report lists. */
export const playerEvents = (num: number): TagEvent[] =>
  state.events.filter(e => !isSuggested(e) && ourEvent(e) && e.players?.some(p => p.num === num));
/** Every player named on an event of ours, in shirt order. */
export const namedPlayers = (): number[] => playerStats('all').map(l => l.num);
