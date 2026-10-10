/* ---------------------------------------------------------------
   EVENT CATALOGUE
   Every event type, once: its outcomes (Phase 2 fills these in when they
   weren't tapped live), its details, and the one-tap buttons Quick mode
   shows. The tag buttons, the review editor, labels, the sanitiser and
   the timeline rows are all built from this table, so a new type or
   detail is an edit here and nowhere else — except stats.ts, which picks
   out the numbers it needs by key. Keep existing keys: match files store
   them.
---------------------------------------------------------------- */

import type { KickOutcomeKey, TagEvent } from './types';
import { KICK_OUTCOMES } from './constants';

export type Tone = 'positive' | 'negative' | 'neutral';
export type Section = 'defence' | 'attack' | 'setpiece' | 'scoring' | 'other';

export interface OutcomeDef { key: string; name: string; tone: Tone }
export interface AttrDef {
  key: string; name: string;
  options: [string, string][];
  /** Shown only with these outcomes. */
  when?: string[];
  /** In labels, the option on its own ("Kick-off · ours"). */
  bare?: boolean;
  /** Read as the first option when not set — e.g. a lineout is ours
      unless someone says it was their throw. */
  assumed?: boolean;
}
/** A one-tap button in Quick mode: the type with its outcome (and any
    details) already chosen. */
export interface QuickDef { label: string; outcome?: string; attrs?: Record<string, string>; tone: Tone; action?: string }

interface Def {
  name: string;      // the type on its own: log labels, Detailed buttons
  btn?: string;      // a shorter button label, where the card says the rest
  section: Section;
  tone: Tone;        // when there's no outcome to colour it
  outcomes: OutcomeDef[];
  attrs: AttrDef[];
  quick?: QuickDef[];
}

const WON_LOST: OutcomeDef[] = [{key:'won', name:'Won', tone:'positive'}, {key:'lost', name:'Lost', tone:'negative'}];
const OURS_THEIRS: [string, string][] = [['us','Ours'], ['opp','Theirs']];
const CONCEDED: [string, string][] = [['us','Conceded by us'], ['opp','Conceded by them']];

const DEFS = {
  // Defence
  tackle: {name:'Tackle', section:'defence', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    // Ours unless said otherwise; the extension's Tag pane works it out
    // from possession (the side without the ball tackles).
    attrs:[
      {key:'side', name:'Tackle by', options:[['us','by us'],['opp','by them']], assumed:true, bare:true},
      {key:'dominant', name:'Dominant', options:[['yes','Yes'],['no','No']]},
      // Rucks (pass 5) are timed on the tackle before them (`dur`); this
      // says none followed.
      {key:'ruck', name:'Ruck', options:[['none','No ruck']]},
    ],
    quick:[{label:'Tackle Made', outcome:'made', tone:'positive'}, {label:'Tackle Missed', outcome:'missed', tone:'negative'}]},
  oppCarry: {name:'Opposition Carry', section:'defence', tone:'neutral',
    outcomes:[{key:'gainline', name:'Gainline Conceded', tone:'negative'}, {key:'noGainline', name:'No Gainline', tone:'positive'}, {key:'lineBreak', name:'Line Break', tone:'negative'}],
    attrs:[],
    quick:[{label:'Gainline Conceded', outcome:'gainline', tone:'negative'}, {label:'No Gainline', outcome:'noGainline', tone:'positive'}]},
  oppLineBreak: {name:'Opp Line Break', section:'defence', tone:'negative', outcomes:[], attrs:[]},
  oppEntry22: {name:'Opp 22m Entry', section:'defence', tone:'negative', outcomes:[], attrs:[]},
  oppPass: {name:'Opposition Pass', section:'defence', tone:'neutral', outcomes:[], attrs:[]},
  turnover: {name:'Turnover', section:'defence', tone:'neutral',
    outcomes:WON_LOST,
    attrs:[{key:'how', name:'How', options:[['jackal','Jackal'],['ruck','Ruck'],['maul','Maul'],['tackle','In the tackle'],['interception','Interception'],['kick','Kick'],['other','Other']]}],
    quick:[{label:'Turnover Won', outcome:'won', tone:'positive'}, {label:'Turnover Lost', outcome:'lost', tone:'negative'}]},
  // Conceded by us unless said otherwise. Track's stoppages make these for
  // either side, with the option the other side took.
  penalty: {name:'Penalty', btn:'Penalty Conceded', section:'defence', tone:'negative', outcomes:[],
    attrs:[
      {key:'side', name:'Conceded by', options:CONCEDED, assumed:true, bare:true},
      {key:'reason', name:'Reason', options:[['offside','Offside'],['handsInRuck','Hands in ruck'],['notReleasing','Not releasing'],
        ['notRolling','Not rolling away'],['highTackle','High tackle'],['scrum','Scrum'],['lineout','Lineout'],['obstruction','Obstruction'],['other','Other']]},
      // Missed: the ball stayed in play after the kick, as after a tap.
      {key:'option', name:'Taken as', options:[['shot','Shot at goal'],['tap','Tap'],['kick','Kick to touch'],['scrum','Scrum'],
        ['shotMissed','Goal (missed)'],['kickMissed','Touch (missed)']]},
    ]},
  freeKick: {name:'Free Kick', btn:'Free Kick Conceded', section:'defence', tone:'negative', outcomes:[],
    attrs:[
      {key:'side', name:'Conceded by', options:CONCEDED, assumed:true, bare:true},
      {key:'option', name:'Taken as', options:[['tap','Tap'],['kick','Kick to touch'],['scrum','Scrum'],['kickMissed','Touch (missed)']]},
    ]},

  // Attack
  carry: {name:'Carry', section:'attack', tone:'neutral',
    outcomes:[{key:'gainline', name:'Gainline', tone:'positive'}, {key:'noGainline', name:'No Gainline', tone:'negative'}, {key:'lineBreak', name:'Line Break', tone:'positive'}],
    attrs:[],
    quick:[{label:'Gainline Made', outcome:'gainline', tone:'positive'}, {label:'No Gainline', outcome:'noGainline', tone:'negative'}]},
  lineBreak: {name:'Line Break', section:'attack', tone:'positive', outcomes:[], attrs:[]},
  handlingError: {name:'Handling Error', section:'attack', tone:'negative', outcomes:[],
    attrs:[
      {key:'side', name:'By', options:[['us','by us'],['opp','by them']], assumed:true, bare:true},
      {key:'kind', name:'Kind', options:[['knockOn','Knock-on'],['forwardPass','Forward pass'],['other','Other']]},
    ]},
  entry22Carry: {name:'22m Entry — Carry', section:'attack', tone:'neutral', outcomes:[], attrs:[]},
  ourPass: {name:'Team Pass', section:'attack', tone:'neutral', outcomes:[], attrs:[]},
  oppTackleAttempt: {name:'Opp Tackle Attempt', section:'attack', tone:'neutral', outcomes:[], attrs:[]},
  // Whose ball: the side with it (Tag works it out from possession).
  maul: {name:'Maul', section:'attack', tone:'neutral', outcomes:[],
    attrs:[{key:'side', name:'Ball', options:OURS_THEIRS, assumed:true}]},
  // From older builds, which tagged rucks (R) and timed them in Rucks.
  // Rucks are now timed on the tackle before them.
  ruck: {name:'Ruck', section:'attack', tone:'neutral', outcomes:[],
    attrs:[{key:'side', name:'Ball', options:OURS_THEIRS, assumed:true}]},

  // Set piece & kicking
  lineout: {name:'Lineout', section:'setpiece', tone:'neutral',
    outcomes:WON_LOST,
    attrs:[
      {key:'throw', name:'Throw', options:OURS_THEIRS, assumed:true},
      {key:'zone', name:'Zone', options:[['front','Front'],['middle','Middle'],['back','Back']]},
      {key:'lostHow', name:'Lost to', options:[['notStraight','Not straight'],['stolen','Stolen'],['knockOn','Knock-on'],['penalty','Penalty'],['other','Other']], when:['lost']},
    ],
    // Won includes steals on their throw, as it always has.
    quick:[{label:'Lineout Won', outcome:'won', tone:'positive'}, {label:'Lineout Lost', outcome:'lost', tone:'negative'}]},
  // Not completed: reset, collapsed, or a penalty or free kick at the
  // scrum. Left out of scrum %.
  scrum: {name:'Scrum', section:'setpiece', tone:'neutral',
    outcomes:[...WON_LOST, {key:'notCompleted', name:'Not completed', tone:'neutral'}],
    attrs:[
      {key:'feed', name:'Feed', options:OURS_THEIRS, assumed:true},
      {key:'penalty', name:'Penalty', options:[['for','For us'],['against','Against us']]},
    ],
    quick:[{label:'Scrum Won', outcome:'won', attrs:{feed:'us'}, tone:'positive'}, {label:'Scrum Lost', outcome:'lost', attrs:{feed:'us'}, tone:'negative'},
      {label:'Won Against Head', outcome:'won', attrs:{feed:'opp'}, tone:'positive'}]},
  kick: {name:'Kick from Hand', section:'setpiece', tone:'neutral',
    outcomes:[...KICK_OUTCOMES.map(o => ({key:o.key as string, name:o.name, tone:'positive' as Tone})), {key:'none', name:'No Advantage', tone:'negative'}],
    attrs:[
      {key:'by', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true},
      {key:'kind', name:'Kick', options:[['box','Box'],['contestable','Contestable'],['touch','To touch'],['grubber','Grubber'],['chip','Chip'],['long','Long / territorial'],['other','Other']]},
    ],
    // Live, a kick opens the outcome prompt rather than asking up front.
    quick:[{label:'Kick from Hand', tone:'neutral', action:'startKick'}]},

  // Puts the ball live (track.ts), so Pass 1 doesn't need an L for it.
  kickOff: {name:'Kick-off', section:'setpiece', tone:'neutral', outcomes:[],
    attrs:[{key:'by', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true}],
    quick:[{label:'Our Kick-off', attrs:{by:'us'}, tone:'neutral'}, {label:'Their Kick-off', attrs:{by:'opp'}, tone:'neutral'}]},

  // Restarts that aren't a kick-off: from the 22 or the goal line.
  dropOut: {name:'Drop-out', section:'setpiece', tone:'neutral', outcomes:[],
    attrs:[
      {key:'by', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true},
      {key:'kind', name:'From', options:[['22','22'],['goalLine','Goal line']]},
    ],
    quick:[{label:'Our Drop-out', attrs:{by:'us'}, tone:'neutral'}, {label:'Their Drop-out', attrs:{by:'opp'}, tone:'neutral'}]},

  // Scoring
  // An attempt at goal, made or missed: made automatically for each of our
  // tries (the conversion) and each penalty we go for goal with, and placed
  // in the locations pass. Made adds the points (measure.ts).
  // An attempt; Made scores 3 for whoever kicked it.
  dropGoal: {name:'Drop goal', section:'scoring', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    attrs:[{key:'side', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true}]},
  goalKick: {name:'Goal kick', section:'scoring', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    attrs:[
      {key:'kind', name:'Kind', options:[['conversion','Conversion'],['penalty','Penalty']]},
      {key:'side', name:'Kicked by', options:OURS_THEIRS, assumed:true, bare:true},
    ]},
  ourTry: {name:'Try — team (5)', btn:'Try (5)', section:'scoring', tone:'positive', outcomes:[], attrs:[]},
  ourConv: {name:'Conversion — team (2)', btn:'Conversion (2)', section:'scoring', tone:'positive', outcomes:[], attrs:[]},
  ourPen: {name:'Penalty goal — team (3)', btn:'Penalty (3)', section:'scoring', tone:'positive', outcomes:[], attrs:[]},
  oppTry: {name:'Try — opposition (5)', btn:'Try (5)', section:'scoring', tone:'negative', outcomes:[], attrs:[]},
  oppConv: {name:'Conversion — opposition (2)', btn:'Conversion (2)', section:'scoring', tone:'negative', outcomes:[], attrs:[]},
  oppPen: {name:'Penalty goal — opposition (3)', btn:'Penalty (3)', section:'scoring', tone:'negative', outcomes:[], attrs:[]},

  // The referee's arm out: advantage to the side not offending, from here
  // until it's over or play comes back. Marks the start only; no stat
  // counts it yet.
  advantage: {name:'Advantage', section:'other', tone:'neutral', outcomes:[],
    attrs:[{key:'side', name:'To', options:OURS_THEIRS, bare:true}]},
  // A moment to come back to: to review until it's marked done (or
  // changed into what it was). No stat counts it.
  flag: {name:'Follow up', section:'other', tone:'neutral', outcomes:[{key:'done', name:'Done', tone:'positive'}], attrs:[]},
} satisfies Record<string, Def>;

export type EventType = keyof typeof DEFS;

export const CATALOGUE: Record<EventType, Def> = DEFS;
export const EVENT_TYPES = Object.keys(DEFS) as EventType[];

export const isEventType = (t: unknown): t is EventType => typeof t === 'string' && Object.hasOwn(DEFS, t);
export const def = (t: EventType): Def => CATALOGUE[t];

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

/** The details an event is still being asked for: ones that come with its
    outcome (why a lineout was lost) and haven't been answered. */
export const openQuestions = (e: TagEvent) => liveAttrs(e).filter(a => (a.when || e.needs?.includes(a.key)) && !e.attrs?.[a.key]);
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
  if(/^opp[A-Z]/.test(e.type)) return 'opp';
  if(/^our[A-Z]/.test(e.type) || e.type === 'carry' || e.type === 'lineBreak' || e.type === 'entry22Carry') return 'us';
  if(e.type === 'turnover' || e.type === 'lineout' || e.type === 'scrum') return e.outcome === 'won' ? 'us' : e.outcome === 'lost' ? 'opp' : undefined;
  const v = attrOf(e, 'side') ?? attrOf(e, 'by');
  return v === 'us' || v === 'opp' ? v : undefined;
}

/** A detail's display name, e.g. ('lineout', 'zone', 'front') → 'Front'. */
export const optionName = (t: EventType, key: string, v: string) =>
  def(t).attrs.find(a => a.key === key)?.options.find(o => o[0] === v)?.[1] ?? v;

/** The details that apply with the event's current outcome. */
export const liveAttrs = (e: TagEvent) => def(e.type).attrs.filter(a => !a.when || (!!e.outcome && a.when.includes(e.outcome)));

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
  if(o) label += ' · '+o.name;
  else if(hasOutcomes(e.type)) label += ' · to review';
  for(const a of liveAttrs(e)){
    const v = e.attrs?.[a.key];
    const opt = v ? a.options.find(x => x[0] === v) : undefined;
    if(opt) label += ' · '+(a.bare ? opt[1].toLowerCase() : a.options === OURS_THEIRS ? a.name+' '+opt[1].toLowerCase() : opt[1]);
  }
  const m = measureLabel(e);
  if(m) label += ' · '+m;
  // Pass 6: shirt numbers (names are added where the squad is to hand).
  if(e.players?.length) label += ' · '+e.players.map(p => '#'+p.num).join(', ');
  return label;
}

export const kickOutcomeKey = (k: string): k is KickOutcomeKey => KICK_OUTCOMES.some(o => o.key === k);
