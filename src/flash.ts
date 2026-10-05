/* The one-line messages under cards ("Match file saved ✓", "Moved 1.2 s
   earlier…"). They live in state.msg, so whichever of this person's
   windows shows that card shows the message. */

import { state, type MsgKey } from './state';
import { changed } from './store';

/** Set a card's message; it stays until replaced. */
export function say(key: MsgKey, text: string, error = false){
  state.msg = {...state.msg, [key]: {text, ...(error ? {error} : {})}};
  changed();
}

/** A message that clears itself after `ms`, unless replaced first. */
export function flash(key: MsgKey, text: string, error = false, ms = 3000){
  say(key, text, error);
  setTimeout(() => { if(state.msg[key]?.text === text) say(key, ''); }, ms);
}

export const msgText = (key: MsgKey) => state.msg[key]?.text ?? '';

/* Fields being typed into in this window: an echo of an older value from
   another device mustn't overwrite them mid-word. */
const editing = new Set<string>();
export function setEditing(key: string, on: boolean){ if(on) editing.add(key); else editing.delete(key); }
export const isEditing = (key: string) => editing.has(key);
