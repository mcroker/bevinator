/* From the picture to the pitch map and back: Veo's follow-cam as a
   CameraModel (ext/veoCamera.ts), its ground to the map through the
   calibration (ext/projection.ts), and the click on the video that Trace
   records (ext/video-place.ts), turned through 180° when we attack the
   camera's right. The calibration's own rules are rugby's test
   (sports/rugby/test/unit/calibration.test.ts); here, the round trips. */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CAM_FPS, cameraDirAt, veoCameraModel, type CameraData } from '../../src/ext/veoCamera';
import { contentRect, defaultCalibration, groundToPitch, lookAlong, pitchToGround, type CameraModel, type Calibration, type Ground } from '../../src/ext/projection';
import { createVideoPlace } from '../../src/ext/video-place';
import { PITCH_H, PITCH_W } from '../../src/maps/tools';
import { state } from '../../src/state';
import { fakePlayer } from '../fakeSource';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/* A camera 10 m up, 45 m back from the middle of the near touchline,
   tilted down, panning from left to right over ten seconds. */
function camData(frames = 300): CameraData {
  const dirs = new Float32Array(frames * 3);
  for(let i = 0; i < frames; i++){ dirs[i*3] = -0.5 + i / frames; dirs[i*3+1] = -0.3; dirs[i*3+2] = 0.6; }
  return {camRot: I, camPos: [0, -10, -45], logic2camera: I, fieldLength: 100, fieldWidth: 70, dirs};
}
const close = <T extends object>(a: T, b: T, d = 6) => {
  for(const k of Object.keys(b) as (keyof T)[]) expect(a[k] as number).toBeCloseTo(b[k] as number, d);
};

describe("Veo's camera", () => {
  const d = camData(), m = veoCameraModel(d);

  test('directions are indexed at 29.97 fps, one frame behind, and clamped', () => {
    expect(CAM_FPS).toBeCloseTo(29.97, 2);
    expect(cameraDirAt(d, 0).yaw).toBeCloseTo(-0.5, 6);
    expect(cameraDirAt(d, 1 / CAM_FPS).yaw).toBeCloseTo(-0.5, 6);
    expect(cameraDirAt(d, 2 / CAM_FPS).yaw).toBeCloseTo(-0.5 + 1 / 300, 6);
    expect(cameraDirAt(d, 1e6).yaw).toBeCloseTo(-0.5 + 299 / 300, 6);
    expect(cameraDirAt(d, 3)).toMatchObject({vfov: expect.closeTo(0.6, 6)});
  });

  test('the picture to the ground and back, at any moment', () => {
    for(const t of [0, 2.5, 7.9]) for(const [u, v] of [[.5, .5], [.1, .9], [.9, .6], [.3, .75]]){
      const g = m.toGround(t, u, v)!;
      expect(g).not.toBeNull();
      close(m.toVideo(t, g)!, {u, v});
    }
  });

  test('the middle of the picture lands in front of the camera, further as it pans', () => {
    const g = m.toGround(5, .5, .5)!;
    expect(g.z).toBeGreaterThan(-45);
    expect(m.toGround(0, .5, .5)!.x).toBeLessThan(m.toGround(9, .5, .5)!.x);
  });

  test('above the horizon is nowhere; behind the camera is off the picture', () => {
    expect(m.toGround(5, .5, 0)).toBeNull();
    expect(m.toVideo(5, {x: 0, z: -80})).toBeNull();
  });

  test('what the model says of itself', () => {
    expect(m.fieldWidth).toBe(70);
    expect(m.aspect).toBeCloseTo(16 / 9, 9);
    expect(m.covers).toBeCloseTo(300 / CAM_FPS, 9);
    expect(m.view(3)).toEqual({pan: expect.closeTo(cameraDirAt(d, 3).yaw, 6), tilt: expect.closeTo(-0.3, 6), fov: expect.closeTo(0.6, 6)});
  });

  test('only the follow-cam view (16:9) can be placed on', () => {
    const v = (w: number, h: number) => ({videoWidth: w, videoHeight: h}) as HTMLVideoElement;
    expect(m.usable(v(1920, 1080))).toBeNull();
    expect(m.usable(v(1080, 1080))).toMatch(/standard/);
    expect(m.usable(v(0, 0))).toMatch(/standard/);
  });
});

/* A flat camera for the map: its ground is the picture, scaled. */
const flat: CameraModel = {
  toGround: (_t, u, v) => ({x: (u - .5) * 120, z: (v - .5) * 70}),
  toVideo: (_t, g) => ({u: g.x / 120 + .5, v: g.z / 70 + .5}),
  fieldWidth: 70, aspect: 16 / 9, covers: 100,
  view: () => ({pan: 0, tilt: 0, fov: 1}),
  usable: () => null,
};

describe('the ground to the map and back', () => {
  const cals: [string, Calibration][] = [
    ['uncalibrated', defaultCalibration(flat)],
    ['turned, scaled and with a near touchline', {halfX: 4, halfZ: 0, angle: 0.08, perMetre: 1.3, near: -33}],
  ];
  for(const [name, cal] of cals) test(name, () => {
    for(const g of [{x: 0, z: 0}, {x: -30, z: 10}, {x: 41, z: -20}]) close(pitchToGround(flat, cal, groundToPitch(flat, cal, g)), g);
    for(const p of [{x: 350, y: 600}, {x: 0, y: 0}, {x: 700, y: 1200}, {x: 123, y: 880}]) close(groundToPitch(flat, cal, pitchToGround(flat, cal, p)), p);
  });

  test("uncalibrated: Veo's centre is halfway, its near edge the near touchline, the map 70 m wide", () => {
    const cal = defaultCalibration(flat);
    expect(cal).toEqual({halfX: 0, halfZ: 0, angle: 0, perMetre: 1});
    close(groundToPitch(flat, cal, {x: 0, z: -35}), {x: 0, y: PITCH_H / 2});
    close(groundToPitch(flat, cal, {x: 0, z: 35}), {x: PITCH_W, y: PITCH_H / 2});
    // Map units are 10 to the metre, along the pitch from the camera's left.
    close(groundToPitch(flat, cal, {x: 22, z: 0}), {x: PITCH_W / 2, y: PITCH_H / 2 + 220});
  });

  test('the picture, the ground, the map and back', () => {
    const cal: Calibration = {halfX: 2, halfZ: 0, angle: -0.05, perMetre: 1.1, near: -34};
    for(const [u, v] of [[.2, .3], [.5, .5], [.85, .9]]){
      const p = groundToPitch(flat, cal, flat.toGround(0, u, v)!);
      close(flat.toVideo(0, pitchToGround(flat, cal, p))!, {u, v});
    }
  });

  test('lookAlong: where the middle of the picture meets the pitch, 0 to 1 from the camera\'s left', () => {
    const cal = defaultCalibration(flat);
    expect(lookAlong(flat, cal, 0)).toBeCloseTo(0.5, 6);
    const pan: CameraModel = {...flat, toGround: (_t, u, v) => v < .7 ? null : {x: (u - .5) * 120 + 30, z: 0}};
    expect(lookAlong(pan, cal, 0)).toBeCloseTo((600 + 300) / 1200, 6);
    expect(lookAlong({...flat, toGround: () => null}, cal, 0)).toBeNull();
  });

  test('contentRect: where the picture sits in its element (object-fit: contain)', () => {
    const v = {getBoundingClientRect: () => ({left: 10, top: 20, width: 1000, height: 1000})} as HTMLVideoElement;
    expect(contentRect(v, 16 / 9)).toEqual({left: 10, top: 20 + (1000 - 562.5) / 2, width: 1000, height: 562.5});
    const tall = {getBoundingClientRect: () => ({left: 0, top: 0, width: 1600, height: 450})} as HTMLVideoElement;
    expect(contentRect(tall, 16 / 9)).toEqual({left: 400, top: 0, width: 800, height: 450});
  });
});

/* Trace's click on the video, through the video layer: the map point
   it records is attack-up, so attacking the camera's right it's the
   camera's frame turned round. */
describe("Trace's click on the video", () => {
  let video: HTMLVideoElement;
  beforeEach(() => {
    vi.stubGlobal('chrome', {storage: {local: {get: async () => ({})}}});
    video = document.createElement('video');
    Object.defineProperties(video, {videoWidth: {value: 1920}, videoHeight: {value: 1080}, currentTime: {value: 10, writable: true}});
    document.body.appendChild(video);
    // happy-dom has neither: the pointer's capture, and the ring that shows a click was taken.
    if(!HTMLElement.prototype.setPointerCapture) HTMLElement.prototype.setPointerCapture = () => {};
    if(!HTMLElement.prototype.animate) HTMLElement.prototype.animate = (() => ({finished: Promise.resolve()})) as unknown as HTMLElement['animate'];
  });
  afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

  function clickAt(attack: 'left' | 'right', u: number, v: number){
    state.camera = {...state.camera, attack, cal: undefined, pts: {}};
    const player = {...fakePlayer(), element: () => video};
    const vp = createVideoPlace(flat, player, 'fake', () => 1, () => {});
    const got = vi.fn((_p: {x: number; y: number}, _side: 'us' | 'opp' | null) => 'ok');
    vp.setClicks(got);
    const layer = document.getElementById('livetag-vidlayer')!;
    layer.getBoundingClientRect = () => ({left: 0, top: 0, width: 1600, height: 900, right: 1600, bottom: 900, x: 0, y: 0, toJSON: () => ({})});
    const at = {clientX: u * 1600, clientY: v * 900, bubbles: true, pointerId: 1};
    layer.dispatchEvent(new PointerEvent('pointerdown', at));
    layer.dispatchEvent(new PointerEvent('pointerup', {...at, shiftKey: true}));
    vp.destroy();
    return got.mock.calls;
  }

  // Esc while placing once also reached the host's pass keys (both on the
  // document, capture phase), so it rejected the open suggestion as well.
  test('Esc stops placing and goes no further', () => {
    state.camera = {...state.camera, attack: 'left', cal: undefined, pts: {}};
    const vp = createVideoPlace(flat, {...fakePlayer(), element: () => video}, 'fake', () => 1, () => {});
    const host = vi.fn();
    document.addEventListener('keydown', host, true);
    vp.togglePlace();
    expect(vp.status().place).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    expect(vp.status().place).toBe(false);
    expect(host).not.toHaveBeenCalled();
    // Not placing: Esc is the pass's again.
    document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    expect(host).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', host, true);
    vp.destroy();
  });

  test('attacking left, the map point is the camera\'s frame', () => {
    const calls = clickAt('left', .75, .5);
    expect(calls).toHaveLength(1);
    const [p, side] = calls[0];
    close(p, groundToPitch(flat, defaultCalibration(flat), flat.toGround(10, .75, .5)!));
    expect(side).toBe('opp');
  });

  test('attacking right, the same spot turned through 180°', () => {
    const g: Ground = flat.toGround(10, .75, .3)!;
    const own = groundToPitch(flat, defaultCalibration(flat), g);
    const [[p]] = clickAt('right', .75, .3);
    close(p, {x: PITCH_W - own.x, y: PITCH_H - own.y});
  });
});
