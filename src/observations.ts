/* ---------------------------------------------------------------
   STATISTICAL OBSERVATIONS
   A rules engine, not a language model. It reads the tagged numbers
   against the reference points the reports already work to, and
   drafts bullets to edit rather than a blank page. The rules are the
   sport's (its code's `observations`); here, drafting and editing.
---------------------------------------------------------------- */

import { periodNums } from './periods';
import { state } from './state';
import type { Observations } from './types';
import { computeStats } from './stats';
import { changed } from './store';
import { flash } from './flash';
import { pushObservations, pushSummary } from './sync/sync';
import { sportLogic } from './sports';

/** Drafted from the numbers by the sport's rules (its code's `observations`). */
export function generateObservations(): Observations {
  return sportLogic().observations(computeStats('all'), periodNums().map(n => computeStats(n)));
}

/** The observations' sections, by key (the sport's): what files, saves and
    the match doc keep. */
export const observationKeys = () => sportLogic().observationSections.map(([k]) => k);


/** A section edited by hand: one bullet a line. */
export function onObsEdit(key: string, text: string){
  state.observationsTouched = true;
  state.observations = {...state.observations, [key]: text.split('\n').map(l => l.trim()).filter(Boolean)};
  pushObservations();
  changed();
}

/** The Report's summary: typed, never drafted, so it leaves the
    observations' drafting alone. */
export function onSummaryEdit(text: string){
  state.summary = text.slice(0, 4000);
  pushSummary();
  changed();
}

export function regenerateObservations(){
  state.observations = generateObservations();
  state.observationsTouched = false;
  pushObservations();
  changed();
  flash('obs', 'Redrafted from the current numbers');
}

export function refreshObservationsIfUntouched(){
  if(state.observationsTouched) return;
  state.observations = generateObservations();
}
