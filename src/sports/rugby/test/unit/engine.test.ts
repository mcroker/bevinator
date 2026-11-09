/* The rugby engine's rules (logic/engine.ts), each on a match played
   against the simulated Veo: turnovers from Trace's clicks (not a set
   piece's put-in, not a kick), 22m entries (not our kick's, which is the
   kick's outcome), goal kicks for our tries and penalty shots. */

import { describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { simVeo } from '../../../../../test/sim/veo';
import { log } from '../../../../tagging';
import { removeEvent } from '../../../../tagging';
import { suggestFromTrack } from '../../../../engines';

const HALVES = [{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}];
const ev = (type: string) => state.events.filter(e => e.type === type);

describe('turnovers', () => {
  test('possession changing hands in open play', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(80).click('oppHalf', 'opp');
    expect(ev('turnover')).toMatchObject([{id: 'auto-to-'+state.marks.at(-1)!.id, auto: {outcome: 'lost', rule: 'turnover'}, by: 'rugby', videoTime: 80}]);
    // Back again: won.
    v.at(90).click('oppHalf', 'us');
    expect(ev('turnover').map(e => e.auto?.outcome)).toEqual(['lost', 'won']);
  });

  test('not across a dead ball, a kick, or one tagged near it; nobody\'s ball passed over', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(80).key('d').at(85).click('oppHalf', 'opp');
    expect(ev('turnover')).toEqual([]);
    // A kick between: not a turnover.
    v.at(90).key('k').at(95).click('opp22', 'us');
    expect(ev('turnover')).toEqual([]);
    // A loose ball between is passed over: us, nobody's, us.
    v.at(100).click('opp22').at(105).click('opp22', 'us');
    expect(ev('turnover')).toEqual([]);
    // One tagged within 5 s: none made.
    v.view('tag').at(118).key('x');
    v.view('track').at(120).click('opp22', 'opp');
    expect(ev('turnover').filter(e => e.by === 'rugby')).toEqual([]);
  });

  test('a set piece\'s other side within 20 s of its restart is its put-in, not a turnover', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}]);
    v.view('track').at(65).click('oppHalf', 'us').at(290).key('d');
    v.view('confirm').confirm('veo-lo-3000', ['attr:throw:opp', 'out:won']);
    // Their throw (their click), then our ball: won by us, no turnover.
    v.view('track').at(305).click('oppHalf', 'opp').at(310).click('oppHalf', 'us');
    expect(ev('turnover')).toEqual([]);
    // After it, a change of hands is one.
    v.at(330).click('oppHalf', 'opp');
    expect(ev('turnover')).toHaveLength(1);
  });

  test('rejected, it isn\'t made again', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(80).click('oppHalf', 'opp');
    const to = ev('turnover')[0];
    removeEvent(to.id);
    v.settle();
    expect(ev('turnover')).toMatchObject([{id: to.id, verdict: 'rejected'}]);
  });
});

describe('22m entries', () => {
  test('carried in: ours into their 22, theirs into ours', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(80).click('opp22', 'us').at(100).click('ourHalf', 'opp').at(110).click('our22', 'opp');
    expect(ev('entry22').map(e => e.auto?.attrs)).toEqual([{side: 'us', via: 'carry'}, {side: 'opp', via: 'carry'}]);
  });

  test('ours within 12 s of our kick is the kick\'s; theirs is made, kicked', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(70).key('k').at(80).click('opp22', 'us');
    expect(ev('entry22')).toEqual([]);
    v.at(100).click('ourHalf', 'opp').at(105).key('k').at(110).click('our22', 'opp');
    expect(ev('entry22').map(e => e.auto?.attrs)).toEqual([{side: 'opp', via: 'kick'}]);
    // More than 12 s after the kick: carried.
    v.at(200).click('oppHalf', 'us').at(205).key('k').at(220).click('opp22', 'us');
    expect(ev('entry22').map(e => e.auto?.attrs)).toEqual([{side: 'opp', via: 'kick'}, {side: 'us', via: 'carry'}]);
  });

  test('none where one was tagged within 10 s', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(78);
    log('entry22', undefined, {side: 'us'});
    v.at(80).click('opp22', 'us');
    expect(ev('entry22').filter(e => e.by)).toEqual([]);
  });
});

describe('goal kicks', () => {
  test('one per try of ours, at its conversion when there is one; none for theirs', async () => {
    const v = await simVeo([...HALVES, {label: 'Conversion', seconds: 340}]);
    v.view('track').at(65).click('opp22', 'us').at(300).key('T');
    const tr = ev('try')[0];
    // At Veo's conversion (in 3 s late).
    expect(ev('goalKick')).toMatchObject([{id: 'auto-gk-'+tr.id, attrs: {kind: 'conversion'}, link: tr.id, videoTime: 343}]);
    // Made once, for an answer later: a conversion tagged after doesn't move it.
    v.view('tag').at(345).key('C');
    expect(ev('goalKick')[0].videoTime).toBe(343);
    // With none, a minute after the try.
    v.view('track').at(1000).click('opp22', 'us').at(1100).key('T');
    expect(ev('goalKick')[1].videoTime).toBe(1160);
    // Theirs: none.
    v.view('track').at(1400).click('our22', 'opp').at(1500).key('T');
    expect(ev('goalKick')).toHaveLength(2);
  });

  test('one per penalty of ours kicked at goal; a missed shot comes answered', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('opp22', 'us').at(100);
    log('penalty', undefined, {side: 'opp', option: 'shot'});
    v.at(200);
    log('penalty', undefined, {side: 'opp', option: 'shotMissed'});
    v.at(300);
    // Conceded by us: not a shot of ours.
    log('penalty', undefined, {side: 'us', option: 'shot'});
    v.settle();
    expect(ev('goalKick').map(e => [e.attrs?.kind, e.videoTime, e.outcome])).toEqual([['penalty', 130, undefined], ['penalty', 202, 'missed']]);
    // Made once: not made again, nor moved, by the rules.
    const gk = ev('goalKick')[0];
    gk.videoTime = 140;
    v.settle();
    expect(ev('goalKick')[0].videoTime).toBe(140);
  });
});

describe("Veo's markers", () => {
  // Two markers of one kind in the same rounded second once shared one id:
  // each run moved the suggestion from one to the other, without end.
  test('two of one kind within a second are two suggestions, and settle', async () => {
    const v = await simVeo([...HALVES, {label: 'Scrum', seconds: 400.1}, {label: 'Scrum', seconds: 400.4}]);
    v.settle();
    expect(ev('scrum').map(e => e.auto?.from)).toHaveLength(2);
    expect(new Set(ev('scrum').map(e => e.id)).size).toBe(2);
    expect(suggestFromTrack()).toBe(0);
  });
});
