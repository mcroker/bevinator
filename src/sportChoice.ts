/* Setup's Set sport: the sport is the recording's, chosen here while
   nothing is tagged. The page runs one sport (boot.ts), so setting another
   saves it on the match (the club's doc, the autosave), keeps it where the
   build's boot will find it, and reloads the page into it; every other
   window of the session follows (isPageSport). Runs on the host. */

import { state } from './state';
import { isSuggested } from './catalogue';
import { deleteEvent, saveSport } from './sync/sync';
import { saveState } from './persistence';
import { knownSport, type SportKey } from './sports';

/** Anything tagged, taken or traced: its types are the sport's, so the sport stays. */
export const sportLocked = () => state.marks.length > 0 || state.events.some(e => !isSuggested(e));

/** Set the match's sport and reload into it. `keep` puts it where this build's boot reads it. */
export async function setSport(raw: unknown, keep: (key: SportKey) => void | Promise<void>){
  const key = knownSport(raw);
  if(!key || key === state.sport || sportLocked()) return;
  // Open (and rejected) suggestions are the old sport's engines': gone, the new sport's make their own.
  for(const e of state.events) deleteEvent(e.id);
  state.events = [];
  await saveSport(key);
  saveState();
  await keep(key);
  // A moment for the autosave's write to land before the page goes.
  setTimeout(() => location.reload(), 300);
}
