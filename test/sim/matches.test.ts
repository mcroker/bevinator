/* Whole matches played through the app against the simulated Veo (veo.ts),
   pass by pass as an analyst would, then everything the app works out
   snapshotted (outputs.ts). Times are seconds into the recording; Veo's
   markers' ids are veo-<kind>-<tenths of Veo's own second>. */

import { test } from 'vitest';
import { state } from '../../src/state';
import { simVeo } from './veo';
import { snapshotOutputs } from '../outputs';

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

  await snapshotOutputs('sim-full-match');
});

test('Veo corrected in Confirm', async () => {
  const v = await simVeo([
    {label: 'Half start', seconds: 75}, {label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420},
    {label: 'Try', seconds: 500}, {label: 'Half start', seconds: 1200},
    {label: 'Half start', seconds: 2700}, {label: 'Lineout', seconds: 2900},
  ]);
  v.view('track')
    // Trace's click before Veo's late half start: one of them is the kick-off (twinStarts).
    .at(62).click('ourHalf', 'opp').at(90).click('oppHalf', 'us').at(120).key('d')
    .at(306).click('oppHalf', 'us').at(426).click('ourHalf', 'opp').at(480).click('opp22', 'us')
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
  await snapshotOutputs('sim-veo-corrected');
});
