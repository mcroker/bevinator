/* An event's fields as the discrete passes' boxes show them (Confirm,
   Check, Details: ui/EventFields.tsx): which fields, each as a row of
   choices, and what a choice does. One set of rules for every box.

   A field is a detail by its key, `outcome` (a set piece's, or any type
   with a `winner`, as who won it, with Awarded's PK / FK on the same row),
   or `pos` (where it was: the Where row). Which fields a pass shows is
   the catalogue's `ask` (Confirm, Check), or all of an event's (Details). */

import { namesPlayersOn } from './workflow';
import type { EventType, TagEvent } from './types';
import { asks, attrOpts, def, pickValue, valuesOf, US_THEM, isRejected, isSuggested, attrOn, isTimed, liveAttrs, locateOf, needsReview, openQuestions, roleKey, winnerOf, winnerOutcome, type AskField, type Tone } from './catalogue';
import { offenderAtAdvantage } from './track';
import { pendingStep, timedDone } from './measure';
import { getVideo } from './session/video';

type Team = 'us' | 'opp';
/** A choice in a row. `side`: it's Us or Them (a side detail, who won a
    set piece), which the pad shows as one toggle key per row. */
export type FieldOption = {key: string; label: string; on: boolean; sug?: boolean; tone?: Team | Tone; title?: string; gap?: boolean; side?: Team};
export type FieldRow = {field: string; label: string; options: FieldOption[]};

/** Where it was: Locate (a click on the video after it, nothing drawn
    there) or, in Details, the click while the event is open. */
export type WhereOpts = {
  /** Its name ("Kicked from"); else Where. */
  label?: string;
  /** Locate: pause for the click. Without it, the click is taken while the event is open (Details). */
  locate?: () => void;
  /** Waiting for the click; Later leaves it. */
  placing?: boolean;
  later?: () => void;
  /** No camera data: it can't be placed here. */
  noCamera?: boolean;
  need?: boolean;
};

/** An open item's fields, as a box shows them and the pad offers them:
    one description, read by both (ui/EventFields.tsx, ext/passes.ts). */
export type FieldSpec = {
  type: EventType; e?: TagEvent; fields: AskField[]; choose: (key: string) => void;
  /** A suggestion when there's no event yet. */
  guess?: (key: string) => string | undefined;
  /** Is this row still wanted? Else: nothing chosen or suggested. */
  need?: (row: FieldRow) => boolean;
  /** Why the dashed ones are suggested. */
  sugTitle?: string;
  where?: WhereOpts;
};

/** What Details shows of an event: its put-in and `first` details (the
    outcome reads against them), the outcome, its other live details, and
    where it was. */
export function detailFields(e: TagEvent): AskField[] {
  const d = def(e.type), live = liveAttrs(e).map(a => a.key);
  const first = live.filter(k => k === d.putIn || d.attrs.find(a => a.key === k)?.first);
  return [...first, ...(d.outcomes.length ? ['outcome'] : []), ...live.filter(k => !first.includes(k)), 'pos'];
}

/* ---- stages: what each discrete pass asks of an event, and what it
   still needs ----
   One table for every stage. `fields` is what its box shows of an event;
   `needs` is what of that is still unanswered. An event is still to do on
   a stage while it needs something there or is a suggestion not yet taken
   (`stageTodo`), and that is what Next to do, Accept and move to next, the
   Queue and the count in the tab's title go by. What a type is asked at
   each stage is the catalogue's (`ask.confirm` / `ask.check`, its
   outcomes, required details and `locate` for Details, `timed` for
   Timing); Players asks the types the match's workflow names (workflow.ts). A new stage, or a type
   asked something new, is an entry there, not a branch in a pass. */

export type Stage = 'confirm' | 'check' | 'details' | 'timing' | 'players';
type StageDef = {fields: (e: TagEvent) => AskField[]; needs: (e: TagEvent) => AskField[]};

/** A place can be asked once Veo's camera data is there to click with. */
const canPlace = () => !!getVideo()?.cam;
/** One rule for whether a field is unanswered. `pos` is where it was
    (Locate's click: wanted only once it can be given); a detail only
    while it applies. */
export function missing(e: TagEvent, f: AskField): boolean {
  if(f === 'pos') return canPlace() && !!locateOf(e.type)?.steps.includes('pos') && !e.pos;
  if(f === 'outcome') return !e.outcome;
  if(f === 'timed') return !timedDone(e);
  if(f === 'players') return !e.players?.length;
  // A detail that doesn't apply just now (its `when` / `if`), or that's
  // fine left blank (`optional`), isn't wanted.
  const a = liveAttrs(e).find(x => x.key === f);
  return !!a && !a.optional && !e.attrs?.[f];
}

const asked = (stage: 'confirm' | 'check'): StageDef => ({
  fields: e => asks(e.type, stage),
  needs: e => asks(e.type, stage).filter(f => missing(e, f)),
});

// Locate's step still to take, as the field it fills.
const STEP_FIELD: Record<string, AskField> = {pos: 'pos', end: 'pos', result: 'outcome', option: 'option'};

const STAGES: Record<Stage, StageDef> = {
  confirm: asked('confirm'),
  check: asked('check'),
  // Everything about it; needed: the outcome, the questions it raised and Locate's steps.
  details: {fields: e => detailFields(e), needs: e => {
    const step = pendingStep(e);
    return [...new Set([...(needsReview(e) ? ['outcome'] : []), ...openQuestions(e).map(a => a.key), ...(step ? [STEP_FIELD[step]] : [])])];
  }},
  // A tackle's ruck, timed (a suggestion isn't, until taken).
  timing: {fields: e => isTimed(e) && !isSuggested(e) ? ['timed'] : [], needs: e => isTimed(e) && !isSuggested(e) && !timedDone(e) ? ['timed'] : []},
  players: {fields: e => namesPlayersOn(e) ? ['players'] : [],
    needs: e => namesPlayersOn(e) && !e.players?.length ? ['players'] : []},
};

/** What a stage's box shows of an event. */
export const stageFields = (e: TagEvent, stage: Stage) => STAGES[stage].fields(e);
/** What of that is still unanswered. */
export const stageNeeds = (e: TagEvent, stage: Stage) => STAGES[stage].needs(e);
/** Still to do on a stage: something it asks is unanswered, or a
    suggestion it asks about isn't taken yet. */
export const stageTodo = (e: TagEvent, stage: Stage) => !isRejected(e) &&
  (stageNeeds(e, stage).length > 0 || (!!e.auto && stageFields(e, stage).length > 0));

/** Awarded (PK / FK) shares the outcome's row: both shown, and a winner to read it with. */
const awardInRow = (type: EventType, fields: AskField[]) =>
  !!def(type).winner && fields.includes('outcome') && fields.includes('award') && def(type).attrs.some(a => a.key === 'award');

/** The rows for these fields: chosen (`on`), else suggested (`sug`: the
    event's `auto`, or `guess` when there's no event yet). A detail that
    doesn't apply just now (its `when` / `if`) is left out. `numbered`
    puts 1–9 on the outcomes, for Details' keys. */
export function fieldRows(type: EventType, e: TagEvent | undefined, fields: AskField[], guess: (key: string) => string | undefined = () => undefined, numbered = false): FieldRow[] {
  const d = def(type), rows: FieldRow[] = [];
  const live = e ? new Set(liveAttrs(e).map(a => a.key)) : null;
  for(const f of fields){
    if(f === 'pos') continue;
    if(f === 'award' && awardInRow(type, fields)) continue;
    if(f === 'outcome'){
      if(!d.outcomes.length) continue;
      const cur = e?.outcome, sug = e?.auto?.outcome;
      if(d.winner){
        const w = winnerOf(type, cur), ws = winnerOf(type, sug), award = e?.attrs?.award;
        const sides = (['us', 'opp'] as const).map(t => ({key: 'out:'+winnerOutcome(type, t), label: US_THEM.find(o => o[0] === t)![1], on: w === t, sug: !cur && ws === t, tone: t, side: t}));
        const none = d.winner.none ? [{key: 'out:'+d.winner.none, label: 'Not completed', on: w === 'none', sug: !cur && ws === 'none'}] : [];
        const aw = awardInRow(type, fields) ? d.attrs.find(a => a.key === 'award') : undefined;
        const awarded = aw ? aw.options.map(([k, n], i) =>
          ({key: 'attr:award:'+k, label: aw.chips?.[k] ?? n, title: n+' to whoever won it', on: award === k, gap: i === 0})) : [];
        rows.push({field: f, label: 'Won by', options: [...sides, ...none, ...awarded]
          .map((o, i) => numbered && i < 9 && o.key.startsWith('out:') ? {...o, label: (i + 1)+' '+o.label} : o)});
      } else rows.push({field: f, label: 'Outcome', options: d.outcomes.map((o, i) =>
        ({key: 'out:'+o.key, label: (numbered && i < 9 ? (i + 1)+' ' : '')+o.name, on: valuesOf(cur).includes(o.key), sug: !cur && valuesOf(sug).includes(o.key), tone: o.tone}))});
      continue;
    }
    const a = d.attrs.find(x => x.key === f);
    if(!a || (live ? !live.has(f) : !attrOn(type, f))) continue;
    const cur = e?.attrs?.[f], sug = e ? e.auto?.attrs?.[f] : guess(f);
    // Ours green, theirs red; swapped where it's bad for whoever it's by
    // (a penalty conceded, a handling error: the type's negative tone).
    const tone = (k: string): Team | undefined => k !== 'us' && k !== 'opp' ? undefined : d.tone === 'negative' ? (k === 'us' ? 'opp' : 'us') : k;
    rows.push({field: f, label: a.name, options: a.options.map(([k, n]) => ({key: 'attr:'+f+':'+k, label: n, on: valuesOf(cur).includes(k), sug: !cur && valuesOf(sug).includes(k), tone: tone(k),
      ...(k === 'us' || k === 'opp' ? {side: k} : {})}))});
  }
  return rows;
}

/** A choice on an event: a detail (chosen again, cleared), or the outcome;
    a `multi` one (a kick's good results) toggles among the others chosen,
    and none left is none chosen (pickValue).
    Not completed and an award are one or the other: choosing either
    clears the other (the ball went to whoever was awarded it). Returns
    what changed, for the caller to save. */
/** Take answered details off what the event was left asking (`needs`). */
function answered(e: TagEvent, keys: string[]){
  if(!e.needs || !keys.length) return;
  const left = e.needs.filter(k => !keys.includes(k));
  if(left.length) e.needs = left; else delete e.needs;
}

export function chooseField(e: TagEvent, key: string){
  const [what, a, b] = key.split(':');
  const none = def(e.type).winner?.none;
  if(what === 'attr'){
    const attrs = {...e.attrs};
    const ad = def(e.type).attrs.find(x => x.key === a);
    const v = ad ? pickValue(attrs[a], b, attrOpts(ad), 'clear') : attrs[a] === b ? undefined : b;
    if(v) attrs[a] = v; else delete attrs[a];
    if(Object.keys(attrs).length) e.attrs = attrs; else delete e.attrs;
    if(a === 'award' && attrs.award && none && e.outcome === none) delete e.outcome;
    // The offence at the advantage: whose it was is read there (the side
    // the advantage wasn't to), not at the whistle.
    const k = roleKey(e.type, 'side'), by = a === 'offenceAt' && attrs.offenceAt === 'advantage' ? offenderAtAdvantage(e) : undefined;
    if(k && by) attrs[k] = by;
    // Answered, a question it was left with (`needs`: whose penalty) is no
    // longer one: still in `needs`, it stays to do, and a detail's `if`
    // reads it as unknown even once set (catalogue.ts fact).
    answered(e, [...(v ? [a] : []), ...(k && by ? [k] : [])]);
  } else if(what === 'out'){
    const v = pickValue(e.outcome, a, def(e.type).outcomes, 'keep');
    if(v) e.outcome = v; else delete e.outcome;
    if(none && a === none && e.attrs?.award){ e.attrs = {...e.attrs}; delete e.attrs.award; }
  }
}
