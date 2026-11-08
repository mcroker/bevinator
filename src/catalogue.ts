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
   The table is the sport's (sports/rugby/catalogue.ts for rugby, through
   sport()); this file is what it means and the code that reads it.
---------------------------------------------------------------- */

import type { KickOutcomeKey, TagEvent } from './types';
import type { KeyAction } from './keys';
import { KICK_OUTCOMES } from './constants';
import { sport, type RugbyType } from './sports';
import { US_THEM } from './sports/common';

export type Tone = 'positive' | 'negative' | 'neutral';
export type Section = 'defence' | 'attack' | 'setpiece' | 'scoring' | 'other';

export interface OutcomeDef { key: string; name: string; tone: Tone }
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
      event it is (tackled, kicked, conceded…). Values are 'us' / 'opp'. */
  role?: 'side';
  /** An open question in Review until answered (`needsInfo`). */
  required?: boolean;
  /** Asked, but answered by leaving it blank too (Awarded: neither a
      penalty nor a free kick): never counted as still to do (fields.ts). */
  optional?: boolean;
}
/** A one-tap button in Quick mode: the type with its outcome (and any
    details) already chosen. */
export interface QuickDef { label: string; outcome?: string; attrs?: Record<string, string>; tone: Tone; action?: string }
/** A button on the extension's Tag grid (pass 3), where the side comes
    from who has the ball (Track's possession). */
export interface PTagDef {
  label: string; title: string;
  key: KeyAction;
  /** The grid, or the small row under it (set pieces and scores, which
      Veo and Track mostly give), and the place in it. */
  row: 'main' | 'minor'; at: number;
  /** Its key on Tag's StreamDock pad (ext/pad.ts): 0–9, the top two rows
      of five. Without it, not on the pad. */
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
  timed?: {when?: When};
  /** Offered in Setup for naming players (pass 6); 'on' ticks it for a new
      match. */
  players?: 'offered' | 'on';
  /** Extra seconds the video plays on after it (queue windows, Review's
      pause and clip), for a moment that takes longer to see out. */
  playOn?: number;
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

/* The sport's own types (sports/rugby/catalogue.ts for rugby), read
   through sport(); everything below works on whichever it is. */
export type EventType = RugbyType;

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
export type Restart = 'scrum' | 'lineout' | 'restartKick' | 'deadKick' | 'play';
export type Rel = 'had' | 'other';
export interface DeadReason {
  name: string;
  /** Its name on Check's buttons, when shorter. */
  chip?: string;
  /** The event it is, tagged at the whistle when given. */
  event?: EventType;
  /** Whose event it is, when the restart says: a penalty's or free kick's
      is conceded by the side not taking the restart. */
  side?: 'notRestarting';
  /** Who the laws give the restart to (a knock-on: the other side's scrum). */
  to?: Rel;
  /** The restarts it can lead to, and by whom ('any': either side). */
  restarts: [Restart, Rel | 'any'][];
  /** How a penalty or free kick can be taken. */
  options?: [string, string][];
  /** The restart, for labels ("Ball live · scrum"). */
  restart?: string;
  /** Its key: Tag's letter for the same thing (P a penalty, l a lineout for touch). */
  key?: KeyAction;
  /** Over a goal line: the restarts that make it likely when play stopped
      in a 22 (infer.ts deadReasons), and how it would have happened. */
  inGoal?: Partial<Record<Restart, string>>;
}
const PK_OPTIONS: [string, string][] = [['shot', 'Shot'], ['kick', 'Kick to touch'], ['scrum', 'Scrum']];
export type Stoppage = 'handling' | 'touch' | 'penalty' | 'freeKick' | 'try' | 'injury' | 'unplayableRuck' | 'unplayableMaul'
  | 'madeDead' | 'heldUp' | 'kickedDead' | 'restartFault' | 'turnover' | 'regathered' | 'other';
export const DEAD_REASONS: Record<Stoppage, DeadReason> = {
  handling: {name: 'Handling error', event: 'handlingError', to: 'other', key: 'handlingError', restart: 'scrum',
    // Advantage played and over: the other side plays on.
    restarts: [['scrum', 'other'], ['play', 'other']]},
  // Into touch, carried or kicked in open play. A penalty kicked to touch is a penalty.
  touch: {name: 'Touch', to: 'other', key: 'lineout', restart: 'lineout', restarts: [['lineout', 'other']]},
  // No option chosen: the next possession click is the tap.
  penalty: {name: 'Penalty', chip: 'PK', event: 'penalty', side: 'notRestarting', key: 'penalty', restart: 'tap', options: PK_OPTIONS,
    restarts: [['play', 'any'], ['deadKick', 'any'], ['lineout', 'any'], ['scrum', 'any'], ['restartKick', 'any']]},
  freeKick: {name: 'Free kick', chip: 'FK', event: 'freeKick', side: 'notRestarting', key: 'freeKick', restart: 'tap', options: PK_OPTIONS.slice(1),
    restarts: [['play', 'any'], ['deadKick', 'any'], ['lineout', 'any'], ['scrum', 'any']]},
  // The side that conceded kicks off.
  try: {name: 'Try', chip: 'Score', to: 'other', key: 'try', restart: 'kick-off', restarts: [['restartKick', 'other']]},
  injury: {name: 'Injury', to: 'had', restart: 'scrum', restarts: [['scrum', 'had']]},
  // The side in possession feeds after a ruck; the side not in possession at its start after a maul.
  unplayableRuck: {name: 'Unplayable ruck', to: 'had', restart: 'scrum', restarts: [['scrum', 'had']]},
  unplayableMaul: {name: 'Unplayable maul', to: 'other', restart: 'scrum', restarts: [['scrum', 'other']]},
  // Grounded by the defence in its in-goal: carried back, the attack's 5 m
  // scrum; taken in by the attack, the defence's goal-line drop-out.
  madeDead: {name: 'Made dead in goal', chip: 'Made dead', to: 'other', restart: 'scrum or drop-out',
    restarts: [['scrum', 'other'], ['restartKick', 'other']],
    inGoal: {scrum: 'carried back and made dead in goal', restartKick: 'taken in and made dead in goal'}},
  // A goal-line drop-out by the defending side.
  heldUp: {name: 'Held up in goal', chip: 'Held up', to: 'other', restart: 'drop-out', restarts: [['restartKick', 'other']],
    inGoal: {restartKick: 'taken in and held up'}},
  // Kicked through the in-goal: the other side's choice of a scrum where it was kicked or a drop-out.
  kickedDead: {name: 'Kicked dead', to: 'other', restart: 'scrum or drop-out', restarts: [['scrum', 'other'], ['restartKick', 'other']]},
  // A kick-off or drop-out short of 10 m or out on the full: the other side's choice, or kicked again.
  restartFault: {name: 'Restart fault', to: 'other', restart: 'scrum', restarts: [['scrum', 'other'], ['lineout', 'other'], ['restartKick', 'any']]},
  turnover: {name: 'Turnover', event: 'turnover', restarts: [['play', 'other']]},
  regathered: {name: 'Kick regathered', restarts: [['play', 'other']]},
  // A bare dead ball (D), or one with nothing to say: Check stops asking.
  other: {name: 'Ball dead', chip: 'Other', key: 'other', restarts: [['scrum', 'had']]},
};
export const STOPPAGE_KEYS = Object.keys(DEAD_REASONS) as Stoppage[];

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
    const v = fact(e, k);
    if(typeof want === 'string' ? v !== want : v === want.not) return false;
  }
  return true;
}

/** A set piece's put-in detail (a lineout's throw, a scrum's feed). */
export const putInKey = (t: EventType) => def(t).putIn;
export const isSetPiece = (t: EventType) => !!def(t).putIn;
/** Who came away with the ball, by the outcome (`winner`); 'none' when
    neither did. */
export function winnerOf(t: EventType, outcome: string | undefined): Side | 'none' | undefined {
  const w = def(t).winner;
  if(!w || !outcome) return undefined;
  return outcome === w.us ? 'us' : outcome === w.opp ? 'opp' : outcome === w.none ? 'none' : undefined;
}
/** The outcome saying this side came away with the ball. */
export const winnerOutcome = (t: EventType, side: Side | 'none') => def(t).winner?.[side];
/** What Locate asks of this event; none if it isn't placed. */
export function locateSteps(e: TagEvent): Step[] {
  const l = def(e.type).locate;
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
export const asks = (t: EventType, pass: 'confirm' | 'check' | 'details'): AskField[] => def(t).ask?.[pass] ?? [];
/** Anything Review still wants: a suggestion to take or reject (an app-made
    event, or a guessed outcome), the outcome, or a question it raised. */
export const needsInfo = (e: TagEvent) => !!e.auto || needsReview(e) || openQuestions(e).length > 0;

export function outcomeDef(e: TagEvent): OutcomeDef | undefined {
  return e.outcome ? def(e.type).outcomes.find(o => o.key === e.outcome) : undefined;
}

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
const SHORT: Partial<Record<string, string>> = {kick: 'Kick', oppTackleAttempt: 'Tackle'};
export function shortName(e: TagEvent): string {
  const base = SHORT[e.type] ?? def(e.type).name.replace(/^(Team|Opposition|Opp) /, '').replace(/ — .*$/, '');
  const o = outcomeDef(e);
  if(e.type === 'tackle') return o ? 'Tackle '+o.name : 'Tackle';
  const title = (t: string) => t.replace(/\b[a-z]/g, c => c.toUpperCase());
  // A set piece's winner is its colour too, so its outcome goes, unless
  // it was Not completed.
  const won = winnerOf(e.type, e.outcome);
  return title(base+(o && e.type !== 'flag' && won !== 'us' && won !== 'opp' ? ' '+o.name : ''));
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

/** The key of the type's detail with this role (side: 'side' or 'by'),
    if it has one. */
export const roleKey = (t: EventType, role: 'side') => def(t).attrs.find(a => a.role === role)?.key;

/** A detail's display name, e.g. ('lineout', 'zone', 'front') → 'Front'. */
export const optionName = (t: EventType, key: string, v: string) =>
  def(t).attrs.find(a => a.key === key)?.options.find(o => o[0] === v)?.[1] ?? v;

/** The details that apply to the event as it stands: its outcome (`when`),
    and anything else they depend on (`if`). */
export const liveAttrs = (e: TagEvent) => def(e.type).attrs.filter(a =>
  (!a.when || (!!e.outcome && a.when.includes(e.outcome))) && (!a.if || meets(e, a.if)));

/** Does the event fit a Quick button (or a stats bucket)? */
/** Made by the app from Track or Veo's markers (infer.ts) and not yet
    accepted: the event itself is the suggestion, so nothing counts it. */
export const isSuggested = (e: TagEvent) => !!e.auto?.from;

export function fits(e: TagEvent, type: EventType, outcome?: string, attrs?: Record<string, string>): boolean {
  if(e.type !== type) return false;
  if(outcome !== undefined && e.outcome !== outcome) return false;
  if(attrs) for(const k in attrs) if(attrOf(e, k) !== attrs[k]) return false;
  return true;
}

export const toneOf = (e: TagEvent): Tone => outcomeDef(e)?.tone ?? def(e.type).tone;

export const metresGained = (e: TagEvent) => e.pos && e.end ? (e.pos.y - e.end.y) / 10 : null;
export const metresLong = (e: TagEvent) => e.pos && e.end ? Math.hypot(e.end.x - e.pos.x, e.end.y - e.pos.y) / 10 : null;

function measureLabel(e: TagEvent): string {
  if(e.type === 'ruck') return e.dur != null ? e.dur.toFixed(1)+' s' : 'timing…';
  if(e.type === 'tackle') return e.dur != null ? 'ruck '+e.dur.toFixed(1)+' s' : '';
  const gain = metresGained(e);
  if(gain === null) return '';
  if(e.type === 'kick') return Math.round(metresLong(e)!)+' m, '+(gain >= 0 ? '+' : '')+Math.round(gain)+' m territory';
  return (gain >= 0 ? '+' : '')+Math.round(gain)+' m';
}

export function eventLabel(e: TagEvent): string {
  const d = def(e.type);
  const o = outcomeDef(e);
  let label = d.name;
  const detail = (a: AttrDef) => {
    const v = e.attrs?.[a.key];
    const opt = v ? a.options.find(x => x[0] === v) : undefined;
    if(opt) label += ' · '+(a.options === US_THEM ? a.name.toLowerCase()+' '+opt[1].toLowerCase() : a.bare ? opt[1].toLowerCase() : opt[1]);
  };
  // A set piece's throw or feed first, as Review asks it: who came away
  // with it reads against it.
  const attrs = liveAttrs(e), putIn = attrs.find(a => a.key === d.putIn);
  if(putIn) detail(putIn);
  // A set piece's outcome is who came away with it: "won by them".
  const w = d.winner && winnerOf(e.type, e.outcome);
  if(w === 'us' || w === 'opp') label += ' · won by '+(w === 'us' ? 'us' : 'them');
  else if(o) label += ' · '+o.name;
  else if(hasOutcomes(e.type)) label += ' · to review';
  for(const a of attrs) if(a !== putIn) detail(a);
  const m = measureLabel(e);
  if(m) label += ' · '+m;
  // Pass 6: shirt numbers (names are added where the squad is to hand).
  if(e.players?.length) label += ' · '+e.players.map(p => '#'+p.num).join(', ');
  return label;
}

export const kickOutcomeKey = (k: string): k is KickOutcomeKey => KICK_OUTCOMES.some(o => o.key === k);
