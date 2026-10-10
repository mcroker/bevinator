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
  /** Read as the first option when not set — e.g. a lineout is ours
      unless someone says it was their throw. */
  assumed?: boolean;
  /** What the detail means, for code that works on any type: `side` whose
      event it is (tackled, kicked, conceded…). Values are 'us' / 'opp'. */
  role?: 'side';
  /** An open question in Review until answered (`needsInfo`). */
  required?: boolean;
}
/** A one-tap button in Quick mode: the type with its outcome (and any
    details) already chosen. */
export interface QuickDef { label: string; outcome?: string; attrs?: Record<string, string>; tone: Tone; action?: string }
/** A button on the extension's Tag grid (pass 2), where the side comes
    from who has the ball (Track's possession). */
export interface PTagDef {
  label: string; title: string;
  key: KeyAction;
  /** The grid, or the small row under it (set pieces and scores, which
      Veo and Track mostly give), and the place in it. */
  row: 'main' | 'minor'; at: number;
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
  /** Confirmed over the video as soon as it's tagged. */
  confirm?: 'setPiece';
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
/** What Locate (pass 4) asks, in order: where it was (`pos`), where it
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
  /** Placed in Locate (pass 4). */
  locate?: {steps: Step[]; when?: When};
  /** Its ruck timed in Rucks (pass 5). */
  timed?: {when?: When};
  /** Offered in Setup for naming players (pass 6); 'on' ticks it for a new
      match. */
  players?: 'offered' | 'on';
  /** Extra seconds the video plays on after it (queue windows, Review's
      pause and clip), for a moment that takes longer to see out. */
  playOn?: number;
}

const WON_LOST: OutcomeDef[] = [{key:'won', name:'Won', tone:'positive'}, {key:'lost', name:'Lost', tone:'negative'}];
/* A set piece's outcome is who came away with the ball, whoever put it
   in. The keys stay won / lost, as files store them. */
const BALL_TO: OutcomeDef[] = [{key:'won', name:'Us', tone:'positive'}, {key:'lost', name:'Oppo', tone:'negative'}];
const BALL_WON: WinnerDef = {us:'won', opp:'lost'};
const OURS_THEIRS: [string, string][] = [['us','Ours'], ['opp','Theirs']];
/* Why a set piece's ball changed hands: asked, and needed, only when it
   did (our put-in to them, or theirs to us). */
const turnoverReason = (key: string, options: [string, string][]): AttrDef =>
  ({key, name:'Turnover reason', options, if:{turnover:'yes'}, required:true});
/* Details about our own throw or feed. */
const OUR_PUT_IN: When = {putIn:'us'};
const CONCEDED: [string, string][] = [['us','Conceded by us'], ['opp','Conceded by them']];

const DEFS = {
  // Defence
  tackle: {name:'Tackle', section:'defence', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    // Ours unless said otherwise; the extension's Tag pane works it out
    // from possession (the side without the ball tackles).
    attrs:[
      {key:'side', role:'side', name:'Tackle by', options:[['us','by us'],['opp','by them']], assumed:true, bare:true},
      {key:'dominant', name:'Dominant', options:[['yes','Yes'],['no','No']]},
      // Rucks (pass 5) are timed on the tackle before them (`dur`); this
      // says none followed.
      {key:'ruck', name:'Ruck', options:[['none','No ruck']]},
    ],
    quick:[{label:'Tackle Made', outcome:'made', tone:'positive'}, {label:'Tackle Missed', outcome:'missed', tone:'negative'}],
    ptag:[
      {label:'Tackle', title:'A tackle, by the side without the ball', key:'tackle', row:'main', at:1, outcome:'made', side:'withoutBall'},
      {label:'Missed tackle', title:'A missed tackle, by the side without the ball', key:'missed', row:'main', at:2, outcome:'missed', side:'withoutBall'},
    ],
    // A ruck may follow any tackle made.
    timed:{when:{outcome:{not:'missed'}}}, players:'on'},
  oppCarry: {name:'Opposition Carry', whose:'opp', section:'defence', tone:'neutral',
    outcomes:[{key:'gainline', name:'Gainline Conceded', tone:'negative'}, {key:'noGainline', name:'No Gainline', tone:'positive'}, {key:'lineBreak', name:'Line Break', tone:'negative'}],
    attrs:[],
    quick:[{label:'Gainline Conceded', outcome:'gainline', tone:'negative'}, {label:'No Gainline', outcome:'noGainline', tone:'positive'}]},
  oppLineBreak: {name:'Opp Line Break', whose:'opp', section:'defence', tone:'negative', outcomes:[], attrs:[]},
  oppEntry22: {name:'Opp 22m Entry', whose:'opp', section:'defence', tone:'negative', outcomes:[], attrs:[]},
  oppPass: {name:'Opposition Pass', whose:'opp', section:'defence', tone:'neutral', outcomes:[], attrs:[]},
  turnover: {name:'Turnover', winner:BALL_WON, section:'defence', tone:'neutral',
    outcomes:WON_LOST,
    attrs:[{key:'how', name:'How', options:[['jackal','Jackal'],['ruck','Ruck'],['maul','Maul'],['tackle','In the tackle'],['interception','Interception'],['kick','Kick'],['handlingError','Handling error'],['other','Other']]}],
    quick:[{label:'Turnover Won', outcome:'won', tone:'positive'}, {label:'Turnover Lost', outcome:'lost', tone:'negative'}],
    ptag:[{label:'Turnover', title:'The side without the ball wins it', key:'turnover', row:'main', at:6, outcomeOnBall:{us:'lost', opp:'won'}}],
    players:'on'},
  // Conceded by us unless said otherwise. Track's stoppages make these for
  // either side, with the option the other side took.
  penalty: {name:'Penalty', btn:'Penalty Conceded', section:'defence', tone:'negative', outcomes:[],
    attrs:[
      {key:'side', role:'side', name:'Conceded by', options:CONCEDED, assumed:true, bare:true},
      {key:'reason', name:'Reason', options:[['offside','Offside'],['handsInRuck','Hands in ruck'],['notReleasing','Not releasing'],['assistNotReleasing','Assist tackler not releasing'],
        ['notRolling','Not rolling away'],['highTackle','High tackle'],['scrum','Scrum'],['lineout','Lineout'],['obstruction','Obstruction'],['other','Other']]},
      // Missed: the ball stayed in play after the kick, as after a tap.
      {key:'option', name:'Taken as', options:[['shot','Shot at goal'],['tap','Tap'],['kick','Kick to touch'],['scrum','Scrum'],
        ['shotMissed','Goal (missed)'],['kickMissed','Touch (missed)']]},
    ],
    ptag:[{label:'Penalty', title:'Whose is answered in Review', key:'penalty', row:'main', at:8, ask:'side'}],
    // Ours: conceded by them.
    locate:{steps:['pos', 'option'], when:{side:'opp'}}, players:'offered'},
  freeKick: {name:'Free Kick', btn:'Free Kick Conceded', section:'defence', tone:'negative', outcomes:[],
    attrs:[
      {key:'side', role:'side', name:'Conceded by', options:CONCEDED, assumed:true, bare:true},
      {key:'option', name:'Taken as', options:[['tap','Tap'],['kick','Kick to touch'],['scrum','Scrum'],['kickMissed','Touch (missed)']]},
    ],
    ptag:[{label:'Free kick', title:'Whose is answered in Review', key:'freeKick', row:'main', at:9, ask:'side'}]},

  // Attack
  carry: {name:'Carry', whose:'us', section:'attack', tone:'neutral',
    outcomes:[{key:'gainline', name:'Gainline', tone:'positive'}, {key:'noGainline', name:'No Gainline', tone:'negative'}, {key:'lineBreak', name:'Line Break', tone:'positive'}],
    attrs:[],
    quick:[{label:'Gainline Made', outcome:'gainline', tone:'positive'}, {label:'No Gainline', outcome:'noGainline', tone:'negative'}],
    ptag:[{label:'Carry', title:'A carry by the side with the ball: gainline or line break is given in Review', key:'carry', row:'main', at:4, theirs:'oppCarry'}],
    players:'on'},
  lineBreak: {name:'Line Break', whose:'us', section:'attack', tone:'positive', outcomes:[], attrs:[], players:'on'},
  handlingError: {name:'Handling Error', section:'attack', tone:'negative', outcomes:[],
    attrs:[
      {key:'side', role:'side', name:'By', options:[['us','by us'],['opp','by them']], assumed:true, bare:true},
      {key:'kind', name:'Kind', options:[['knockOn','Knock-on'],['forwardPass','Forward pass'],['other','Other']]},
    ],
    ptag:[{label:'Handling error', title:'A knock-on or forward pass by the side with the ball: which, in Review', key:'handlingError', row:'main', at:5, side:'withBall'}],
    players:'on'},
  entry22Carry: {name:'22m Entry — Carry', whose:'us', section:'attack', tone:'neutral', outcomes:[], attrs:[]},
  ourPass: {name:'Team Pass', whose:'us', section:'attack', tone:'neutral', outcomes:[], attrs:[],
    ptag:[{label:'Pass', title:'A pass by the side with the ball', key:'pass', row:'main', at:3, theirs:'oppPass'}]},
  oppTackleAttempt: {name:'Opp Tackle Attempt', whose:'opp', section:'attack', tone:'neutral', outcomes:[], attrs:[]},
  // Whose ball: the side with it (Tag works it out from possession).
  maul: {name:'Maul', section:'attack', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'Ball', options:OURS_THEIRS, assumed:true}],
    ptag:[{label:'Maul', title:'A maul, the ball with the side that had it', key:'maul', row:'main', at:10, side:'withBall'}]},
  // From older builds, which tagged rucks (R) and timed them in Rucks.
  // Rucks are now timed on the tackle before them.
  ruck: {name:'Ruck', section:'attack', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'Ball', options:OURS_THEIRS, assumed:true}], timed:{}},

  // Set piece & kicking
  lineout: {name:'Lineout', section:'setpiece', tone:'neutral',
    outcomes:BALL_TO, winner:BALL_WON, putIn:'throw',
    attrs:[
      {key:'throw', name:'Throw', options:OURS_THEIRS, assumed:true},
      {key:'zone', name:'Zone', options:[['front','Front'],['middle','Middle'],['back','Back']], if:OUR_PUT_IN},
      // lostHow: the key from when it was asked only on our throw lost.
      turnoverReason('lostHow', [['notStraight','Not straight'],['stolen','Stolen'],['knockOn','Knock-on'],['penalty','Penalty'],['missThrow','Miss-throw'],['other','Other']]),
    ],
    // Us includes steals on their throw, as it always has.
    quick:[{label:'Lineout Us', outcome:'won', tone:'positive'}, {label:'Lineout Oppo', outcome:'lost', tone:'negative'}],
    ptag:[{label:'Lineout', title:'Who came away with it is suggested from Track', key:'lineout', row:'minor', at:1, confirm:'setPiece'}],
    players:'offered',
    // The throw, the catch and the ball off the top take a while.
    playOn:3},
  // Not completed: reset, collapsed, or a penalty or free kick at the
  // scrum. Left out of scrum %.
  scrum: {name:'Scrum', section:'setpiece', tone:'neutral',
    outcomes:[...BALL_TO, {key:'notCompleted', name:'Not completed', tone:'neutral'}],
    winner:{...BALL_WON, none:'notCompleted'}, putIn:'feed',
    attrs:[
      {key:'feed', name:'Feed', options:OURS_THEIRS, assumed:true},
      {key:'penalty', name:'Penalty', options:[['for','For us'],['against','Against us']]},
      turnoverReason('turnoverHow', [['againstHead','Against the head'],['wheeled','Wheeled'],['notStraight','Not straight'],['penalty','Penalty'],['freeKick','Free kick'],['knockOn','Knock-on'],['other','Other']]),
    ],
    quick:[{label:'Scrum Us', outcome:'won', attrs:{feed:'us'}, tone:'positive'}, {label:'Scrum Oppo', outcome:'lost', attrs:{feed:'us'}, tone:'negative'},
      {label:'Won Against Head', outcome:'won', attrs:{feed:'opp'}, tone:'positive'}],
    ptag:[{label:'Scrum', title:'Who came away with it is suggested from Track', key:'scrum', row:'minor', at:2, confirm:'setPiece'}],
    players:'offered'},
  kick: {name:'Kick from Hand', section:'setpiece', tone:'neutral',
    outcomes:[...KICK_OUTCOMES.map(o => ({key:o.key as string, name:o.name, tone:'positive' as Tone})), {key:'none', name:'No Advantage', tone:'negative'}],
    attrs:[
      {key:'by', role:'side', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true},
      {key:'kind', name:'Kick', options:[['box','Box'],['contestable','Contestable'],['touch','To touch'],['grubber','Grubber'],['chip','Chip'],['long','Long / territorial'],['other','Other']]},
    ],
    // Live, a kick opens the outcome prompt rather than asking up front.
    quick:[{label:'Kick from Hand', tone:'neutral', action:'startKick'}],
    ptag:[{label:'Kick', title:'A kick from hand by the side with the ball', key:'kick', row:'main', at:7, side:'withBall'}],
    locate:{steps:['pos', 'end'], when:{by:{not:'opp'}}}, players:'on'},

  // Puts the ball live (track.ts), so Pass 1 doesn't need an L for it.
  kickOff: {name:'Kick-off', section:'setpiece', tone:'neutral', outcomes:[],
    attrs:[{key:'by', role:'side', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true}],
    quick:[{label:'Our Kick-off', attrs:{by:'us'}, tone:'neutral'}, {label:'Their Kick-off', attrs:{by:'opp'}, tone:'neutral'}],
    locate:{steps:['end']}},

  // Restarts that aren't a kick-off: from the 22 or the goal line.
  dropOut: {name:'Drop-out', section:'setpiece', tone:'neutral', outcomes:[],
    attrs:[
      {key:'by', role:'side', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true},
      {key:'kind', name:'From', options:[['22','22'],['goalLine','Goal line']]},
    ],
    quick:[{label:'Our Drop-out', attrs:{by:'us'}, tone:'neutral'}, {label:'Their Drop-out', attrs:{by:'opp'}, tone:'neutral'}],
    locate:{steps:['end']}},

  // Scoring
  // An attempt at goal, made or missed: made automatically for each of our
  // tries (the conversion) and each penalty we go for goal with, and placed
  // in the locations pass. Made adds the points (measure.ts).
  // An attempt; Made scores 3 for whoever kicked it.
  dropGoal: {name:'Drop goal', section:'scoring', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    attrs:[{key:'side', role:'side', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true}],
    ptag:[{label:'Drop goal', title:'A drop-goal attempt by the side with the ball: made or missed in Review', key:'dropGoal', row:'minor', at:6, side:'withBall'}]},
  goalKick: {name:'Goal kick', section:'scoring', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    attrs:[
      {key:'kind', name:'Kind', options:[['conversion','Conversion'],['penalty','Penalty']]},
      {key:'side', role:'side', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true},
    ],
    locate:{steps:['pos', 'result']}},
  ourTry: {name:'Try — team (5)', btn:'Try (5)', whose:'us', section:'scoring', tone:'positive', outcomes:[], attrs:[],
    ptag:[{label:'Try', title:'A try by the side with the ball', key:'try', row:'minor', at:3, theirs:'oppTry'}],
    players:'offered'},
  ourConv: {name:'Conversion — team (2)', btn:'Conversion (2)', whose:'us', section:'scoring', tone:'positive', outcomes:[], attrs:[],
    ptag:[{label:'Conv ✓', title:'A successful conversion, by the side that scored', key:'conversion', row:'minor', at:4, theirs:'oppConv'}]},
  ourPen: {name:'Penalty goal — team (3)', btn:'Penalty (3)', whose:'us', section:'scoring', tone:'positive', outcomes:[], attrs:[],
    ptag:[{label:'Pen goal ✓', title:'A successful penalty goal', key:'penGoal', row:'minor', at:5, theirs:'oppPen'}]},
  oppTry: {name:'Try — opposition (5)', btn:'Try (5)', whose:'opp', section:'scoring', tone:'negative', outcomes:[], attrs:[]},
  oppConv: {name:'Conversion — opposition (2)', btn:'Conversion (2)', whose:'opp', section:'scoring', tone:'negative', outcomes:[], attrs:[]},
  oppPen: {name:'Penalty goal — opposition (3)', btn:'Penalty (3)', whose:'opp', section:'scoring', tone:'negative', outcomes:[], attrs:[]},

  // The referee's arm out: advantage to the side not offending, from here
  // until it's over or play comes back. Marks the start only; no stat
  // counts it yet.
  advantage: {name:'Advantage', section:'other', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'To', options:OURS_THEIRS, bare:true}],
    ptag:[{label:'Advantage', title:'The referee signals advantage: to the side with the ball (change it in Review)', key:'advantage', row:'main', at:11, side:'withBall'}]},
  // A moment to come back to: to review until it's marked done (or
  // changed into what it was). No stat counts it.
  flag: {name:'Follow up', section:'other', tone:'neutral', outcomes:[{key:'done', name:'Done', tone:'positive'}], attrs:[],
    ptag:[{label:'⚑ Follow up', title:'Something to come back to: it stays to review until marked Done (or changed into what it was) in Review', key:'followUp', row:'main', at:12}]},
} satisfies Record<string, Def>;

export type EventType = keyof typeof DEFS;

export const CATALOGUE: Record<EventType, Def> = DEFS;
export const EVENT_TYPES = Object.keys(DEFS) as EventType[];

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
/** Rucks (pass 5) times a ruck on this event. */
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
  entry22:{type:'entry22Carry'},
  lineoutWon:{type:'lineout', outcome:'won'}, lineoutLost:{type:'lineout', outcome:'lost'},
  scrumWon:{type:'scrum', outcome:'won', attrs:{feed:'us'}}, scrumLost:{type:'scrum', outcome:'lost', attrs:{feed:'us'}},
  scrumAgainstHead:{type:'scrum', outcome:'won', attrs:{feed:'opp'}},
};

export const hasOutcomes = (t: EventType) => def(t).outcomes.length > 0;
/** Phase 2 still to do: a type that takes an outcome, without one. */
export const needsReview = (e: TagEvent) => hasOutcomes(e.type) && !e.outcome;

/** The details an event is still being asked for: required ones that
    apply with its outcome (why a lineout was lost), and any it `needs`
    (whose penalty), not yet answered. */
export const openQuestions = (e: TagEvent) => liveAttrs(e).filter(a => (a.required || e.needs?.includes(a.key)) && !e.attrs?.[a.key]);
/** Anything Review still wants: the outcome, or a question it raised. */
export const needsInfo = (e: TagEvent) => needsReview(e) || openQuestions(e).length > 0;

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
const SHORT: Partial<Record<string, string>> = {kick: 'Kick', entry22Carry: '22m Entry', oppEntry22: '22m Entry', oppTackleAttempt: 'Tackle'};
export function shortName(e: TagEvent): string {
  const base = SHORT[e.type] ?? def(e.type).name.replace(/^(Team|Opposition|Opp) /, '').replace(/ — .*$/, '');
  const o = outcomeDef(e);
  if(e.type === 'tackle') return o ? 'Tackle '+o.name : 'Tackle';
  const title = (t: string) => t.replace(/\b[a-z]/g, c => c.toUpperCase());
  return title(base+(o && e.type !== 'flag' ? ' '+o.name : ''));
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
    const v = e.attrs?.[a.key];
    const opt = v ? a.options.find(x => x[0] === v) : undefined;
    if(opt) label += ' · '+(a.bare ? opt[1].toLowerCase() : a.options === OURS_THEIRS ? a.name+' '+opt[1].toLowerCase() : opt[1]);
  };
  // A set piece's throw or feed first, as Review asks it: who came away
  // with it reads against it.
  const attrs = liveAttrs(e), putIn = attrs.find(a => a.key === d.putIn);
  if(putIn) detail(putIn);
  if(o) label += ' · '+o.name;
  else if(hasOutcomes(e.type)) label += ' · to review';
  for(const a of attrs) if(a !== putIn) detail(a);
  const m = measureLabel(e);
  if(m) label += ' · '+m;
  // Pass 6: shirt numbers (names are added where the squad is to hand).
  if(e.players?.length) label += ' · '+e.players.map(p => '#'+p.num).join(', ');
  return label;
}

export const kickOutcomeKey = (k: string): k is KickOutcomeKey => KICK_OUTCOMES.some(o => o.key === k);
