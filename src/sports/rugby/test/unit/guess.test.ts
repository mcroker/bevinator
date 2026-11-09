/* Rugby's guessers (logic/guess.ts) on matches played against the
   simulated Veo: why a dead ball went dead, most likely first and with
   its reason; who puts in at a set piece and who wins it; a kick's result;
   a penalty's option. Each is pure: a guess changes nothing. */

import { describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { simVeo } from '../../../../../test/sim/veo';
import { log } from '../../../../tagging';
import { cueGuess, deadReasons, kickGuess, penaltyOptionGuess, setPieceGuess, stoppageGuess } from '../../logic/guess';
import type { TagEvent } from '../../../../types';

const HALVES = [{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}];
const deads = () => state.marks.filter(m => m.kind === 'ball' && m.value === 'dead');
const ev = (type: string) => state.events.filter(e => e.type === type);
const values = (d = deads()[0]) => deadReasons(d).map(x => x.value);

describe('why the ball went dead', () => {
  test.each([
    // How play restarted after a dead ball at 100, our ball: [the restart, the reasons first, the first's why].
    ['a click by them', (v: Sim) => v.at(110).click('oppHalf', 'opp'), ['handling', 'penalty', 'freeKick'], 'play went on, by the side without it'],
    ['a click by us', (v: Sim) => v.at(110).click('oppHalf', 'us'), ['penalty', 'freeKick'], 'play went on, by the side with the ball'],
    ['a kick with the ball dead', (v: Sim) => v.at(110).key('k'), ['penalty', 'freeKick'], 'a kick with the ball dead'],
    ['a restart kick', (v: Sim) => v.at(110).key('r'), ['penalty', 'try', 'madeDead'], 'a restart kick'],
  ])('%s', async (_name, restart, first, why) => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d');
    restart(v);
    expect(values().slice(0, first.length)).toEqual(first);
    expect(stoppageGuess(deads()[0])?.why).toBe(why);
  });

  test('nothing restarted yet: nothing guessed', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d');
    expect(deadReasons(deads()[0])).toEqual([]);
    expect(stoppageGuess(deads()[0])).toBeNull();
  });

  test('an offence tagged for the whistle comes first', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d');
    v.view('tag').at(101).key('F');
    expect(deadReasons(deads()[0])[0]).toEqual({value: 'freeKick', why: 'tagged for the whistle'});
  });

  // deadReasons puts an event that stops play (a try) first by its reason's
  // `event`, but rugby's Try reason names none (it would tag a try at the
  // whistle when answered), so a try never comes first: the in-goal
  // reasons for the restart kick in the 22 do.
  test.fails('Veo\'s try, suggested, before the restart\'s reasons', async () => {
    const v = await simVeo([...HALVES, {label: 'Try', seconds: 300}]);
    v.view('track').at(65).click('opp22', 'us').at(302).key('d').at(400).key('r');
    expect(deadReasons(deads()[0])[0]).toEqual({value: 'try', why: 'Veo\'s try (suggested)'});
  });

  test('in a 22: a scrum after it puts made dead in goal first', async () => {
    const v = await simVeo([...HALVES, {label: 'Scrum', seconds: 420}]);
    v.view('track').at(65).click('opp22', 'us').at(410).key('d');
    v.view('confirm').confirm('veo-sc-4200', ['attr:feed:us']);
    expect(deadReasons(deads()[0])[0]).toEqual({value: 'madeDead', why: 'a scrum in the 22: likely carried back and made dead in goal'});
    // Our feed, our ball at the whistle: the side with it.
    expect(values()).toContain('injury');
    expect(values()).not.toContain('handling');
  });

  test('a drop-out from the goal line says so anywhere; from the 22 rules it out', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d').at(120).key('r');
    log('dropOut', undefined, {by: 'opp', kind: 'goalLine'});
    expect(values().slice(0, 2)).toEqual(['madeDead', 'heldUp']);
    expect(deadReasons(deads()[0])[1].why).toBe('a restart kick from the goal line: likely taken in and held up');
    // In a 22, but the drop-out was from the 22: no in-goal reasons first.
    const w = await simVeo(HALVES);
    w.view('track').at(65).click('opp22', 'us').at(100).key('d').at(120).key('r');
    log('dropOut', undefined, {by: 'opp', kind: '22'});
    expect(values()[0]).toBe('penalty');
  });
});

describe('a set piece\'s put-in and winner', () => {
  test.each([
    // Our ball at the whistle, nothing else known: their throw, and they win it.
    ['without the ball at the whistle', () => {}, {team: 'opp', winner: 'opp'}, 'Thrown by theirs, without the ball at the whistle · won by them, who put it in'],
    // Our penalty at the whistle (they conceded): our throw.
    ['awarded the penalty', () => { log('penalty', undefined, {side: 'opp'}); }, {team: 'us', winner: 'us'}, 'Thrown by ours, awarded the penalty · won by us, who put it in'],
  ])('a lineout: %s', async (_n, tag, guess, why) => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100);
    tag();
    v.key('d').at(130).key('l');
    expect(setPieceGuess(ev('lineout')[0])).toEqual({...guess, why});
  });

  test('a scrum: the side that knocked on before the whistle doesn\'t feed', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'opp');
    v.view('tag').at(80).key('e');
    v.view('track').at(90).click('oppHalf', 'us').at(100).key('d');
    // Not the whistle's offence (a regathered kick, which tags nothing).
    v.why(deads()[0].id, 'regathered');
    v.at(110).key('s');
    // They knocked on (their ball at 80) though we had it at the whistle.
    expect(ev('handlingError')[0].attrs?.side).toBe('opp');
    expect(setPieceGuess(ev('scrum')[0])).toMatchObject({team: 'us', why: expect.stringContaining('the other side knocked on before the whistle')});
  });

  test('won by whoever has the ball next, within 15 s', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d').at(110).key('l').at(120).click('oppHalf', 'us');
    expect(setPieceGuess(ev('lineout')[0])).toMatchObject({team: 'opp', winner: 'us', why: expect.stringContaining('won by us, with the ball next')});
    // The throw as chosen says nothing more.
    const lo = ev('lineout')[0];
    lo.attrs = {throw: 'us'};
    expect(setPieceGuess(lo).why).toBe('won by us, with the ball next');
    expect(cueGuess(lo)).toEqual({outcome: 'won', attrs: {throw: 'opp'}});
  });

  test('a time no video can tell: nothing', async () => {
    await simVeo(HALVES);
    const e: TagEvent = {id: 'x', type: 'lineout', half: 1, time: ''};
    expect(setPieceGuess(e)).toEqual({});
    expect(cueGuess({...e, type: 'tackle'})).toBeNull();
  });
});

describe('a kick\'s result', () => {
  test.each([
    ['into their 22, ours', 'opp22', 'us', 'entry22'],
    ['ours still', 'oppHalf', 'us', 'ballRetained'],
    ['theirs, further up', 'opp22', 'opp', 'territorialGain'],
    ['theirs, back where it was', 'ourHalf', 'opp', 'none'],
  ] as const)('%s', async (_n, zone, poss, outcome) => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us').at(100).key('k').at(110).click(zone, poss);
    expect(kickGuess(ev('kick')[0])).toEqual({outcome});
  });

  test('nobody\'s ball next, or nothing within 25 s: no guess', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us').at(100).key('k').at(130).click('opp22', 'us');
    expect(kickGuess(ev('kick')[0])).toBeNull();
    expect(kickGuess({id: 'x', type: 'kick', half: 1, time: ''})).toBeNull();
  });
});

describe('a penalty\'s option', () => {
  test.each([
    ['a lineout after it: to touch', (v: Sim) => { v.at(120); state.marks.push({id: 'r1', kind: 'ball', value: 'live', how: 'throw', half: 1, t: 120, time: ''}); }, 'kick'],
    ['a scrum after it: a scrum', (v: Sim) => { v.at(120); state.marks.push({id: 'r1', kind: 'ball', value: 'live', how: 'feed', half: 1, t: 120, time: ''}); }, 'scrum'],
    ['a shot missed, play on', (v: Sim) => { v.at(120); state.marks.push({id: 'r1', kind: 'ball', value: 'live', how: 'playOn', half: 1, t: 120, time: ''}); }, 'shotMissed'],
    ['a kick missed touch', (v: Sim) => { v.at(120); state.marks.push({id: 'r1', kind: 'ball', value: 'live', how: 'missedTouch', half: 1, t: 120, time: ''}); }, 'kickMissed'],
    ['a click soon after: a tap', (v: Sim) => v.at(110).click('oppHalf', 'us'), 'tap'],
    ['a conversion before the restart: a shot', (v: Sim) => v.view('tag').at(140).key('C').view('track').at(200).key('r'), 'shot'],
  ])('%s', async (_n, after, option) => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us');
    v.view('tag').at(99).key('P');
    v.view('track').at(100).key('d');
    after(v);
    expect(penaltyOptionGuess(ev('penalty')[0])?.attrs?.option).toBe(option);
  });

  test('who conceded: the side not taking the restart, else at the advantage', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(90).key('a').at(99).key('P').at(110).click('oppHalf', 'us');
    const pk = ev('penalty')[0];
    expect(penaltyOptionGuess(pk)?.attrs).toMatchObject({side: 'opp'});
    // With no whistle of Trace's, only Offence at: Advantage says who.
    const lone: TagEvent = {id: 'y', type: 'penalty', half: 1, time: '', videoTime: 95, attrs: {offenceAt: 'advantage'}};
    expect(penaltyOptionGuess(lone)).toEqual({attrs: {side: 'opp'}});
    expect(penaltyOptionGuess({...lone, attrs: {}})).toBeNull();
  });
});

type Sim = Awaited<ReturnType<typeof simVeo>>;
