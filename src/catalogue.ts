/* ---------------------------------------------------------------
   EVENT CATALOGUE
   Every event type, once: its outcomes (Phase 2 fills these in when they
   weren't tapped live), its details, and the one-tap buttons Quick mode
   shows. The tag buttons, the review editor, labels, the sanitiser and
   the timeline rows are all built from this table, so a new type or
   detail is an edit here and nowhere else — except stats.ts, which picks
   out the numbers it needs by key. The extension's Tag grid is here too
   (`ptag`), with its keys named from KEY (keys.ts). Keep existing keys:
   match files store them.
---------------------------------------------------------------- */

import type { KickOutcomeKey, TagEvent } from './types';
import type { KeyAction } from './keys';
import { KICK_OUTCOMES } from './constants';

export type Tone = 'positive' | 'negative' | 'neutral';
export type Section = 'defence' | 'attack' | 'setpiece' | 'scoring' | 'other';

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
      event it is (tackled, kicked, conceded…). Values are 'us' / 'opp'. */
  role?: 'side';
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
export interface QuickDef { label: string; outcome?: string; attrs?: Record<string, string>; tone: Tone; action?: string }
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

interface Def {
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
  /* What it does to play, however it was made (tagged, or suggested from
     Veo or a rule): track.ts marksIn makes a point of Trace's play from
     each such event, so Trace, the playlists and Match Flow follow the
     event, never Veo's marker. */
  /** It stops play: the ball is dead from it until the next restart (a try). */
  stops?: boolean;
  /** It restarts play, the ball going live: a lineout's throw, a scrum's
      feed. Whose ball from then is its winner, once confirmed. */
  restarts?: 'throw' | 'feed';
  /** A kick while the ball is dead, its own point of play (Trace and Tag grey it as context; Live skips it): a conversion. */
  deadKick?: boolean;
  /** It is the ball going dead, or comes of it, with nothing above to say
      so: a penalty, a free kick, a penalty goal, a drop goal. Trace and
      Check have these, so Tag keeps them small (`isOpenPlay`); nothing else
      reads it. */
  deadBall?: boolean;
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

const WON_LOST: OutcomeDef[] = [{key:'won', name:'Won', tone:'positive'}, {key:'lost', name:'Lost', tone:'negative'}];
/* A set piece's outcome is who came away with the ball, whoever put it
   in. The keys stay won / lost, as files store them. */
const BALL_TO: OutcomeDef[] = [{key:'won', name:'Us', tone:'positive'}, {key:'lost', name:'Them', tone:'negative'}];
const BALL_WON: WinnerDef = {us:'won', opp:'lost'};
/* Every side detail answers "who": Us / Them on the buttons, and its
   name before it in a label ("scored by us", eventLabel). */
export const US_THEM: [string, string][] = [['us','Us'], ['opp','Them']];
/* A penalty or free kick at a set piece, to whoever won the ball (its
   outcome): a toggle, read with who won. It makes a linked penalty or
   free-kick event, conceded by the other side (tagging.ts setPieceAward).
   Older files' scrum `penalty` (for / against) read as it (sanitize.ts). */
const AWARD: AttrDef = {key:'award', name:'Awarded', options:[['penalty','Penalty'],['freeKick','Free kick']], optional:true};
/* Why a set piece's ball changed hands: asked, and needed, only when it
   did (our put-in to them, or theirs to us). */
const turnoverReason = (key: string, options: [string, string][]): AttrDef =>
  ({key, name:'Turnover reason', options, if:{turnover:'yes'}, required:true});
/* Details about our own throw or feed. */
const OUR_PUT_IN: When = {putIn:'us'};
/* When an offence was: at its whistle, or at the advantage signalled
   before it (track.ts offenceTime). Its clips go from then, and whose it
   was is read then; the whistle's time stays the event's own (the clock). */
const OFFENCE_AT: AttrDef = {key:'offenceAt', name:'Offence at', options:[['whistle','Whistle'],['advantage','Advantage']], assumed:true, optional:true};
/* How a 22m entry got there. Older files' entries were all carried. */
const ENTRY_VIA: AttrDef = {key:'via', name:'How', options:[['carry','Carried'],['kick','Kicked']], assumed:true, bare:true};

const DEFS = {
  // Defence
  tackle: {name:'Tackle', section:'defence', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    // Ours unless said otherwise; the extension's Tag pane works it out
    // from possession (the side without the ball tackles).
    attrs:[
      {key:'side', role:'side', name:'By', options:US_THEM, assumed:true, bare:true},
      {key:'dominant', name:'Dominant', options:[['yes','Yes'],['no','No']]},
      // Rucks (Timing, pass 5) are timed on the tackle before them (`dur`); this
      // says none followed.
      {key:'ruck', name:'Ruck', options:[['none','No ruck']]},
    ],
    quick:[{label:'Tackle Made', outcome:'made', tone:'positive'}, {label:'Tackle Missed', outcome:'missed', tone:'negative'}],
    ptag:[
      {label:'Tackle', title:'A tackle, by the side without the ball', key:'tackle', at:1, pad:5, outcome:'made', side:'withoutBall'},
      {label:'Missed tackle', title:'A missed tackle, by the side without the ball', key:'missed', at:2, pad:0, outcome:'missed', side:'withoutBall'},
    ],
    // A ruck may follow any tackle made.
    timed:{when:{outcome:{not:'missed'}}}, players:'on'},
  oppCarry: {name:'Opposition Carry', whose:'opp', section:'defence', tone:'neutral',
    outcomes:[{key:'gainline', name:'Gainline Conceded', tone:'negative'}, {key:'noGainline', name:'No Gainline', tone:'positive'}, {key:'lineBreak', name:'Line Break', tone:'negative'}],
    attrs:[],
    quick:[{label:'Gainline Conceded', outcome:'gainline', tone:'negative'}, {label:'No Gainline', outcome:'noGainline', tone:'positive'}]},
  oppLineBreak: {name:'Opp Line Break', whose:'opp', section:'defence', tone:'negative', outcomes:[], attrs:[]},
  oppPass: {name:'Opposition Pass', whose:'opp', section:'defence', tone:'neutral', outcomes:[], attrs:[]},
  turnover: {name:'Turnover', winner:BALL_WON, section:'defence', tone:'neutral',
    outcomes:WON_LOST,
    attrs:[{key:'how', name:'How', options:[['jackal','Jackal'],['ruck','Ruck'],['maul','Maul'],['tackle','In the tackle'],['interception','Interception'],['kick','Kick'],['handlingError','Handling error'],['other','Other']]}],
    quick:[{label:'Turnover Won', outcome:'won', tone:'positive'}, {label:'Turnover Lost', outcome:'lost', tone:'negative'}],
    ptag:[{label:'Turnover', title:'The side without the ball wins it', key:'turnover', at:13, outcomeOnBall:{us:'lost', opp:'won'}}],
    players:'on',
    ask:{check:['outcome', 'how']}},
  // Conceded by us unless said otherwise. Track's stoppages make these for
  // either side, with the option the other side took.
  penalty: {name:'Penalty', btn:'Penalty Conceded', section:'defence', tone:'negative', outcomes:[], deadBall:true,
    attrs:[
      {key:'side', role:'side', name:'Conceded by', options:US_THEM, assumed:true, bare:true},
      {key:'reason', name:'Offence', options:[['offside','Offside'],['handsInRuck','Hands in ruck'],['notReleasing','Not releasing'],['assistNotReleasing','Assist tackler not releasing'],
        ['notRolling','Not rolling away'],['sideEntry','Side entry'],['offFeet','Off feet'],['highTackle','High tackle'],['tackleOffBall','Tackle off the ball'],['deliberateKnockOn','Deliberate knock-on'],['scrum','Scrum'],['lineout','Lineout'],['obstruction','Obstruction'],['notTen','Not 10'],['dissent','Dissent'],['other','Other']]},
      // Missed: the ball stayed in play after the kick, as after a tap.
      {key:'option', name:'Taken as', options:[['shot','Shot at goal'],['tap','Tap'],['kick','Kick to touch'],['scrum','Scrum'],
        ['shotMissed','Goal (missed)'],['kickMissed','Touch (missed)']]},
      OFFENCE_AT,
    ],
    ptag:[{label:'Penalty', title:'Whose is answered in Review', key:'penalty', at:11, ask:'side', whistle:'penalty'}],
    // Check asks it of a dead ball answered PK, and how it was taken: the
    // restart Check is reading anyway (its clip runs on to it).
    ask:{check:['side', 'reason', 'option', 'pos']},
    // Either side's: where we concede them matters as much as where we win them.
    locate:{steps:['pos', 'option']}, players:'offered'},
  freeKick: {name:'Free Kick', btn:'Free Kick Conceded', section:'defence', tone:'negative', outcomes:[], deadBall:true,
    attrs:[
      {key:'side', role:'side', name:'Conceded by', options:US_THEM, assumed:true, bare:true},
      {key:'option', name:'Taken as', options:[['tap','Tap'],['kick','Kick to touch'],['scrum','Scrum'],['kickMissed','Touch (missed)']]},
      {key:'reason', name:'Offence', options:[['scrum','Scrum'],['lineout','Lineout'],['ruck','Ruck / maul'],['timeWasting','Time wasting'],['other','Other']]},
      OFFENCE_AT,
    ],
    ptag:[{label:'Free kick', title:'Whose is answered in Review', key:'freeKick', at:12, ask:'side', whistle:'freeKick'}],
    // Where it was given: in Check (of a dead ball answered FK), else Details.
    locate:{steps:['pos']},
    ask:{check:['side', 'reason', 'option', 'pos']}},

  // Attack
  carry: {name:'Carry', whose:'us', section:'attack', tone:'neutral',
    outcomes:[{key:'gainline', name:'Gainline', tone:'positive'}, {key:'noGainline', name:'No Gainline', tone:'negative'}, {key:'lineBreak', name:'Line Break', tone:'positive'}],
    attrs:[],
    quick:[{label:'Gainline Made', outcome:'gainline', tone:'positive'}, {label:'No Gainline', outcome:'noGainline', tone:'negative'}],
    ptag:[{label:'Carry', title:'A carry by the side with the ball: gainline or line break is given in Review', key:'carry', at:4, theirs:'oppCarry'}],
    players:'on'},
  lineBreak: {name:'Line Break', whose:'us', section:'attack', tone:'positive', outcomes:[], attrs:[], players:'on'},
  handlingError: {name:'Handling Error', section:'attack', tone:'negative', outcomes:[],
    attrs:[
      {key:'side', role:'side', name:'By', options:US_THEM, assumed:true, bare:true},
      {key:'kind', name:'Kind', options:[['knockOn','Knock-on'],['forwardPass','Forward pass'],['other','Other']]},
      OFFENCE_AT,
    ],
    ptag:[{label:'Handling error', title:'A knock-on or forward pass by the side with the ball that play went on from (advantage, or regathered): which, in Review. One that stopped play is Trace\'s dead ball', key:'handlingError', at:8, side:'withBall', whistle:'handling'}],
    players:'on',
    ask:{check:['side', 'kind']}},
  // Into their 22 with our ball, or ours with theirs. Older files'
  // entry22Carry / oppEntry22 read as one (LEGACY).
  entry22: {name:'22m Entry', section:'attack', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'Entered by', options:US_THEM, assumed:true, bare:true}, ENTRY_VIA],
    // The web's attack and defence cards, one per side (Grid's side).
    quick:[{label:'22m Entry', attrs:{side:'us'}, tone:'neutral'}, {label:'Their 22m Entry', attrs:{side:'opp'}, tone:'negative'}],
    ask:{check:['side', 'via']}},
  ourPass: {name:'Team Pass', whose:'us', section:'attack', tone:'neutral', outcomes:[], attrs:[],
    ptag:[{label:'Pass', title:'A pass by the side with the ball', key:'pass', at:3, pad:9, theirs:'oppPass'}]},
  oppTackleAttempt: {name:'Opp Tackle Attempt', whose:'opp', section:'attack', tone:'neutral', outcomes:[], attrs:[]},
  // Whose ball: the side with it (Tag works it out from possession).
  maul: {name:'Maul', section:'attack', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'Ball with', options:US_THEM, assumed:true}],
    ptag:[{label:'Maul', title:'A maul, the ball with the side that had it', key:'maul', at:7, side:'withBall'}]},
  // Rucks are timed on the tackle before them (Timing); older builds'
  // rucks, timed on themselves, still are. Tag tags one too (open play).
  ruck: {name:'Ruck', section:'attack', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'Ball with', options:US_THEM, assumed:true}], timed:{},
    ptag:[{label:'Ruck', title:'A ruck, the ball with the side that had it', key:'ruck', at:6, side:'withBall'}]},

  // Set piece & kicking
  lineout: {name:'Lineout', section:'setpiece', tone:'neutral',
    outcomes:BALL_TO, winner:BALL_WON, putIn:'throw',
    attrs:[
      {key:'throw', name:'Thrown by', options:US_THEM, assumed:true},
      {key:'zone', name:'Zone', options:[['front','Front'],['middle','Middle'],['back','Back']], if:OUR_PUT_IN},
      // lostHow: the key from when it was asked only on our throw lost.
      turnoverReason('lostHow', [['notStraight','Not straight'],['stolen','Stolen'],['knockOn','Knock-on'],['penalty','Penalty'],['missThrow','Miss-throw'],['other','Other']]),
      AWARD,
    ],
    // Us includes steals on their throw, as it always has.
    quick:[{label:'Lineout Won', outcome:'won', tone:'positive'}, {label:'Lineout Lost', outcome:'lost', tone:'negative'}],
    ptag:[{label:'Lineout', title:'Who came away with it is suggested from Track', key:'lineout', at:14, whistle:'touch'}],
    // Where: asked as it's confirmed (Confirm), else in Details.
    locate:{steps:['pos']}, players:'offered',
    ask:{confirm:['throw', 'outcome', 'award', 'pos']},
    restarts:'throw',
    // The throw, the catch and the ball off the top take a while.
    playOn:3},
  // Not completed: reset or collapsed with nothing given. Left out of
  // scrum %. A penalty or free kick at the scrum is won by the side
  // awarded it: Won by says who, Awarded what (AWARD).
  scrum: {name:'Scrum', section:'setpiece', tone:'neutral',
    outcomes:[...BALL_TO, {key:'notCompleted', name:'Not completed', tone:'neutral'}],
    winner:{...BALL_WON, none:'notCompleted'}, putIn:'feed',
    attrs:[
      {key:'feed', name:'Fed by', options:US_THEM, assumed:true},
      AWARD,
      turnoverReason('turnoverHow', [['againstHead','Against the head'],['wheeled','Wheeled'],['notStraight','Not straight'],['penalty','Penalty'],['freeKick','Free kick'],['knockOn','Knock-on'],['other','Other']]),
    ],
    quick:[{label:'Scrum Won', outcome:'won', attrs:{feed:'us'}, tone:'positive'}, {label:'Scrum Lost', outcome:'lost', attrs:{feed:'us'}, tone:'negative'},
      {label:'Won Against Head', outcome:'won', attrs:{feed:'opp'}, tone:'positive'}],
    ptag:[{label:'Scrum', title:'Who came away with it is suggested from Track', key:'scrum', at:15}],
    locate:{steps:['pos']}, players:'offered',
    ask:{confirm:['feed', 'outcome', 'award', 'pos']},
    restarts:'feed',
    // Setting, the feed and the ball out at the back take a while.
    playOn:3},
  kick: {name:'Kick from Hand', section:'setpiece', tone:'neutral',
    // Its good results go together (a 22m entry that kept the ball); No Advantage is on its own.
    outcomes:[...KICK_OUTCOMES.map(o => ({key:o.key as string, name:o.name, tone:'positive' as Tone, multi:true})), {key:'none', name:'No Advantage', tone:'negative'}],
    attrs:[
      {key:'by', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true},
      {key:'kind', name:'Kick', options:[['box','Box'],['contestable','Contestable'],['touch','To touch'],['grubber','Grubber'],['chip','Chip'],['long','Long / territorial'],['other','Other']]},
    ],
    // Live, a kick opens the outcome prompt rather than asking up front.
    quick:[{label:'Kick from Hand', tone:'neutral', action:'startKick'}],
    ptag:[{label:'Kick', title:'A kick from hand by the side with the ball (with the ball dead: a kick at goal or to touch, played in Tag)', key:'kick', at:5, pad:4, side:'withBall', deadBall:'mark'}],
    locate:{steps:['pos', 'end'], when:{by:{not:'opp'}}}, players:'on'},

  // Puts the ball live (track.ts), so Trace doesn't need an L for it.
  kickOff: {name:'Kick-off', section:'setpiece', tone:'neutral', outcomes:[],
    attrs:[{key:'by', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true}],
    quick:[{label:'Our Kick-off', attrs:{by:'us'}, tone:'neutral'}, {label:'Their Kick-off', attrs:{by:'opp'}, tone:'neutral'}],
    locate:{steps:['end']}},

  // Restarts that aren't a kick-off: from the 22 or the goal line.
  dropOut: {name:'Drop-out', section:'setpiece', tone:'neutral', outcomes:[],
    attrs:[
      {key:'by', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true},
      {key:'kind', name:'From', options:[['22','22'],['goalLine','Goal line']]},
    ],
    quick:[{label:'Our Drop-out', attrs:{by:'us'}, tone:'neutral'}, {label:'Their Drop-out', attrs:{by:'opp'}, tone:'neutral'}],
    locate:{steps:['end']}},

  // Scoring
  // An attempt at goal, made or missed: made automatically for each of our
  // tries (the conversion) and each penalty we go for goal with, and placed
  // in the locations pass. Made adds the points (measure.ts).
  // An attempt; Made scores 3 for whoever kicked it.
  dropGoal: {name:'Drop goal', section:'scoring', tone:'neutral', deadBall:true,
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    attrs:[{key:'side', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true}],
    ptag:[{label:'Drop goal', title:'A drop-goal attempt by the side with the ball: made or missed in Review', key:'dropGoal', at:19, side:'withBall'}]},
  goalKick: {name:'Goal kick', section:'scoring', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    attrs:[
      {key:'kind', name:'Kind', options:[['conversion','Conversion'],['penalty','Penalty']]},
      {key:'side', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true},
    ],
    locate:{steps:['pos', 'result']}},
  // By either side; scores 5. Older files' ourTry / oppTry read as one
  // (LEGACY).
  try: {name:'Try', section:'scoring', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'Scored by', options:US_THEM, assumed:true, bare:true}],
    // The web's scoring cards, one per side (Grid's side).
    quick:[{label:'Try (5)', attrs:{side:'us'}, tone:'positive'}, {label:'Try (5)', attrs:{side:'opp'}, tone:'negative'}],
    ptag:[{label:'Try', title:'A try by the side with the ball', key:'try', at:16, side:'withBall'}],
    stops:true,
    players:'offered',
    ask:{confirm:['side']}},
  // An attempt, by either side; Made scores 2. Older files' ourConv /
  // oppConv (made only) read as one made (LEGACY).
  conversion: {name:'Conversion', section:'scoring', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    attrs:[{key:'side', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true, first:true}],
    // The web's scoring cards, one per side (Grid's side).
    quick:[{label:'Conversion (2)', outcome:'made', attrs:{side:'us'}, tone:'positive'}, {label:'Conversion (2)', outcome:'made', attrs:{side:'opp'}, tone:'negative'}],
    ptag:[{label:'Conversion', title:'A conversion attempt by the side that scored: made or missed in Review', key:'conversion', at:17, side:'withBall'}],
    // The ball's flight, and the flags going up (or not).
    playOn:3,
    // Where it was kicked from: in Confirm (Locate), else Details.
    locate:{steps:['pos']},
    ask:{confirm:['side', 'outcome', 'pos']},
    deadKick:true},
  ourPen: {name:'Penalty goal — team (3)', btn:'Penalty (3)', whose:'us', section:'scoring', tone:'positive', outcomes:[], attrs:[], deadBall:true,
    ptag:[{label:'Pen goal ✓', title:'A successful penalty goal', key:'penGoal', at:18, theirs:'oppPen'}]},
  oppPen: {name:'Penalty goal — opposition (3)', btn:'Penalty (3)', whose:'opp', section:'scoring', tone:'negative', outcomes:[], attrs:[]},

  // The referee's arm out: advantage to the side not offending, from here
  // until it's over or play comes back. Marks the start only; no stat
  // counts it yet.
  advantage: {name:'Advantage', section:'other', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'To', options:US_THEM, bare:true}],
    ptag:[{label:'Advantage', title:'The referee signals advantage: to the side with the ball (change it in Review)', key:'advantage', at:9, side:'withBall'}]},
  // A moment to come back to: to review until it's marked done (or
  // changed into what it was). No stat counts it.
  flag: {name:'Follow up', section:'other', tone:'neutral', outcomes:[{key:'done', name:'Done', tone:'positive'}], attrs:[],
    ptag:[{label:'⚑ Follow up', title:'Something to come back to: it stays to review until marked Done (or changed into what it was) in Review', key:'followUp', at:10}]},
} satisfies Record<string, Def>;

export type EventType = keyof typeof DEFS;

export const CATALOGUE: Record<EventType, Def> = DEFS;
export const EVENT_TYPES = Object.keys(DEFS) as EventType[];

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

export const isEventType = (t: unknown): t is EventType => typeof t === 'string' && Object.hasOwn(DEFS, t);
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

export const SECTION_NAMES: Record<Section, string> = {defence:'Defence', attack:'Attack', setpiece:'Set Piece & Kicking', scoring:'Scoring', other:'Other'};

/* Before v14 the outcome was part of the type. Read older files, autosaves
   and older devices on a shared match through this. Legacy lineouts carry
   no throw: "won" counted steals. Scrums were on our feed unless against
   the head. */
export const LEGACY: Record<string, {type: EventType; outcome?: string; attrs?: Record<string, string>}> = {
  tackleMade:{type:'tackle', outcome:'made'}, tackleMissed:{type:'tackle', outcome:'missed'},
  turnoverWon:{type:'turnover', outcome:'won'}, turnoverLost:{type:'turnover', outcome:'lost'},
  penaltyConceded:{type:'penalty'},
  gainlineConceded:{type:'oppCarry', outcome:'gainline'}, oppNoGainline:{type:'oppCarry', outcome:'noGainline'},
  carryGainlineMade:{type:'carry', outcome:'gainline'}, carryGainlineNo:{type:'carry', outcome:'noGainline'},
  entry22Carry:{type:'entry22', attrs:{side:'us'}}, oppEntry22:{type:'entry22', attrs:{side:'opp'}},
  lineoutWon:{type:'lineout', outcome:'won'}, lineoutLost:{type:'lineout', outcome:'lost'},
  scrumWon:{type:'scrum', outcome:'won', attrs:{feed:'us'}}, scrumLost:{type:'scrum', outcome:'lost', attrs:{feed:'us'}},
  scrumAgainstHead:{type:'scrum', outcome:'won', attrs:{feed:'opp'}},
  ourTry:{type:'try', attrs:{side:'us'}}, oppTry:{type:'try', attrs:{side:'opp'}},
  ourConv:{type:'conversion', outcome:'made', attrs:{side:'us'}}, oppConv:{type:'conversion', outcome:'made', attrs:{side:'opp'}},
};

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
export const needsInfo = (e: TagEvent) => !isRejected(e) && (!!e.auto || needsReview(e) || openQuestions(e).length > 0);

/** The outcome (the first, of several `multi` ones: they share a tone). */
export const outcomeDef = (e: TagEvent): OutcomeDef | undefined => outcomeDefs(e)[0];
/** Every outcome it has: one, or several `multi` ones. */
export const outcomeDefs = (e: TagEvent): OutcomeDef[] => def(e.type).outcomes.filter(o => valuesOf(e.outcome).includes(o.key));
/** Its outcome is, or includes, this one. */
export const hasOutcome = (e: TagEvent, key: string) => valuesOf(e.outcome).includes(key);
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
const SHORT: Partial<Record<string, string>> = {kick: 'Kick', oppTackleAttempt: 'Tackle'};
export function shortName(e: TagEvent): string {
  const base = SHORT[e.type] ?? def(e.type).name.replace(/^(Team|Opposition|Opp) /, '').replace(/ — .*$/, '');
  const o = outcomeDef(e) && outcomeName(e);
  if(e.type === 'tackle') return o ? 'Tackle '+o : 'Tackle';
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

/** The key of the type's detail with this role (side: 'side' or 'by'),
    if it has one. */
export const roleKey = (t: EventType, role: 'side') => def(t).attrs.find(a => a.role === role)?.key;

/** A detail's display name, e.g. ('lineout', 'zone', 'front') → 'Front'. */
export const optionName = (t: EventType, key: string, v: string) => {
  const a = def(t).attrs.find(a => a.key === key);
  return valuesOf(v).map(k => a?.options.find(o => o[0] === k)?.[1] ?? k).join(' + ');
};

/** The details that apply to the event as it stands: its outcome (`when`),
    and anything else they depend on (`if`). */
export const liveAttrs = (e: TagEvent) => def(e.type).attrs.filter(a =>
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

/* Pass 4 measurements. Map units are 10 to the metre both ways (try lines
   1000 apart, touchlines 700). Our attack is up, so going forward is y
   getting smaller. */
export const MEASURED: EventType[] = ['carry', 'kick'];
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

export const kickOutcomeKey = (k: string): k is KickOutcomeKey => KICK_OUTCOMES.some(o => o.key === k);
