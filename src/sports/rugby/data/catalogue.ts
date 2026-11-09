/* Rugby union's events: every type, its outcomes, details, buttons and
   which pass takes it (see catalogue.ts for what each field means). The
   machinery that reads these is sport-neutral and lives in catalogue.ts;
   this is rugby's data for it, reached through sport() (sports/index.ts).
   Keep existing keys: match files store them. */

import type { AttrDef, Def, OutcomeDef, Section, Tone, When, WinnerDef } from '../../../sport-sdk/data';
import { US_THEM } from '../../../sport-sdk/data';
import { KICK_OUTCOMES } from './kicks';

const WON_LOST: OutcomeDef[] = [{key:'won', name:'Won', tone:'positive'}, {key:'lost', name:'Lost', tone:'negative'}];
/* A set piece's outcome is who came away with the ball, whoever put it
   in. The keys stay won / lost, as files store them. */
const BALL_TO: OutcomeDef[] = [{key:'won', name:'Us', tone:'positive'}, {key:'lost', name:'Them', tone:'negative'}];
const BALL_WON: WinnerDef = {us:'won', opp:'lost'};
/* A penalty or free kick at a set piece, to whoever won the ball (its
   outcome): a toggle, read with who won. It makes a linked penalty or
   free-kick event, conceded by the other side (tagging.ts setPieceAward).
   Older files' scrum `penalty` (for / against) read as it (sanitize.ts). */
const AWARD: AttrDef = {key:'award', name:'Awarded', options:[['penalty','Penalty'],['freeKick','Free kick']], optional:true,
  role:'award', chips:{penalty:'PK', freeKick:'FK'}};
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

export const DEFS = {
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
    timed:{when:{outcome:{not:'missed'}}, name:'Ruck', none:{key:'ruck', value:'none'}}, players:'offered'},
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
    players:'offered',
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
    locate:{steps:['pos', 'option']}, players:'on'},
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
    players:'offered'},
  lineBreak: {name:'Line Break', whose:'us', section:'attack', tone:'positive', outcomes:[], attrs:[], players:'offered'},
  handlingError: {name:'Handling Error', section:'attack', tone:'negative', outcomes:[],
    attrs:[
      {key:'side', role:'side', name:'By', options:US_THEM, assumed:true, bare:true},
      {key:'kind', name:'Kind', options:[['knockOn','Knock-on'],['forwardPass','Forward pass'],['other','Other']]},
      OFFENCE_AT,
    ],
    ptag:[{label:'Handling error', title:'A knock-on or forward pass by the side with the ball that play went on from (advantage, or regathered): which, in Review. One that stopped play is Trace\'s dead ball', key:'handlingError', at:8, side:'withBall', whistle:'handling'}],
    players:'offered',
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
  oppTackleAttempt: {name:'Opp Tackle Attempt', short:'Tackle', whose:'opp', section:'attack', tone:'neutral', outcomes:[], attrs:[]},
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
  kick: {name:'Kick from Hand', short:'Kick', section:'setpiece', tone:'neutral',
    // Its good results go together (a 22m entry that kept the ball); No Advantage is on its own.
    outcomes:[...KICK_OUTCOMES.map(o => ({key:o.key as string, name:o.name, tone:'positive' as Tone, multi:true})), {key:'none', name:'No Advantage', tone:'negative'}],
    attrs:[
      {key:'by', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true},
      {key:'kind', name:'Kick', options:[['box','Box'],['contestable','Contestable'],['touch','To touch'],['grubber','Grubber'],['chip','Chip'],['long','Long / territorial'],['other','Other']]},
    ],
    // Live, a kick opens the outcome prompt rather than asking up front.
    quick:[{label:'Kick from Hand', tone:'neutral', action:'askOutcome'}],
    ptag:[{label:'Kick', title:'A kick from hand by the side with the ball (with the ball dead: a kick at goal or to touch, played in Tag)', key:'kick', at:5, pad:4, side:'withBall', deadBall:'mark'}],
    locate:{steps:['pos', 'end'], when:{by:{not:'opp'}}}, players:'offered'},

  // Puts the ball live (track.ts), so Trace doesn't need an L for it.
  kickOff: {name:'Kick-off', section:'setpiece', tone:'neutral', outcomes:[],
    attrs:[{key:'by', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true}],
    quick:[{label:'Our Kick-off', attrs:{by:'us'}, tone:'neutral'}, {label:'Their Kick-off', attrs:{by:'opp'}, tone:'neutral'}],
    locate:{steps:['end']}, startsPlay:true},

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
    ptag:[{label:'Drop goal', title:'A drop-goal attempt by the side with the ball: made or missed in Review', key:'dropGoal', at:19, side:'withBall'}],
    // Who scored: named in every workflow.
    players:'always'},
  goalKick: {name:'Goal kick', section:'scoring', tone:'neutral',
    outcomes:[{key:'made', name:'Made', tone:'positive'}, {key:'missed', name:'Missed', tone:'negative'}],
    attrs:[
      {key:'kind', name:'Kind', options:[['conversion','Conversion'],['penalty','Penalty']]},
      {key:'side', role:'side', name:'Kicked by', options:US_THEM, assumed:true, bare:true},
    ],
    locate:{steps:['pos', 'result']}, players:'always',
    // Ours (the rules make one per our try and penalty shot): Made scores our conversion or penalty goal.
    goal:{by:'kind', else:'conversion', makes:{conversion:{type:'conversion', outcome:'made', attrs:{side:'us'}}, penalty:{type:'ourPen'}}}},
  // By either side; scores 5. Older files' ourTry / oppTry read as one
  // (LEGACY).
  try: {name:'Try', section:'scoring', tone:'neutral', outcomes:[],
    attrs:[{key:'side', role:'side', name:'Scored by', options:US_THEM, assumed:true, bare:true}],
    // The web's scoring cards, one per side (Grid's side).
    quick:[{label:'Try (5)', attrs:{side:'us'}, tone:'positive'}, {label:'Try (5)', attrs:{side:'opp'}, tone:'negative'}],
    ptag:[{label:'Try', title:'A try by the side with the ball', key:'try', at:16, side:'withBall'}],
    stops:true,
    players:'always',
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
    locate:{steps:['pos']}, players:'always',
    ask:{confirm:['side', 'outcome', 'pos']},
    deadKick:true},
  ourPen: {name:'Penalty goal — team (3)', btn:'Penalty (3)', whose:'us', section:'scoring', tone:'positive', outcomes:[], attrs:[], deadBall:true,
    ptag:[{label:'Pen goal ✓', title:'A successful penalty goal', key:'penGoal', at:18, theirs:'oppPen'}], players:'always'},
  oppPen: {name:'Penalty goal — opposition (3)', btn:'Penalty (3)', whose:'opp', section:'scoring', tone:'negative', outcomes:[], attrs:[]},

  // The referee's arm out: advantage to the side not offending, from here
  // until it's over or play comes back. Marks the start only; no stat
  // counts it yet.
  advantage: {name:'Advantage', section:'other', tone:'neutral', outcomes:[], advantage:true,
    attrs:[{key:'side', role:'side', name:'To', options:US_THEM, bare:true}],
    ptag:[{label:'Advantage', title:'The referee signals advantage: to the side with the ball (change it in Review)', key:'advantage', at:9, side:'withBall'}]},
  // A moment to come back to: to review until it's marked done (or
  // changed into what it was). No stat counts it.
  flag: {name:'Follow up', section:'other', tone:'neutral', outcomes:[{key:'done', name:'Done', tone:'positive'}], attrs:[],
    ptag:[{label:'⚑ Follow up', title:'Something to come back to: it stays to review until marked Done (or changed into what it was) in Review', key:'followUp', at:10}]},
} satisfies Record<string, Def>;

export type RugbyType = keyof typeof DEFS;

export const SECTION_NAMES: Record<Section, string> = {defence:'Defence', attack:'Attack', setpiece:'Set Piece & Kicking', scoring:'Scoring', other:'Other'};

/* Before v14 the outcome was part of the type. Read older files, autosaves
   and older devices on a shared match through this. Legacy lineouts carry
   no throw: "won" counted steals. Scrums were on our feed unless against
   the head. */
export const LEGACY: Record<string, {type: RugbyType; outcome?: string; attrs?: Record<string, string>}> = {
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

/* Pass 4 measurements. Map units are 10 to the metre both ways (try lines
   1000 apart, touchlines 700). Our attack is up, so going forward is y
   getting smaller. */
export const MEASURED: RugbyType[] = ['carry', 'kick'];
