/* Maps drawn from the tagged events rather than by hand: which maps, and
   what's on them, are the sport's (sports/<sport>/generated.ts; rugby's:
   kicks, goal kicks, penalties ours and conceded, restarts). Built afresh
   whenever they're needed, so they always match the events; never stored
   or shared, and not editable. Whether each goes in the deck is a
   per-person choice (genInDeck). */

import { state } from '../state';
import type { MarkerShape, PitchMap } from '../types';
import { isSuggested, locateSteps } from '../catalogue';
import { sportLogic } from '../sports/logic';

/** A generated map's symbol: its key name and look. */
export interface GenTool { key: string; name: string; shape?: MarkerShape; colour: string }

export const isGenerated = (id: string | null | undefined) => !!id && id.startsWith('gen-');

export function generatedMaps(): PitchMap[] {
  // Only what Locate places (the catalogue's `locate`), so a map and its
  // pass agree on what's in it.
  const evs = state.events.filter(e => !isSuggested(e) && locateSteps(e).length);
  return sportLogic().generatedMaps(evs).filter(m => m.items.length).map(m => ({...m, inDeck: state.genInDeck[m.id] !== false}));
}
