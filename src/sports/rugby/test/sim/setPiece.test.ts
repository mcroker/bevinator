/* A set piece's suggested winner: whoever had the ball next, else, with no
   click after it, whoever put it in (as chosen, else as guessed). */

import { expect, test } from 'vitest';
import { state } from '../../../../state';
import { suggestionWhy } from '../../../../engines';
import { chooseOn } from '../../../../review';
import { simVeo } from '../../../../../test/sim/veo';

test('with no click after it, the side putting in wins it', async () => {
  const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Scrum', seconds: 420}, {label: 'Lineout', seconds: 600}, {label: 'Half start', seconds: 2700}]);
  v.view('track').at(65).click('ourHalf', 'us').at(400).click('oppHalf', 'us').at(410).key('d');
  const sc = () => state.events.find(e => e.id === 'auto-sc-1-423')!;
  // Our ball at the whistle: their feed, guessed; nobody's ball next, so theirs.
  expect(sc().auto).toMatchObject({outcome: 'lost', attrs: {feed: 'opp'}});
  // Our feed chosen in Confirm's box: won by us, then.
  v.view('confirm');
  chooseOn(sc(), 'attr:feed:us');
  v.settle();
  expect(sc()).toMatchObject({attrs: {feed: 'us'}, auto: {outcome: 'won'}});
  // Rejected: kept, so it isn't made again, and counted nowhere.
  v.confirm('veo-sc-4200', [], false);
  expect(sc()).toMatchObject({verdict: 'rejected'});

  // A lineout with a click after it: whoever had the ball next.
  v.view('track').at(606).click('oppHalf', 'opp');
  const lo = state.events.find(e => e.id === 'auto-lo-1-603')!;
  expect(lo.auto).toMatchObject({outcome: 'lost'});
  expect(suggestionWhy(lo)).toMatch(/Veo's marker/);
});

test('a set piece\'s award makes its linked event, the offence the set piece', async () => {
  const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Scrum', seconds: 420}, {label: 'Half start', seconds: 2700}]);
  v.view('track').at(65).click('ourHalf', 'us').at(410).key('d');
  // Won by us with a free kick: their free kick, its offence the scrum.
  v.view('confirm').confirm('veo-sc-4200', ['attr:feed:us', 'out:won', 'attr:award:freeKick'], true);
  const linked = () => state.events.filter(e => e.link === 'auto-sc-1-423');
  expect(linked()).toMatchObject([{type: 'freeKick', attrs: {side: 'opp', reason: 'scrum'}}]);
  // A penalty instead: the free kick goes, a penalty comes.
  chooseOn(state.events.find(e => e.id === 'auto-sc-1-423')!, 'attr:award:penalty');
  v.settle();
  expect(linked()).toMatchObject([{type: 'penalty', attrs: {side: 'opp', reason: 'scrum'}}]);
});

test('the throw as chosen, with nothing after: won by the thrower', async () => {
  const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300}, {label: 'Half start', seconds: 2700}]);
  v.view('track').at(65).click('ourHalf', 'opp').at(200).key('d');
  v.view('confirm').confirm('veo-lo-3000', ['attr:throw:us'], true);
  const lo = state.events.find(e => e.id === 'auto-lo-1-303')!;
  // Accepted with the throw chosen and no click after: won by us, who threw.
  expect(lo).toMatchObject({attrs: {throw: 'us'}, outcome: 'won'});
});
