/* Whole matches played through the app against the simulated Veo (veo.ts),
   pass by pass as an analyst would, then everything the app works out
   snapshotted (outputs.ts). Times are seconds into the recording; Veo's
   markers' ids are veo-<kind>-<tenths of Veo's own second>. */

import { expect, test } from 'vitest';
import { state } from '../../../../state';
import { simVeo } from '../../../../../test/sim/veo';
import { snapshotOutputs } from '../../../../../test/outputs';
import { join } from 'node:path';

const SNAPS = join(__dirname, '../__snapshots__');
import { setWorkflow } from '../../../../workflow';
import { stageFields, stageNeeds } from '../../../../fields';

const accept = (v: Awaited<ReturnType<typeof simVeo>>, type: string, n = Infinity) => {
  for(const e of state.events.filter(x => x.type === type && x.auto).slice(0, n)) v.accept(e.id);
};

test('a full match', async () => {
  const v = await simVeo([
    {label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420},
    {label: 'Try', seconds: 600}, {label: 'Conversion', seconds: 660}, {label: 'Lineout', seconds: 900},
    {label: 'Half end', seconds: 2460},
    {label: 'Half start', seconds: 2700}, {label: 'Scrum', seconds: 3000}, {label: 'Try', seconds: 3300},
    {label: 'Conversion', seconds: 3360}, {label: 'Lineout', seconds: 3600}, {label: 'Half end', seconds: 5100},
  ]);

  // Trace, with Tag's keys as they come.
  v.view('track')
    .at(65).click('ourHalf', 'opp').at(80).key('t').at(85).key('m')
    .at(95).click('ourHalf', 'us').at(100).key('p').at(105).key('c').at(110).key('k')
    .at(120).click('oppHalf', 'opp').at(125).key('a').at(140).key('P').at(160).key('k')
    .at(306).click('opp22', 'us').at(330).key('c').at(340).key('p').at(360).key('e')
    .at(426).click('opp22', 'opp').at(440).click('oppHalf', 'us').at(460).click('opp22', 'us').at(560).key('c')
    .at(700).key('r').at(705).click('ourHalf', 'opp').at(720).key('d')
    .at(740).click('ourHalf', 'opp').at(750).key('a').at(760).key('F').at(780).click('oppHalf', 'us')
    .at(906).click('oppHalf', 'opp').at(1000).key('x').at(1010).click('oppHalf', 'us').at(1100).key('l')
    .at(1200).click('ourHalf', 'opp').at(1300).key('d').at(1320).click('our22', 'us')
    .at(2705).click('ourHalf', 'us').at(2720).key('c').at(2730).key('t')
    .at(3006).click('our22', 'opp').at(3050).key('t').at(3100).key('m')
    .at(3400).key('r').at(3405).click('oppHalf', 'us').at(3500).key('d').at(3520).click('oppHalf', 'us')
    .at(3606).click('opp22', 'us').at(4000).key('P').at(4020).key('k').at(4030).click('opp22', 'us');

  // Tag: more of what happened, on the live spans.
  v.view('tag')
    .at(1150).key('p').at(1155).key('c').at(1160).key('t').at(1165).key('A')
    .at(3050).key('x').at(3200).key('f');

  // Confirm: Veo's markers.
  v.view('confirm')
    .confirm('veo-half-600', [])
    .confirm('veo-lo-3000', ['attr:throw:us', 'out:won'])
    .confirm('veo-sc-4200', ['attr:feed:opp', 'out:lost'])
    .confirm('veo-score-6000', ['attr:side:us'])
    .confirm('veo-score-6600', ['attr:side:us', 'out:made'])
    .confirm('veo-lo-9000', ['attr:throw:us', 'out:lost'])
    .confirm('veo-half-24600', [])
    .confirm('veo-half-27000', [])
    .confirm('veo-sc-30000', ['attr:feed:opp', 'out:won', 'attr:award:penalty'])
    .confirm('veo-score-33000', ['attr:side:opp'])
    .confirm('veo-score-33600', [], false)
    .confirm('veo-lo-36000', ['attr:throw:us', 'out:won'])
    .confirm('veo-half-51000', []);

  // Check: why the bare dead balls went dead, and some of the rules' events.
  v.view('check');
  const dead = state.marks.filter(m => m.kind === 'ball' && m.value === 'dead' && !m.reason).map(m => m.id);
  const whys = ['handling', 'kickedDead', 'other'] as const;
  dead.forEach((id, i) => v.why(id, whys[i % whys.length]));
  accept(v, 'turnover', 2);
  accept(v, 'entry22');

  await snapshotOutputs(SNAPS, 'sim-full-match');
});

test('Details, Timing and Players', async () => {
  const v = await simVeo([
    {label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300}, {label: 'Try', seconds: 600},
    {label: 'Conversion', seconds: 660}, {label: 'Half start', seconds: 2700},
  ]);
  // Full: Players asks about tackles and carries (Default names only tries and penalties).
  setWorkflow('full');
  // The event of a type tagged at a second of the video.
  const at = (type: string, t: number) => {
    const e = state.events.find(x => x.type === type && Math.abs((x.videoTime ?? -99) - t) < 1);
    if(!e) throw new Error('No '+type+' at '+t+' (events: '+state.events.map(x => x.type+'@'+x.videoTime).join(', ')+')');
    return e.id;
  };

  v.view('setup').squad('1 Ann\n9 Bea\n10 Cat\n12 Dee');
  v.view('track')
    .at(65).click('ourHalf', 'us').at(70).key('c').at(75).key('k')
    .at(80).click('oppHalf', 'opp').at(90).key('t').at(95).key('t').at(100).key('m')
    .at(110).click('oppHalf', 'us').at(120).key('P').at(140).key('k')
    .at(306).click('opp22', 'us').at(320).key('c').at(330).key('c')
    .at(2705).click('ourHalf', 'opp').at(2720).key('t').at(2740).key('m');
  v.view('confirm')
    .confirm('veo-lo-3000', ['attr:throw:us', 'out:won'])
    .confirm('veo-score-6000', ['attr:side:us'])
    .confirm('veo-score-6600', ['attr:side:us', 'out:made']);

  // Details: outcomes by key and by choice, details, places.
  v.view('review')
    .open(at('carry', 70)).choose('out:gainline')
    .open(at('carry', 320)).key('1')
    .open(at('carry', 330)).choose('out:lineBreak')
    .open(at('kick', 75)).choose('out:territorialGain').place(350, 700).place(320, 300)
    .open(at('penalty', 120)).choose('attr:side:opp', 'attr:option:kick').place(200, 500)
    .open(at('lineout', 303)).place(20, 260)
    .open(at('goalKick', 663)).place(300, 90).choose('out:made')
    .open(at('tackle', 90)).choose('attr:dominant:yes').key('Enter');

  // Timing: U at the ball out, ⇧U first when the ruck formed later, N no ruck.
  v.view('rucks')
    .open(at('tackle', 90)).at(93.5).key('u')
    .open(at('tackle', 95)).key('n')
    .open(at('tackle', 2720)).at(2722).key('U').at(2725.2).key('u');

  // Players: shirt numbers typed, Enter adds each.
  v.view('players')
    .open(at('tackle', 90)).key('9').key('Enter').key('1').key('2').key('Enter')
    .open(at('carry', 70)).key('1').key('0').key('Enter')
    .open(at('tackle', 100)).key('1').key('Enter');

  await snapshotOutputs(SNAPS, 'sim-details-timing-players');
});

test('Veo corrected in Confirm', async () => {
  const v = await simVeo([
    {label: 'Half start', seconds: 75}, {label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420},
    {label: 'Try', seconds: 500}, {label: 'Half start', seconds: 1200}, {label: 'Try', seconds: 1500},
    {label: 'Half start', seconds: 2700}, {label: 'Lineout', seconds: 2900},
  ]);
  v.view('track')
    // Trace's click before Veo's late half start: one of them is the kick-off (twinStarts).
    .at(62).click('ourHalf', 'opp').at(90).click('oppHalf', 'us').at(120).key('d')
    .at(306).click('oppHalf', 'us').at(426).click('ourHalf', 'opp').at(480).click('opp22', 'us')
    // A try of Veo's left unconfirmed: its side from who had the ball before it.
    .at(1450).click('opp22', 'us')
    .at(2705).click('ourHalf', 'opp').at(2906).click('oppHalf', 'opp');
  v.view('confirm')
    // Veo's half start was after the real kick-off: moved to the video's time.
    .at(62).veoTime('veo-half-750', 62).confirm('veo-half-750', [])
    // A stray half start, rejected, so it doesn't set the halves.
    .confirm('veo-half-12000', [], false)
    // A lineout moved by hand, then back to Veo's time; a scrum rejected.
    .at(298).veoTime('veo-lo-3000', 298).veoTime('veo-lo-3000', null)
    .confirm('veo-sc-4200', [], false)
    .confirm('veo-score-5000', ['attr:side:us'])
    .confirm('veo-lo-29000', ['attr:throw:opp', 'out:won']);
  await snapshotOutputs(SNAPS, 'sim-veo-corrected');
});

test('a Simple match: Tag, Details and the scorer named, a penalty and a handling error without their kinds', async () => {
  const v = await simVeo([
    {label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300},
    {label: 'Half end', seconds: 2460}, {label: 'Half start', seconds: 2700}, {label: 'Half end', seconds: 5100},
  ]);
  setWorkflow('simple');
  v.view('tag')
    .at(80).key('t').at(95).key('p').at(110).key('P').at(150).key('e').at(400).key('T').at(2760).key('P');
  const of = (type: string) => state.events.filter(e => e.type === type);
  // Nothing asks which offence, or which kind of error.
  for(const e of of('penalty')) expect(stageFields(e, 'details')).not.toContain('reason');
  for(const e of of('handlingError')) expect(stageFields(e, 'details')).not.toContain('kind');
  v.view('review')
    .open(of('penalty')[0].id).choose('attr:side:opp', 'attr:option:kick').place(200, 500)
    .open(of('penalty')[1].id).choose('attr:side:us', 'attr:option:tap').place(400, 300)
    // Scored by: whose try, before Players can ask who.
    .open(of('try')[0].id).choose('attr:side:us');
  expect(of('penalty').every(e => !e.attrs?.reason)).toBe(true);
  // Players asks who scored, and only that: not the tackle or the penalties.
  v.view('players').open(of('try')[0].id).key('1').key('1').key('Enter');
  expect(stageNeeds(of('tackle')[0], 'players')).toEqual([]);
  expect(of('try')[0].players).toEqual([{num: 11}]);
  // Theirs, never: a try made theirs loses its name, and Players doesn't ask.
  v.view('review').open(of('try')[0].id).choose('attr:side:opp');
  expect(of('try')[0].players).toBeUndefined();
  expect(stageNeeds(of('try')[0], 'players')).toEqual([]);
  // Ours again: asked, and named again.
  v.open(of('try')[0].id).choose('attr:side:us');
  expect(stageNeeds(of('try')[0], 'players')).toEqual(['players']);
  v.view('players').open(of('try')[0].id).key('1').key('1').key('Enter');
  expect(of('try')[0].players).toEqual([{num: 11}]);
  await snapshotOutputs(SNAPS, 'sim-simple');
});

test('kicks at goal: conversions, penalty shots and penalty goals', async () => {
  const v = await simVeo([
    {label: 'Half start', seconds: 60}, {label: 'Try', seconds: 600}, {label: 'Conversion', seconds: 660},
    {label: 'Try', seconds: 1500}, {label: 'Conversion', seconds: 1560}, {label: 'Half start', seconds: 2700},
  ]);
  const of = (type: string, t: number) => state.events.find(x => x.type === type && Math.abs((x.videoTime ?? -99) - t) < 1)!.id;
  v.view('track')
    .at(65).click('oppHalf', 'us').at(590).click('opp22', 'us')
    .at(700).key('r').at(705).click('ourHalf', 'opp')
    // Our penalty, kicked at goal (Trace's Kick while dead).
    .at(900).key('P').at(930).key('k').at(960).key('r').at(965).click('ourHalf', 'opp')
    .at(1490).click('our22', 'opp')
    .at(1600).key('r').at(1605).click('ourHalf', 'us')
    // A second of ours tagged as a penalty goal.
    .at(2000).key('P').at(2030).key('g').at(2060).key('r').at(2065).click('ourHalf', 'opp')
    // Their penalty kicked at goal, missed: play on.
    .at(2800).click('our22', 'opp').at(2900).key('P').at(2930).key('k').at(2940).click('our22', 'us')
    // A try of ours tagged by hand, its conversion too.
    .at(3200).click('opp22', 'us').at(3300).key('T').at(3360).key('C').at(3400).key('r').at(3405).click('ourHalf', 'opp');
  v.view('confirm')
    .confirm('veo-score-6000', ['attr:side:us'])
    .confirm('veo-score-6600', ['attr:side:us', 'out:made'])
    .confirm('veo-score-15000', ['attr:side:opp'])
    .confirm('veo-score-15600', ['attr:side:opp', 'out:missed']);
  v.view('review')
    .open(of('penalty', 900)).choose('attr:side:opp', 'attr:option:shot')
    .open(of('penalty', 2000)).choose('attr:side:opp', 'attr:option:shot')
    .open(of('penalty', 2900)).choose('attr:side:us', 'attr:option:shotMissed');
  v.settle();
  // Each kick at goal still unanswered went over; its side, where a guess, taken.
  for(const e of state.events.filter(x => x.type === 'goalKick' && !x.outcome)) v.open(e.id).choose('out:made');
  for(const e of state.events.filter(x => x.type === 'goalKick' && x.auto && !x.auto.from)) v.accept(e.id);
  const conv = state.events.find(x => x.type === 'conversion' && x.videoTime === 3360);
  if(conv) v.open(conv.id).choose('attr:side:us', 'out:made');

  await snapshotOutputs(SNAPS, 'sim-goal-kicks');
});
