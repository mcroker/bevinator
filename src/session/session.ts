/* The session tier of `state`: this person's place in the work (the half,
   the pass on show, the question being asked, undo…), shared by all their
   windows but never by other devices. After each change, whatever moved is
   sent to the other windows; what they send is taken in the same way. */

import { state, type State } from '../state';
import type { UndoEntry } from '../undo';
import { cleanMark } from '../sanitize';
import type { TrackMark } from '../types';
import { isCueKind } from '../ext/source';

export const SESSION_KEYS = [
  'currentHalf', 'pendingKickId', 'tagMode', 'measureId', 'confirmId', 'checkId', 'placeId', 'openRuckId', 'reviewId', 'clip', 'clipMore',
  'myEventIds', 'myMarkIds', 'myMapItemIds', 'playerQuery', 'external', 'view',
  'scan', 'tracePick', 'nudge',
  'play', 'progress', 'teamProgress', 'windowsOpen', 'listAt', 'addOpen', 'addResume', 'overlay', 'tagNames', 'hideTypes', 'allTags', 'share', 'account', 'msg',
] as const satisfies readonly (keyof State)[];

type SessionKey = typeof SESSION_KEYS[number];
export type SessionPatch = Partial<Pick<State, SessionKey>> & {
  undoPush?: UndoEntry;
  undo?: UndoEntry[];
};

let last: Partial<Record<SessionKey, string>> = {};
let undoLen = 0;
let undoTop: UndoEntry | undefined;

/** What moved since the last call (null: nothing). */
export function sessionChanges(): SessionPatch | null {
  const patch: SessionPatch = {};
  let any = false;
  for(const k of SESSION_KEYS){
    const s = JSON.stringify(state[k]);
    if(s === last[k]) continue;
    last[k] = s;
    (patch as Record<string, unknown>)[k] = state[k];
    any = true;
  }
  // Undo grows a step at a time; only the new step is sent.
  const u = state.undo;
  if(u.length !== undoLen || u[u.length - 1] !== undoTop){
    if(u.length === undoLen + 1 && u[u.length - 2] === undoTop) patch.undoPush = u[u.length - 1];
    else patch.undo = u;
    undoLen = u.length;
    undoTop = u[u.length - 1];
    any = true;
  }
  return any ? patch : null;
}

/** All of it, for a window just opened. */
export function sessionAll(): SessionPatch {
  const all: SessionPatch = {undo: state.undo};
  for(const k of SESSION_KEYS) (all as Record<string, unknown>)[k] = state[k];
  return all;
}

const sameType = (a: unknown, b: unknown) =>
  a === null || b === null || (Array.isArray(a) ? Array.isArray(b) : typeof a === typeof b);

/** Take in another window's changes. They come from this person's own
    windows, so only the shapes are checked. */
export function applySession(p: SessionPatch){
  if(!p || typeof p !== 'object') return;
  for(const k of SESSION_KEYS){
    if(!(k in p)) continue;
    let v = p[k] as unknown;
    if(!sameType(v, state[k])) continue;
    // The source's cues carry a label and their kind, which stored marks never do.
    if(k === 'external') v = Array.isArray(v) ? v.flatMap(m => {
      const c = cleanMark(m);
      return c ? [{...c, ...(typeof m?.label === 'string' ? {label: m.label.slice(0, 40)} : {}),
        ...(typeof m?.veoT === 'number' && isFinite(m.veoT) ? {veoT: m.veoT} : {}),
        ...(isCueKind(m?.cue) ? {cue: m.cue} : {})} as TrackMark] : [];
    }) : [];
    (state as Record<string, unknown>)[k] = v;
    last[k] = JSON.stringify(v);
  }
  if(p.undoPush){ state.undo.push(p.undoPush); }
  else if(Array.isArray(p.undo)) state.undo = p.undo;
  undoLen = state.undo.length;
  undoTop = state.undo[undoLen - 1];
}

/** Start counting changes from what holds now (a window taking over). */
export function sessionBaseline(){
  last = {};
  for(const k of SESSION_KEYS) last[k] = JSON.stringify(state[k]);
  undoLen = state.undo.length;
  undoTop = state.undo[undoLen - 1];
}
