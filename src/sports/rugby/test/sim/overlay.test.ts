/* What's drawn over the video on Trace: the zone's band, coloured by whose
   ball, or BALL DEAD / CLOCK OFF over a white band where it stopped. */

import { expect, test } from 'vitest';
import { trackBand } from '../../../../ext/passes';
import { simVeo } from '../../../../../test/sim/veo';

test('Trace\'s band over the video', async () => {
  const v = await simVeo([{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}]);
  v.view('track');
  const band = (t: number) => { v.at(t); return trackBand(); };
  v.at(65).click('oppHalf', 'us');
  expect(band(66)).toEqual(expect.objectContaining({y0: 320, y1: 600, colour: '#2F80ED'}));
  v.at(70).click('opp22', 'opp');
  expect(band(71)).toEqual(expect.objectContaining({y0: 100, y1: 320, colour: '#E8452C'}));
  v.at(80).click('our22');
  expect(band(81)).toEqual(expect.objectContaining({y0: 880, y1: 1100, colour: '#F5D000'}));
  v.at(90).click('ourHalf', 'us').at(100).key('d');
  expect(band(101)).toEqual({y0: 600, y1: 880, colour: '#FFFFFF', words: [{text: 'BALL DEAD'}]});
  v.at(110).click('ourHalf', 'us').at(120).key('w');
  expect(band(121)).toEqual({y0: 600, y1: 880, colour: '#FFFFFF', words: [{text: 'CLOCK OFF'}]});
});
