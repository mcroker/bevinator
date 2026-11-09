/* Setup video's calibration (projection.ts calibrationFromPoints), from the
   wizard's clicks on Veo's ground plane: x along the pitch, z across it.
   The pitch's lines (halfway, the 22s at HALF_TO_22) are what a sport
   config will vary, so this pins what rugby's does. */

import { describe, expect, test } from 'vitest';
import { calibrationFromPoints } from '../../src/ext/projection';
import { sport } from '../../src/sports';

const HALF_TO_22 = sport().pitch.landmark.metres;

const per = 2; // ground units per metre

test("rugby's landmark is the 22, 28 m from halfway", () => {
  expect(sport().pitch.landmark).toEqual({name: '22', metres: 28, y: [320, 880]});
});
const halfNear = {x: 0, z: -30}, halfFar = {x: 0, z: 30};
const left22 = {x: -HALF_TO_22 * per, z: 5}, right22 = {x: HALF_TO_22 * per, z: -8};

describe('calibration from the wizard\'s clicks', () => {
  test('halfway and one 22 give the scale', () => {
    expect(calibrationFromPoints({halfNear, halfFar, left22})).toEqual({halfX: 0, halfZ: 0, angle: 0, perMetre: per});
    expect(calibrationFromPoints({halfNear, halfFar, right22})).toEqual({halfX: 0, halfZ: 0, angle: 0, perMetre: per});
  });

  test('both 22s: the distance between them, wherever halfway was clicked', () => {
    const off = {x: 6, z: -30}, off2 = {x: 6, z: 30};
    const c = calibrationFromPoints({halfNear: off, halfFar: off2, left22, right22});
    expect(c).toMatchObject({halfX: 6, angle: 0, perMetre: per});
  });

  test('halfway turned from Veo\'s axes', () => {
    const c = calibrationFromPoints({halfNear: {x: -3, z: -30}, halfFar: {x: 3, z: 30}, right22});
    expect(typeof c).toBe('object');
    if(typeof c === 'object') expect(c.angle).toBeCloseTo(Math.atan2(6, 60), 6);
  });

  test('the near touchline, across from halfway', () => {
    expect(calibrationFromPoints({halfNear, halfFar, left22, touch: {x: 20, z: -35}})).toMatchObject({near: -35});
    // On the far side it isn't the near touchline: ignored.
    expect(calibrationFromPoints({halfNear, halfFar, left22, touch: {x: 20, z: 35}})).not.toHaveProperty('near');
  });

  test('what it says when it can\'t', () => {
    expect(calibrationFromPoints({halfNear, left22})).toBe('Click halfway on both sides of the pitch.');
    expect(calibrationFromPoints({halfNear, halfFar})).toBe('Click on at least one 22.');
    expect(calibrationFromPoints({halfNear, halfFar, left22: right22})).toBe('The left 22 point is not left of halfway.');
    expect(calibrationFromPoints({halfNear, halfFar, right22: left22})).toBe('The right 22 point is not right of halfway.');
    expect(calibrationFromPoints({halfNear, halfFar: {x: 1, z: -25}, left22})).toMatch(/Too close/);
    expect(calibrationFromPoints({halfNear, halfFar: {x: 40, z: 30}, left22})).toMatch(/line up/);
  });
});
