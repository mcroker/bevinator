/* ---------------------------------------------------------------
   EVENT CATALOGUE
   Every event type, once: its outcomes (Phase 2 fills these in when they
   weren't tapped live), its details, and the one-tap buttons Quick mode
   shows. The tag buttons, the review editor, labels, the sanitiser and
   the timeline rows are all built from this table, so a new type or
   detail is an edit there and nowhere else — except stats.ts, which picks
   out the numbers it needs by key. The extension's Tag grid is there too
   (`ptag`), with its keys named from KEY (keys.ts). Keep existing keys:
   match files store them.
   The table is the sport's (its `catalogue`, through sport()); this file is what it means and the code that reads it.
---------------------------------------------------------------- */

import type { Capture, TagEvent } from './types';
import type { KeyAction } from './keys';
import { sport } from './sports';
import { US_THEM } from './sports/common';

export type Tone = 'positive' | 'negative' | 'neutral';
/** A catalogue section, by its key (the sport's `sections`). */
export type Section = string;

/** `multi`: it can be chosen with the other `multi` outcomes (a kick's good
    results: a 22m entry that also kept the ball). The event's outcome is
    then their keys joined with ',' (`valuesOf`), in catalogue order. One
    without `multi` (No Advantage) is chosen on its own. */
export interface OutcomeDef { key: string; name: string; tone: Tone; multi?: boolean }
export type Side = 'us' | 'opp';
export interface WinnerDef { us: string; opp: string; none?: string }
export interface AttrDef {
  key: string; name: string;
  options: [string, string][];
  /** Shown only with these outcomes. */
  when?: string[];
  /** Shown only when the event meets this (a `When`: the outcome, details,
      and a set piece's put-in, winner and turnover). */
  if?: When;
  /** In labels, the option on its own ("Kick-off · ours"). */
  bare?: boolean;
  /** Shown above the outcome in Review, as a set piece's put-in is: the
      outcome reads against it (whose conversion was made). */
  first?: boolean;
  /** Read as the first option when not set — e.g. a lineout is ours
      unless someone says it was their throw. */
  assumed?: boolean;
  /** What the detail means, for code that works on any type: `side` whose
      event it is (tackled, kicked, conceded…). Values are 'us' / 'opp'.
      `award` what a set piece's winner was awarded: its options are event
      types (a penalty, a free kick), made linked to it (tagging.ts
      setPieceAward). */
  role?: 'side' | 'award';
  /** Shorter names for its options on a row of choices (PK, FK). */
  chips?: Record<string, string>;
  /** An open question in Review until answered (`needsInfo`). */
  required?: boolean;
  /** Asked, but answered by leaving it blank too (Awarded: neither a
      penalty nor a free kick): never counted as still to do (fields.ts). */
  optional?: boolean;
  /** Several options at once, as a `multi` outcome: the value is their
      keys joined with ',' (`valuesOf`). */
  multi?: boolean;
}

/** A field's value as its keys: one, or a `multi` field's several. */
export const valuesOf = (v: string | undefined): string[] => v ? v.split(',') : [];
/** Several keys as one value, in the order the catalogue lists them. */
export const joinValues = (keys: string[], order: string[]) => order.filter(k => keys.includes(k)).join(',');
/** The value with this key chosen: a `multi` key joins the other `multi`
    keys chosen (or leaves them, chosen again); any other replaces the lot.
    `again`: what choosing a lone key again does (a detail clears, an
    outcome stays). undefined: nothing chosen. */
export function pickValue(cur: string | undefined, key: string, opts: {key: string; multi?: boolean}[], again: 'clear' | 'keep'): string | undefined {
  const multi = (k: string) => !!opts.find(o => o.key === k)?.multi;
  const vals = valuesOf(cur);
  if(multi(key) && vals.every(multi)){
    const next = vals.includes(key) ? vals.filter(k => k !== key) : [...vals, key];
    return joinValues(next, opts.map(o => o.key)) || undefined;
  }
  return vals.length === 1 && vals[0] === key && again === 'clear' ? undefined : key;
}
/** Is this a valid value for these options: one key, or several `multi` ones. */
export function cleanValue(v: unknown, opts: {key: string; multi?: boolean}[]): string | undefined {
  if(typeof v !== 'string') return undefined;
  const keys = [...new Set(v.split(','))].filter(k => opts.some(o => o.key === k));
  if(keys.length <= 1) return keys[0];
  const multi = keys.filter(k => opts.find(o => o.key === k)?.multi);
  return multi.length === keys.length ? joinValues(multi, opts.map(o => o.key)) : keys[0];
}
/** A detail's options in the shape pickValue / cleanValue take. */
export const attrOpts = (a: AttrDef) => a.options.map(([key]) => ({key, multi: a.multi}));
/** A one-tap button in Quick mode: the type with its outcome (and any
    details) already chosen. */
/** A Quick-mode button. `action: 'askOutcome'`: tags its type, then asks
    its good results (tagging.ts startPrompt). */
export interface QuickDef { label: string; outcome?: string; attrs?: Record<string, string>; tone: Tone; action?: 'askOutcome' }
/** A button on the extension's Tag grid (pass 3), where the side comes
    from who has the ball (Track's possession). */
export interface PTagDef {
  label: string; title: string;
  key: KeyAction;
  /** Its place among Tag's buttons. Which row it's in, and whether it's on
      the StreamDock pad, is its type's (`isOpenPlay`). */
  at: number;
  /** A fixed key on Tag's StreamDock pad, as our list has it (0–4 the pad's
      bottom row, 5–9 its middle; the user's keys 11–15 and 6–10). The
      other open-play buttons fill the free keys in `at` order. */
  pad?: number;
  outcome?: string;
  /** The outcome by whose ball it is (a turnover: lost on ours, won on
      theirs). */
  outcomeOnBall?: {us: string; opp: string};
  /** Its side (the detail with role 'side'): the side with the ball, or
      without it. */
  side?: 'withBall' | 'withoutBall';
  /** On their ball it's this type instead (oppPass for ourPass). */
  theirs?: string;
  /** Details it always gives (a goal kick's kind: Conversion, Penalty). */
  attrs?: Record<string, string>;
  /** A detail the ball can't tell, left as an open question for Review
      (whose penalty). */
  ask?: string;
  /** While the ball is dead it's Trace's Kick mark instead (a kick at goal
      or to touch, which Tag plays), not this event. */
  deadBall?: 'mark';
  /** On a pass that marks the ball (Trace), while it's live this stops
      play with this reason instead: P a penalty, E a handling error, l
      into touch (track.ts markStoppage, which tags the event at the whistle). */
  whistle?: Stoppage;
}

/** Which events of a type a pass takes, or a detail shows on: 'outcome'
    or a detail's key, equal to a value or {not: value}. A detail reads as
    attrOf does (assumed when unset), and is unknown while it's still asked
    for (`needs`), even if set. Three more read the type's `putIn` and
    `winner`: 'putIn' (whose throw or feed, 'us' / 'opp'), 'winner' (who
    came away with it: 'us' / 'opp' / 'none') and 'turnover' ('yes' when
    the ball went to the side that didn't put it in, 'no' when it stayed);
    each is unknown until both are. */
export type When = Record<string, string | {not: string}>;
/** What Locate (in Details, pass 4) asks, in order: where it was (`pos`), where it
    went (`end`), our choice (`option`), made or missed (`result`). */
export type Step = 'pos' | 'end' | 'option' | 'result';

export interface Def {
  name: string;      // the type on its own: log labels, Detailed buttons
  btn?: string;      // a shorter button label, where the card says the rest
  short?: string;    // its name over the video (shortName), when not its name less the side
  section: Section;
  tone: Tone;        // when there's no outcome to colour it
  /** Whose event it is, when neither a 'side' detail nor `winner` says:
      always ours or theirs (named in the type). */
  whose?: 'us' | 'opp';
  /** Who came away with the ball, as the outcomes say it: the outcome for
      each side, and for neither (a scrum not completed). Its event is the
      winner's (eventSide). A turnover, a set piece. */
  winner?: WinnerDef;
  /** A set piece: the detail saying whose throw or feed it was. The
      set-piece box over the video and the suggestions ask and fill it. */
  putIn?: string;
  outcomes: OutcomeDef[];
  attrs: AttrDef[];
  quick?: QuickDef[];
  ptag?: PTagDef[];
  /** Placed on the pitch: in Details (pass 4), or Confirm for a set piece. */
  locate?: {steps: Step[]; when?: When};
  /** Its ruck timed in Timing (pass 5). */
  /** `name`: what's timed after it, when it isn't the event itself (a
      tackle's ruck), for its label ("ruck 2.4 s"); `none`: the detail
      saying none followed (a tackle's `ruck: 'none'`), Timing's N. */
  timed?: {when?: When; name?: string; none?: {key: string; value: string}};
  /** Players (pass 7) can name who was involved: 'always' in every
      workflow (the scores), 'on' in Default too, 'offered' only in Full
      (and each a chip in Custom's settings). */
  players?: 'offered' | 'on' | 'always';
  /** Extra seconds the video plays on after it (queue windows, Review's
      pause and clip), for a moment that takes longer to see out. */
  playOn?: number;
  /* What it does to play, however it was made (tagged, or suggested from
     Veo or a rule): track.ts marksIn makes a point of Trace's play from
     each such event, so Trace, the playlists and Match Flow follow the
     event, never Veo's marker. */
  /** It stops play: the ball is dead from it until the next restart (a try). */
  stops?: boolean;
  /** It restarts play, the ball going live: a lineout's throw, a scrum's
      feed (a key of the sport's RESTART_HOWS, with `putIn`). Whose ball
      from then is its winner, once confirmed. */
  restarts?: string;
  /** A kick while the ball is dead, its own point of play (Trace and Tag grey it as context; Live skips it): a conversion. */
  deadKick?: boolean;
  /** A score once it has this outcome (a kick at goal: made); without it,
      a type in the `scoring` section is a score as tagged (a try). Trace's
      scan for the restart (ext/passes.ts afterScore) reads it. */
  scores?: string;
  /** It is the ball going dead, or comes of it, with nothing above to say
      so: a penalty, a free kick, a penalty goal, a drop goal. Trace and
      Check have these, so Tag keeps them small (`isOpenPlay`); nothing else
      reads it. */
  deadBall?: boolean;
  /** A kick that puts the ball in play (a kick-off): tagged, the ball goes
      live at it (track.ts ballLiveAt), and Trace's restart mark at its
      moment is no row of its own (listFilter.ts sources). */
  startsPlay?: boolean;
  /** The referee playing advantage from here (track.ts advantageFor):
      an offence can be moved back to it, and Check offers ▶ Advantage. */
  advantage?: boolean;
  /** What each pass asks of it, in order (`asks`). Confirm asks only what's
      listed here (a type Veo marks: lineout, scrum, try, conversion), and
      Check of the events Trace's clicks made (turnover, 22m entry, knock-on);
      Details asks its outcome, its required details and its place
      (`locate`) as ever, and these too. */
  ask?: {confirm?: AskField[]; check?: AskField[]; details?: AskField[]};
}

/** One thing a pass asks: a detail by its key, the outcome (a set piece's
    as who won it), or where it was (`pos`, needing `locate`). */
export type AskField = string | 'outcome' | 'pos';

/* An event type, by its key: the sport's (its catalogue), read through
   sport(); everything below works on whichever it is. The sport keeps its
   own union (rugby's RugbyType) for its own code. */
export type EventType = string;

export const CATALOGUE: Record<EventType, Def> = sport().catalogue;
export const EVENT_TYPES = Object.keys(CATALOGUE) as EventType[];
export const SECTION_NAMES: Record<Section, string> = sport().sections;
/* Before v14 the outcome was part of the type. Read older files, autosaves
   and older devices on a shared match through this (the sport's legacy). */
export const LEGACY = sport().legacy;
/* Pass 4 measurements. Map units are 10 to the metre both ways (try lines
   1000 apart, touchlines 700). Our attack is up, so going forward is y
   getting smaller. */
export const MEASURED: EventType[] = sport().measured;
export { US_THEM };

/* ---- Why the ball went dead ----
   Every reason a dead ball of Trace's can have, once: the event it is (a
   penalty, a handling error; none for an injury), and, by the laws, how
   play restarts after it and who takes the restart. Sides are relative to
   the whistle: `had` is the side with the ball just before it, `other` the
   side without. The guess for a bare dead ball (infer.ts deadReasons) and
   the choices in Check are read from here, in this order (most likely
   first); a new reason is an entry here. Keys are stored on marks. */
/** How play restarted after a dead ball (track.ts restartOf): the app's
    own, a dead-ball kick of Trace's (`deadKick`) or play itself (`play`: a
    click), or a kind the sport's restarts name (a RestartHow's `kind`:
    rugby's scrum, lineout, restartKick). */
export type Restart = 'deadKick' | 'play' | (string & {});
export type Rel = 'had' | 'other';
export interface DeadReason {
  name: string;
  /** Its name on Check's buttons, when shorter. */
  chip?: string;
  /** The event it is, tagged at the whistle when given. */
  event?: EventType;
  /** An event of this type round the whistle names it (a try), but
      answering it tags none: a score is tagged as itself, with its scorer
      (Check's guess, deadReasons). */
  named?: EventType;
  /** Its event is an offence (a penalty, a handling error): one tagged up
      to WHISTLE_BEFORE before a dead ball is that whistle's (track.ts
      whistleEvent). A turnover's isn't. */
  offence?: boolean;
  /** Whose event it is, when the restart says: a penalty's or free kick's
      is conceded by the side not taking the restart. */
  side?: 'notRestarting';
  /** Who the laws give the restart to (a knock-on: the other side's scrum). */
  to?: Rel;
  /** The restarts it can lead to, and by whom ('any': either side). */
  restarts: [Restart, Rel | 'any'][];
  /** How a penalty or free kick can be taken. */
  options?: [string, string][];
  /** The option it was taken as when the next thing is play itself, with
      no kick (rugby's tap): set on the mark and its event by Trace's next
      click, if none is chosen (track.ts markTapped, awardedTap). */
  playOn?: string;
  /** The restart each option leads to, for labels (kick to touch: "lineout"). */
  optionRestart?: Record<string, string>;
  /** The restart, for labels ("Ball live · scrum"). */
  restart?: string;
  /** Its key: Tag's letter for the same thing (P a penalty, l a lineout for touch). */
  key?: KeyAction;
  /** Over a goal line: the restarts that make it likely when play stopped
      in a 22 (infer.ts deadReasons), and how it would have happened. */
  inGoal?: Partial<Record<Restart, string>>;
}
/* A dead-ball reason, by its key: the sport's (its `deadReasons`). */
export type Stoppage = string;
export const DEAD_REASONS: Record<Stoppage, DeadReason> = sport().deadReasons;
export const STOPPAGE_KEYS = Object.keys(DEAD_REASONS) as Stoppage[];

/* ---- How play restarted ----
   A ball-live mark's `how` (stored on marks: keep the keys): made by Veo's
   set pieces (a type's `restarts`), Trace's Restart (`kickOff`), and older
   builds' restart buttons, which still read. */
export interface RestartHow {
  /** Its word in labels ("Ball live · lineout"). */
  name: string;
  /** The restart it is, for why the ball went dead (track.ts restartOf). */
  kind?: Restart;
  /** A set piece's put-in, made from its event: whose it was is the
      event's put-in detail, and its winner's the ball (track.ts). */
  putIn?: true;
  /** From halfway (a kick-off): where the ball goes live, the restart after
      a half's start or a score. */
  centre?: true;
}
export const RESTART_HOWS: Record<string, RestartHow> = sport().restarts;
/** A restart's word for labels: its name, else the key as it is. */
export const restartName = (how: string) => RESTART_HOWS[how]?.name ?? how;
/** The restart from halfway (the kick-off), if the sport has one. */
export const CENTRE_RESTART = Object.keys(RESTART_HOWS).find(k => RESTART_HOWS[k].centre);

export const isEventType = (t: unknown): t is EventType => typeof t === 'string' && Object.hasOwn(CATALOGUE, t);
export const def = (t: EventType): Def => CATALOGUE[t];
/** Extra seconds to play on after a type (`playOn`). */
export const playOnFor = (t: string) => isEventType(t) ? def(t).playOn ?? 0 : 0;
/** The type a Veo marker names ("Lineout" → lineout), if any. */
export const typeForLabel = (label: string) => EVENT_TYPES.find(t => def(t).name.toLowerCase() === label.trim().toLowerCase());

/** What a `When` reads of an event under a key (see When). */
function fact(e: TagEvent, k: string): string | undefined {
  switch(k){
    case 'outcome': return e.outcome;
    case 'putIn': { const p = putInKey(e.type); return p ? fact(e, p) : undefined; }
    case 'winner': return winnerOf(e.type, e.outcome);
    case 'turnover': {
      const p = fact(e, 'putIn'), w = fact(e, 'winner');
      return p && w && w !== 'none' ? (p !== w ? 'yes' : 'no') : undefined;
    }
    default: return e.needs?.includes(k) ? undefined : attrOf(e, k);
  }
}
/** Whether an event meets a `when` (none: every event of its type). */
export function meets(e: TagEvent, when: When | undefined): boolean {
  for(const [k, want] of Object.entries(when ?? {})){
    // A `multi` field meets a value it includes.
    const v = valuesOf(fact(e, k));
    if(typeof want === 'string' ? !v.includes(want) : v.includes(want.not)) return false;
  }
  return true;
}

/** A set piece's put-in detail (a lineout's throw, a scrum's feed). */
export const putInKey = (t: EventType) => def(t).putIn;
export const isSetPiece = (t: EventType) => !!def(t).putIn;
/** The event types a set piece's winner can be awarded (its `award` detail's options). */
export const awardTypes = (t: EventType): EventType[] =>
  (def(t).attrs.find(a => a.role === 'award')?.options ?? []).map(([k]) => k).filter(isEventType);
/** Something in open play: it neither makes the ball dead (`stops`,
    `deadBall`), nor restarts it (`restarts`, `deadKick`), nor gives the
    ball to a side (`winner`: a turnover, a set piece). Trace, Confirm and
    Check have the rest, so these are Tag's big buttons and its StreamDock
    pad, and the rest its small row. */
export function isOpenPlay(t: EventType): boolean {
  const d = def(t);
  return !d.stops && !d.deadBall && !d.restarts && !d.deadKick && !d.winner;
}
/** Who came away with the ball, by the outcome (`winner`); 'none' when
    neither did. */
export function winnerOf(t: EventType, outcome: string | undefined): Side | 'none' | undefined {
  const w = def(t).winner;
  if(!w || !outcome) return undefined;
  return outcome === w.us ? 'us' : outcome === w.opp ? 'opp' : outcome === w.none ? 'none' : undefined;
}
/** The outcome saying this side came away with the ball. */
export const winnerOutcome = (t: EventType, side: Side | 'none') => def(t).winner?.[side];
/* ---- what the match's workflow captures (workflow.ts) ----
   The workflow lives on state, which this file can't read (state reads
   the catalogue), so workflow.ts hands it in as a getter. Without one,
   everything the catalogue asks is captured (Full). */
let captureOf: () => Capture | undefined = () => undefined;
export const setCaptureSource = (f: () => Capture) => { captureOf = f; };
const capSets = new WeakMap<Capture, {off: Set<string>; locate: Set<string>}>();
function captured(){
  const c = captureOf();
  if(!c) return undefined;
  let s = capSets.get(c);
  if(!s) capSets.set(c, s = {off: new Set(c.off), locate: new Set(c.locate)});
  return s;
}
/** This detail is asked in the match's workflow. */
export const attrOn = (t: EventType, key: string) => !captured()?.off.has(t+'.'+key);
/** This type is placed (Locate) in the match's workflow. */
export const locates = (t: EventType) => { const s = captured(); return !s || s.locate.has(t); };
/** The type's Locate, if the workflow places it. Its `option` step goes
    with the detail it fills. */
export function locateOf(t: EventType): {steps: Step[]; when?: When} | undefined {
  const l = def(t).locate;
  if(!l || !locates(t)) return undefined;
  return l.steps.includes('option') && !attrOn(t, 'option') ? {...l, steps: l.steps.filter(s => s !== 'option')} : l;
}

/** What Locate asks of this event; none if it isn't placed. */
export function locateSteps(e: TagEvent): Step[] {
  const l = locateOf(e.type);
  return l && meets(e, l.when) ? l.steps : [];
}
/** Timing (pass 5) times a ruck on this event. */
export function isTimed(e: TagEvent): boolean {
  const t = def(e.type).timed;
  return !!t && meets(e, t.when);
}
/** Offered in Setup for naming players, in the catalogue's order. */
export const PLAYER_TYPES = EVENT_TYPES.filter(t => def(t).players);



export const hasOutcomes = (t: EventType) => def(t).outcomes.length > 0;
/** Phase 2 still to do: a type that takes an outcome, without one. */
export const needsReview = (e: TagEvent) => hasOutcomes(e.type) && !e.outcome;

/** The details an event is still being asked for: required ones that
    apply with its outcome (why a lineout was lost), and any it `needs`
    (whose penalty), not yet answered. */
export const openQuestions = (e: TagEvent) => liveAttrs(e).filter(a => (a.required || e.needs?.includes(a.key) || def(e.type).ask?.details?.includes(a.key)) && !e.attrs?.[a.key]);

/** What a pass asks of a type, in order (the catalogue's `ask`). */
export const asks = (t: EventType, pass: 'confirm' | 'check' | 'details'): AskField[] => (def(t).ask?.[pass] ?? [])
  .filter(f => f === 'outcome' || (f === 'pos' ? locates(t) : attrOn(t, f)));
/** Anything Review still wants: a suggestion to take or reject (an app-made
    event, or a guessed outcome), the outcome, or a question it raised. */
export const needsInfo = (e: TagEvent) => !isRejected(e) && (!!e.auto || needsReview(e) || openQuestions(e).length > 0);

/** The outcome (the first, of several `multi` ones: they share a tone). */
export const outcomeDef = (e: TagEvent): OutcomeDef | undefined => outcomeDefs(e)[0];
/** Every outcome it has: one, or several `multi` ones. */
export const outcomeDefs = (e: TagEvent): OutcomeDef[] => def(e.type).outcomes.filter(o => valuesOf(e.outcome).includes(o.key));
/** Its outcome is, or includes, this one. */
export const hasOutcome = (e: TagEvent, key: string) => valuesOf(e.outcome).includes(key);
/** A score: a type in the `scoring` section, once it has the outcome that
    scores it (`scores`: a kick at goal made) if it says one. */
export const isScore = (e: TagEvent) => { const d = def(e.type); return d.section === 'scoring' && (!d.scores || hasOutcome(e, d.scores)); };
/** The outcome's name ("22m Entry + Ball Retained"). */
const outcomeName = (e: TagEvent) => outcomeDefs(e).map(o => o.name).join(' + ');

/** The detail as read for stats: set, or the assumed first option, unless
    it has been left as a question (then it's unknown until answered). */
export function attrOf(e: TagEvent, key: string): string | undefined {
  const v = e.attrs?.[key];
  if(v) return v;
  if(e.needs?.includes(key)) return undefined;
  const a = def(e.type).attrs.find(x => x.key === key);
  return a?.assumed ? a.options[0][0] : undefined;
}

/* A short name for over the video ("Pass", "Tackle Made"): whose it was
   is shown by colour (eventSide), so the type's "Team" / "Opposition" and
   its points go. */
export function shortName(e: TagEvent): string {
  const base = def(e.type).short ?? def(e.type).name.replace(/^(Team|Opposition|Opp) /, '').replace(/ — .*$/, '');
  const o = outcomeDef(e) && outcomeName(e);
  const title = (t: string) => t.replace(/\b[a-z]/g, c => c.toUpperCase());
  // A set piece's winner is its colour too, so its outcome goes, unless
  // it was Not completed.
  const won = winnerOf(e.type, e.outcome);
  return title(base+(o && e.type !== 'flag' && won !== 'us' && won !== 'opp' ? ' '+o : ''));
}

/** Whose event it was, for colouring it: the side that did it (tackled,
    carried, conceded, kicked), won it (a turnover, a set piece), or is
    named in its type. undefined: nobody's in particular. */
export function eventSide(e: TagEvent): 'us' | 'opp' | undefined {
  const d = def(e.type);
  if(d.winner){ const w = winnerOf(e.type, e.outcome); return w === 'none' ? undefined : w; }
  if(d.whose) return d.whose;
  const k = roleKey(e.type, 'side');
  const v = k ? attrOf(e, k) : undefined;
  return v === 'us' || v === 'opp' ? v : undefined;
}

/** Players can be named on it: ours. The opposition's never have a name
    (the squad is ours), and nor does one whose side is still a question. */
export const ourEvent = (e: TagEvent) => eventSide(e) === 'us';

/** The key of the type's detail with this role (side: 'side' or 'by'),
    if it has one. */
export const roleKey = (t: EventType, role: 'side' | 'award') => def(t).attrs.find(a => a.role === role)?.key;

/** A detail's display name, e.g. ('lineout', 'zone', 'front') → 'Front'. */
export const optionName = (t: EventType, key: string, v: string) => {
  const a = def(t).attrs.find(a => a.key === key);
  return valuesOf(v).map(k => a?.options.find(o => o[0] === k)?.[1] ?? k).join(' + ');
};

/** The details that apply to the event as it stands: its outcome (`when`),
    and anything else they depend on (`if`); not those the match's
    workflow leaves out. */
export const liveAttrs = (e: TagEvent) => def(e.type).attrs.filter(a => attrOn(e.type, a.key) &&
  (!a.when || valuesOf(e.outcome).some(o => a.when!.includes(o))) && (!a.if || meets(e, a.if)));

/** Does the event fit a Quick button (or a stats bucket)? */
/** Made by an engine (src/engines) and not accepted: the event itself is
    the suggestion, so nothing counts it. A rejected one is too (it keeps
    its `auto`), so everything that leaves suggestions out leaves it out. */
export const isSuggested = (e: TagEvent) => !!e.auto?.from;
/** A suggestion rejected: kept so it isn't made again, shown only when the filter asks. */
export const isRejected = (e: TagEvent) => e.verdict === 'rejected';
/** A suggestion still open: not taken, not rejected. */
export const isOpenSuggestion = (e: TagEvent) => isSuggested(e) && !isRejected(e);

export function fits(e: TagEvent, type: EventType, outcome?: string, attrs?: Record<string, string>): boolean {
  if(e.type !== type) return false;
  // A `multi` value fits each of its keys.
  if(outcome !== undefined && !hasOutcome(e, outcome)) return false;
  if(attrs) for(const k in attrs) if(!valuesOf(attrOf(e, k)).includes(attrs[k])) return false;
  return true;
}

export const toneOf = (e: TagEvent): Tone => outcomeDef(e)?.tone ?? def(e.type).tone;

export const metresGained = (e: TagEvent) => e.pos && e.end ? (e.pos.y - e.end.y) / 10 : null;
export const metresLong = (e: TagEvent) => e.pos && e.end ? Math.hypot(e.end.x - e.pos.x, e.end.y - e.pos.y) / 10 : null;

function measureLabel(e: TagEvent): string {
  // Timed: on itself (an older build's ruck), or what follows it (a tackle's ruck).
  const timed = def(e.type).timed;
  if(timed){
    if(e.dur != null) return (timed.name ? timed.name.toLowerCase()+' ' : '')+e.dur.toFixed(1)+' s';
    return timed.name ? '' : 'timing…';
  }
  const gain = metresGained(e);
  if(gain === null) return '';
  // Placed from and to (a kick from hand): how far, and the ground made.
  if(def(e.type).locate?.steps.includes('pos')) return Math.round(metresLong(e)!)+' m, '+(gain >= 0 ? '+' : '')+Math.round(gain)+' m territory';
  return (gain >= 0 ? '+' : '')+Math.round(gain)+' m';
}

export function eventLabel(e: TagEvent): string {
  const d = def(e.type);
  const o = outcomeDef(e);
  let label = d.name;
  const detail = (a: AttrDef) => {
    const vs = valuesOf(e.attrs?.[a.key]);
    const name = a.options.filter(x => vs.includes(x[0])).map(x => x[1]).join(' + ');
    if(name) label += ' · '+(a.options === US_THEM ? a.name.toLowerCase()+' '+name.toLowerCase() : a.bare ? name.toLowerCase() : name);
  };
  // A set piece's throw or feed first, as Review asks it: who came away
  // with it reads against it.
  const attrs = liveAttrs(e), putIn = attrs.find(a => a.key === d.putIn);
  if(putIn) detail(putIn);
  // A set piece's outcome is who came away with it: "won by them".
  const w = d.winner && winnerOf(e.type, e.outcome);
  if(w === 'us' || w === 'opp') label += ' · won by '+(w === 'us' ? 'us' : 'them');
  else if(o) label += ' · '+outcomeName(e);
  else if(hasOutcomes(e.type)) label += ' · to review';
  for(const a of attrs) if(a !== putIn) detail(a);
  const m = measureLabel(e);
  if(m) label += ' · '+m;
  // Pass 6: shirt numbers (names are added where the squad is to hand).
  if(e.players?.length) label += ' · '+e.players.map(p => '#'+p.num).join(', ');
  return label;
}
/** The label, with a suggestion's guesses read in: a row reads with what it suggests. */
export const suggestedLabel = (e: TagEvent) => eventLabel(e.auto ? {...e, outcome: e.outcome ?? e.auto.outcome, attrs: {...e.auto.attrs, ...e.attrs}} : e);
