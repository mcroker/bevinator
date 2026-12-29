/* ---------------------------------------------------------------
   SUGGESTION ENGINES — one interface for everything that suggests
   An engine is a named group of rules over the evidence (Trace's clicks,
   Veo's markers, what's tagged). Every engine runs on every change,
   whatever the pass on show (suggestions are match data, shared on a club
   match); each tab's filter says whose suggestions it shows (listFilter.ts
   TabFilter `engines`). What made an event is kept on it for good (`by`,
   the engine's id); `auto.rule` names the rule, for its reason.

   A rule is one of three kinds:
   - fill: guesses blanks on an event that was tagged (its `auto`, values only)
   - make: makes events that are suggestions (`auto.from`, its evidence),
     kept in line with the evidence until taken or rejected
   - real: makes events that aren't suggestions, once (a goal kick to answer)
---------------------------------------------------------------- */

import type { TagEvent } from '../types';

/** An engine, by its id (`veo`, the sport's: `rugby`), kept on the events it made (`by`). */
export type EngineId = string;
/** A guessed answer: values for blanks. */
export type Guess = {outcome?: string; attrs?: Record<string, string>};
/** A suggested event as a make rule builds it. */
export type Made = TagEvent & {auto: NonNullable<TagEvent['auto']>};

export type Rule =
  | {kind: 'fill'; id: string; why: string; applies: (e: TagEvent) => boolean; guess: (e: TagEvent) => Guess | null}
  | {kind: 'make'; id: string; why: string; make: (out: Made[]) => void}
  | {kind: 'real'; id: string; why: string; make: (out: TagEvent[]) => void}
  /* Two records of one thing, as an older build kept them (rugby's goal
     kick beside its conversion): `from` folded into `into`, then gone. */
  | {kind: 'merge'; id: string; why: string; pairs: () => {from: string; into: string}[]};

export interface Engine {
  id: EngineId;
  /** Its name in the filter's chips ("Suggested by Veo"). */
  name: string;
  rules: Rule[];
  /** Its evidence has loaded. Until then a suggestion it made is unknown,
      not gone, so it isn't removed (that would take it from everyone on a
      club match). */
  ready?: () => boolean;
  /** Why this suggestion says what it does, beyond its rule's reason. */
  explain?: (e: TagEvent) => string | undefined;
  /** An older build's events of this engine's, by id, from before events
      said what made them; and older `by` values that were rule ids. */
  idPrefix?: RegExp;
  oldBy?: string[];
}
