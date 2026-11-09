/* Football's event types (src/catalogue.ts says what each field means).
   Keys are stored in files: add freely, never rename. Lean to start: what
   a coach tags in open play, the restarts, the scores and discipline. */

import { US_THEM, type Def, type Section } from '../../../sport-sdk/data';

const SIDE = (name: string) => ({key: 'side', role: 'side' as const, name, options: US_THEM, assumed: true, bare: true});
// A restart's taker: unknown while the ball is dead, so asked (Confirm, Details).
const TAKER = {key: 'side', role: 'side' as const, name: 'Taken by', options: US_THEM, bare: true};

export const DEFS = {
  // ---- Open play: Tag's big buttons (isOpenPlay)
  pass: {name: 'Pass', section: 'attack', tone: 'neutral',
    outcomes: [{key: 'complete', name: 'Complete', tone: 'positive'}, {key: 'incomplete', name: 'Incomplete', tone: 'negative'}],
    attrs: [SIDE('By')],
    ptag: [{label: 'Pass', title: 'A pass by the side with the ball', key: 'pass', at: 1, pad: 9, side: 'withBall'}],
    players: 'offered'},
  shot: {name: 'Shot', section: 'attack', tone: 'neutral',
    outcomes: [{key: 'onTarget', name: 'On target', tone: 'positive'}, {key: 'offTarget', name: 'Off target', tone: 'negative'}, {key: 'blocked', name: 'Blocked', tone: 'negative'}],
    attrs: [SIDE('By')],
    ptag: [{label: 'Shot', title: 'A shot by the side with the ball (a goal is tagged as a goal too)', key: 'shot', at: 2, pad: 4, side: 'withBall'}],
    locate: {steps: ['pos']}, players: 'on'},
  cross: {name: 'Cross', section: 'attack', tone: 'neutral',
    outcomes: [{key: 'complete', name: 'Found a team-mate', tone: 'positive'}, {key: 'incomplete', name: 'Cleared or lost', tone: 'negative'}],
    attrs: [SIDE('By')],
    ptag: [{label: 'Cross', title: 'A cross by the side with the ball', key: 'cross', at: 3, side: 'withBall'}],
    players: 'offered'},
  dribble: {name: 'Dribble', section: 'attack', tone: 'neutral',
    outcomes: [{key: 'beat', name: 'Beat a player', tone: 'positive'}, {key: 'lost', name: 'Lost it', tone: 'negative'}],
    attrs: [SIDE('By')],
    ptag: [{label: 'Dribble', title: 'A take-on by the side with the ball', key: 'dribble', at: 4, side: 'withBall'}],
    players: 'offered'},
  tackle: {name: 'Tackle', section: 'defence', tone: 'neutral',
    outcomes: [{key: 'won', name: 'Won the ball', tone: 'positive'}, {key: 'lost', name: 'Beaten', tone: 'negative'}],
    attrs: [SIDE('By')],
    ptag: [{label: 'Tackle', title: 'A tackle by the side without the ball', key: 'tackle', at: 5, pad: 5, side: 'withoutBall'}],
    players: 'offered'},
  interception: {name: 'Interception', section: 'defence', tone: 'positive', outcomes: [],
    attrs: [SIDE('By')],
    ptag: [{label: 'Interception', title: 'A pass cut out by the side without the ball', key: 'interception', at: 6, side: 'withoutBall'}],
    players: 'offered'},
  clearance: {name: 'Clearance', section: 'defence', tone: 'neutral', outcomes: [],
    attrs: [SIDE('By')],
    ptag: [{label: 'Clearance', title: 'A clearance by the side with the ball', key: 'clearance', at: 7, side: 'withBall'}]},
  save: {name: 'Save', section: 'defence', tone: 'positive', outcomes: [],
    attrs: [SIDE('By')],
    ptag: [{label: 'Save', title: 'A save by the side without the ball (its keeper)', key: 'save', at: 8, side: 'withoutBall'}],
    players: 'offered'},
  advantage: {name: 'Advantage', section: 'other', tone: 'neutral', outcomes: [], advantage: true,
    attrs: [{key: 'side', role: 'side', name: 'To', options: US_THEM, bare: true}],
    ptag: [{label: 'Advantage', title: 'The referee signals advantage: to the side with the ball (change it in Details)', key: 'advantage', at: 9, side: 'withBall'}]},
  // A moment to come back to: to review until it's marked done. No stat counts it.
  flag: {name: 'Follow up', section: 'other', tone: 'neutral', outcomes: [{key: 'done', name: 'Done', tone: 'positive'}], attrs: [],
    ptag: [{label: '⚑ Follow up', title: 'Something to come back to: it stays to review until marked Done (or changed into what it was) in Details', key: 'followUp', at: 10}]},

  // ---- Discipline: the whistle (on Trace, F and O while live stop play with their reason)
  foul: {name: 'Foul', section: 'discipline', tone: 'negative', outcomes: [], deadBall: true,
    attrs: [{...SIDE('Committed by'), assumed: false}],
    ptag: [{label: 'Foul', title: 'A foul: by the side without the ball, unless changed', key: 'foul', at: 11, side: 'withoutBall', whistle: 'foul'}],
    players: 'offered'},
  offside: {name: 'Offside', section: 'discipline', tone: 'negative', outcomes: [], deadBall: true,
    attrs: [SIDE('By')],
    ptag: [{label: 'Offside', title: 'Offside, against the side with the ball', key: 'offside', at: 12, side: 'withBall', whistle: 'offside'}]},
  card: {name: 'Card', section: 'discipline', tone: 'negative', deadBall: true,
    outcomes: [{key: 'yellow', name: 'Yellow', tone: 'negative'}, {key: 'red', name: 'Red', tone: 'negative'}],
    attrs: [{key: 'side', role: 'side', name: 'Shown to', options: US_THEM, bare: true}],
    ptag: [{label: 'Card', title: 'A card: whose is answered in Details', key: 'card', at: 13, ask: 'side'}],
    players: 'on'},

  // ---- Restarts: each restarts play (Trace), taken by whoever it says
  // Comes of the ball being dead (a half's start, a goal): behind More… on Tag, not open play.
  kickOff: {name: 'Kick-off', section: 'setpiece', tone: 'neutral', outcomes: [], startsPlay: true, deadBall: true,
    attrs: [{...TAKER, assumed: true}],
    ptag: [{label: 'Kick-off', title: 'A kick-off: the ball goes live', key: 'kickOff', at: 14, side: 'withBall'}]},
  throwIn: {name: 'Throw-in', section: 'setpiece', tone: 'neutral', outcomes: [], restarts: 'throwIn',
    attrs: [TAKER],
    ptag: [{label: 'Throw-in', title: 'Live: the ball goes out for a throw-in. Dead: the throw-in, whose asked in Confirm or Details', key: 'throwIn', at: 15, ask: 'side', whistle: 'throwIn'}],
    ask: {confirm: ['side']}},
  corner: {name: 'Corner', section: 'setpiece', tone: 'neutral', outcomes: [], restarts: 'corner',
    attrs: [TAKER],
    ptag: [{label: 'Corner', title: 'Live: the ball goes out for a corner. Dead: the corner, whose asked in Confirm or Details', key: 'corner', at: 16, ask: 'side', whistle: 'corner'}],
    ask: {confirm: ['side']}},
  goalKick: {name: 'Goal kick', section: 'setpiece', tone: 'neutral', outcomes: [], restarts: 'goalKick',
    attrs: [TAKER],
    ptag: [{label: 'Goal kick', title: 'Live: the ball goes out for a goal kick. Dead: the goal kick, whose asked in Confirm or Details', key: 'goalKick', at: 17, ask: 'side', whistle: 'goalKick'}],
    ask: {confirm: ['side']}},
  freeKick: {name: 'Free kick', section: 'setpiece', tone: 'neutral', outcomes: [], restarts: 'freeKick',
    attrs: [TAKER],
    ptag: [{label: 'Free kick', title: 'A free kick, whose asked in Confirm or Details', key: 'freeKick', at: 18, ask: 'side'}],
    locate: {steps: ['pos']}, ask: {confirm: ['side']}},
  // A goal from one is tagged as a goal too: only goals score.
  penalty: {name: 'Penalty kick', section: 'setpiece', tone: 'neutral', restarts: 'penalty',
    outcomes: [{key: 'scored', name: 'Scored', tone: 'positive'}, {key: 'saved', name: 'Saved', tone: 'negative'}, {key: 'missed', name: 'Missed', tone: 'negative'}],
    attrs: [TAKER],
    ptag: [{label: 'Penalty kick', title: 'A penalty kick, whose asked in Confirm or Details', key: 'penalty', at: 19, ask: 'side'}],
    players: 'on', ask: {confirm: ['side', 'outcome']}},

  // ---- Scoring
  goal: {name: 'Goal', section: 'scoring', tone: 'neutral', outcomes: [], stops: true,
    attrs: [{key: 'side', role: 'side', name: 'Scored by', options: US_THEM, assumed: true, bare: true}],
    quick: [{label: 'Goal', attrs: {side: 'us'}, tone: 'positive'}, {label: 'Goal', attrs: {side: 'opp'}, tone: 'negative'}],
    ptag: [{label: 'Goal', title: 'A goal by the side with the ball', key: 'goal', at: 20, side: 'withBall'}],
    players: 'always', ask: {confirm: ['side']}},
} satisfies Record<string, Def>;

export type SoccerType = keyof typeof DEFS;

export const SECTION_NAMES: Record<Section, string> = {attack: 'Attack', defence: 'Defence', setpiece: 'Restarts', discipline: 'Discipline', scoring: 'Scoring', other: 'Other'};

/* No older files of football's yet. */
export const LEGACY: Record<string, {type: SoccerType; outcome?: string; attrs?: Record<string, string>}> = {};

/* Located types whose distances are measured: none yet. */
export const MEASURED: SoccerType[] = [];
