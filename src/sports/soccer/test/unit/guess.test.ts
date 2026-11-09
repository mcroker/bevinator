/* Football's guessers (logic/guess.ts) and its restarts, on football's
   plugin against the simulated Veo: why a dead ball went dead, from what
   was tagged at the whistle and how play restarted; Trace's whistles by
   reason; a restart event's point of play. */

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { soccer } from '../../index';

beforeEach(async () => {
  vi.resetModules();
  const sports = await import('../../../index');
  sports.useSport(soccer);
  await sports.activateSport();
});

/* The app's modules, loaded fresh on football. */
async function football(){
  const {simVeo} = await import('../../../../../test/sim/veo');
  const {state} = await import('../../../../state');
  const track = await import('../../../../track');
  const {deadReasons} = await import('../../logic/guess');
  const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}]);
  const deads = () => state.marks.filter(m => m.kind === 'ball' && m.value === 'dead');
  return {v, state, track, deadReasons, deads, values: (i = 0) => deadReasons(deads()[i]).map(x => x.value)};
}

describe('why the ball went dead', () => {
  test('a foul tagged at the whistle first, then what the free kick allows', async () => {
    const {v, deadReasons, deads, values} = await football();
    v.view('track').at(65).click('midThird', 'us').at(100).key('d');
    v.view('tag').at(101).key('f');
    v.view('track').at(110).key('F');
    expect(deadReasons(deads()[0])[0]).toEqual({value: 'foul', why: 'a foul tagged at the whistle'});
    expect(values()).toEqual(['foul', 'offside', 'other']);
  });

  test('a throw-in after it: out for one, or Other', async () => {
    const {v, deadReasons, deads, values} = await football();
    v.view('track').at(65).click('midThird', 'us').at(100).key('d').at(110).key('T');
    expect(values()).toEqual(['throwIn', 'other']);
    expect(deadReasons(deads()[0])[0].why).toBe('throw-in');
  });

  test('play on by the side without the ball: only what allows play to go on', async () => {
    const {v, deadReasons, deads, values} = await football();
    v.view('track').at(65).click('midThird', 'us').at(100).key('d').at(110).click('midThird', 'opp');
    expect(values()).toEqual(['injury', 'other']);
    expect(deadReasons(deads()[0])[0].why).toBe('play went on');
    // Nothing restarted yet: nothing.
    v.at(200).key('d');
    expect(values(1)).toEqual([]);
  });

  test('a goal: its reason, and a kick-off by the side that conceded', async () => {
    const {v, deadReasons, deads, values} = await football();
    v.view('track').at(65).click('attThird', 'us').at(100).key('d');
    v.view('tag').at(101).key('g');
    v.view('track').at(140).key('r');
    expect(deadReasons(deads()[0])[0]).toEqual({value: 'goal', why: 'a goal tagged at the whistle'});
    expect(values()).toContain('goal');
  });
});

describe('Trace\'s whistles and restarts', () => {
  test('C while live is the whistle for a corner; C while dead the corner, restarting play', async () => {
    const {v, state, track} = await football();
    v.view('track').at(65).click('attThird', 'us').at(100).key('C');
    expect(state.marks.at(-1)).toMatchObject({kind: 'ball', value: 'dead', reason: 'corner'});
    expect(state.events).toEqual([]);
    v.at(120).key('C');
    const cn = state.events.find(e => e.type === 'corner')!;
    // Whose is a question; its point of play the corner restart.
    expect(cn.needs).toEqual(['side']);
    expect(track.marksIn(1).find(m => m.event === cn.id)).toMatchObject({kind: 'ball', value: 'live', how: 'corner'});
    expect(track.restartOf(state.marks.find(m => m.reason === 'corner')!)).toEqual({kind: 'corner', t: 120});
    expect(track.contextAt(121, 1)).toMatchObject({ball: 'live', poss: undefined});
  });

  test('a foul\'s free kick: the side not taking it conceded', async () => {
    const {v, state, track} = await football();
    v.view('track').at(65).click('midThird', 'us').at(100).key('f').at(110).click('midThird', 'opp');
    const dead = state.marks.find(m => m.reason === 'foul')!;
    expect(track.whistleEvent(dead)).toMatchObject({type: 'foul', videoTime: 100});
    // A position click with no option set: no tap to mark in football (no playOn).
    expect(dead.option).toBeUndefined();
    expect(track.markLabel(state.marks.at(-1)!)).toBe('Ball live · free kick · Middle third · their ball');
  });

  test('its zones are thirds; the pad leaves the fourth location key blank', async () => {
    const {v, track} = await football();
    expect(track.ZONES.map(z => z.key)).toEqual(['attThird', 'midThird', 'defThird']);
    expect(track.zoneAt(10)).toBe('attThird');
    const {padKeys} = await import('../../../../ext/passes');
    v.view('track');
    const keys = padKeys('track');
    expect(keys[3]).toBeNull();
    expect(keys[4]?.id).toBe('clock');
  });
});
