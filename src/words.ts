/* ---------------------------------------------------------------
   WORDS
   The sport's words in the shared screens: help tips, pass titles, list
   headings and empty lists, button tips and messages that talk about the
   game (rugby's: sports/rugby/words.ts). The screens are every sport's;
   what they say about the game is the sport's.
   In a word, {key:action} is that action's key (keyFor, so a letter is
   chosen only in KEY), and {name} a value the caller passes.
---------------------------------------------------------------- */

import { sport } from './sports';
import { keyFor, type KeyAction } from './keys';

export type WordKey =
  // Setup
  | 'setup.videoTip' | 'setup.calibrationTodo'
  // Confirm
  | 'confirm.title' | 'confirm.tip' | 'confirm.what' | 'confirm.listTitle' | 'confirm.empty' | 'confirm.click' | 'confirm.halvesTip'
  // Trace
  | 'track.tip' | 'track.deadTitle' | 'track.kickTitle' | 'track.restartTitle' | 'track.advantageTitle'
  | 'scan.padTitle' | 'scan.buttonTitle' | 'scan.fromCentre' | 'scan.fromConversion'
  // Check
  | 'check.title' | 'check.tip' | 'check.empty' | 'check.click'
  // Tag
  | 'tag.taggedTip' | 'tag.askOutcome'
  // Details (the web's Review)
  | 'review.tip' | 'review.suggestTitle'
  // Timing
  | 'timing.title' | 'timing.tip' | 'timing.what' | 'timing.noun' | 'timing.listTitle' | 'timing.empty'
  | 'timing.row' | 'timing.ballOut' | 'timing.ballOutTitle' | 'timing.ballOutKeys' | 'timing.formed' | 'timing.formedTitle'
  | 'timing.none' | 'timing.noneTitle' | 'timing.accept'
  | 'timing.pick' | 'timing.formedSaid' | 'timing.timedSaid' | 'timing.noneSaid' | 'timing.startedSaid'
  // Maps
  | 'maps.tip'
  // Reports: every sport's metrics that name the game (report/common.ts)
  | 'report.territory' | 'report.territoryAbout' | 'report.territoryDefine'
  | 'report.entriesTracked' | 'report.entriesTrackedSub' | 'report.entriesTrackedDefine';

/** The sport's word, with its keys and values filled in. */
export function word(k: WordKey, vals: Record<string, string> = {}): string {
  return sport().words[k].replace(/\{(key:)?(\w+)\}/g, (_, isKey: string | undefined, name: string) =>
    isKey ? keyFor(name as KeyAction) : vals[name] ?? '');
}
