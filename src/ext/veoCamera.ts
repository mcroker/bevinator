/* Veo's follow-cam as a CameraModel (projection.ts): from a point on its
   picture to its ground, and back. Pure maths: the data comes from Veo's
   API through veo.ts (loadCameraData).

   The geometry is Veo's own, read from its "Draw on pitch" code:
     view = camera2world · logic2camera · rotateY(yaw) · rotateX(pitch)
   a pinhole camera looking down +z with y pointing down, whose vertical
   field of view is the frame's third value and whose width follows from
   16:9. The ground is the plane y = 0 of Veo's world, in which its field
   is centred on the origin with x along it and z across it. */

import type { CameraModel, Ground } from './projection';

export type Mat3 = number[];                 // row-major 3x3
export type Vec3 = [number, number, number];

export interface CameraDir { yaw: number; pitch: number; vfov: number; }

export interface CameraData {
  camRot: Mat3;           // camera → world rotation
  camPos: Vec3;           // camera position in world metres; y points down
  logic2camera: Mat3;
  fieldLength: number;    // Veo's field, centred on the world origin: x along it,
  fieldWidth: number;     //   z across it, camera on the −z side
  dirs: Float32Array;     // yaw, pitch, vertical FOV per frame
}

/* Veo indexes camera directions at NTSC 29.97fps, one frame behind. */
export const CAM_FPS = 30000 / 1001;
const ASPECT = 16 / 9;

export function cameraDirAt(d: CameraData, seconds: number): CameraDir {
  const n = d.dirs.length / 3;
  const i = Math.max(0, Math.min(n - 1, Math.round(seconds * CAM_FPS) - 1)) * 3;
  return {yaw: d.dirs[i], pitch: d.dirs[i+1], vfov: d.dirs[i+2]};
}

const mul = (a: Mat3, b: Mat3): Mat3 => {
  const o: Mat3 = [];
  for(let r = 0; r < 3; r++) for(let c = 0; c < 3; c++)
    o.push(a[r*3]*b[c] + a[r*3+1]*b[3+c] + a[r*3+2]*b[6+c]);
  return o;
};
const apply = (m: Mat3, v: Vec3): Vec3 => [
  m[0]*v[0] + m[1]*v[1] + m[2]*v[2],
  m[3]*v[0] + m[4]*v[1] + m[5]*v[2],
  m[6]*v[0] + m[7]*v[1] + m[8]*v[2],
];
const applyT = (m: Mat3, v: Vec3): Vec3 => [
  m[0]*v[0] + m[3]*v[1] + m[6]*v[2],
  m[1]*v[0] + m[4]*v[1] + m[7]*v[2],
  m[2]*v[0] + m[5]*v[1] + m[8]*v[2],
];
const rotY = (a: number): Mat3 => [Math.cos(a),0,Math.sin(a), 0,1,0, -Math.sin(a),0,Math.cos(a)];
const rotX = (a: number): Mat3 => [1,0,0, 0,Math.cos(a),-Math.sin(a), 0,Math.sin(a),Math.cos(a)];

function viewAt(d: CameraData, seconds: number){
  const dir = cameraDirAt(d, seconds);
  return {
    rot: mul(mul(mul(d.camRot, d.logic2camera), rotY(dir.yaw)), rotX(dir.pitch)),
    halfH: Math.tan(dir.vfov / 2),
  };
}

/** u, v across the picture from 0 to 1 → the ground, or null above the horizon. */
function videoToGround(d: CameraData, seconds: number, u: number, v: number): Ground | null {
  const {rot, halfH} = viewAt(d, seconds);
  const ray = apply(rot, [(u - .5) * 2 * halfH * ASPECT, (v - .5) * 2 * halfH, 1]);
  if(ray[1] <= 1e-6) return null;
  const s = -d.camPos[1] / ray[1];
  return {x: d.camPos[0] + s*ray[0], z: d.camPos[2] + s*ray[2]};
}

/** The ground → u, v across the picture, or null behind the camera. */
function groundToVideo(d: CameraData, seconds: number, g: Ground): {u: number; v: number} | null {
  const {rot, halfH} = viewAt(d, seconds);
  const c = applyT(rot, [g.x - d.camPos[0], -d.camPos[1], g.z - d.camPos[2]]);
  if(c[2] < 0.01) return null;
  return {u: c[0] / c[2] / (2 * halfH * ASPECT) + .5, v: c[1] / c[2] / (2 * halfH) + .5};
}

/** The follow-cam is 16:9. The panorama view is square and has no
    per-frame directions, so clicks on it can't be placed. */
const isStandardView = (v: HTMLVideoElement) => v.videoWidth > 0 && Math.abs(v.videoWidth / v.videoHeight - ASPECT) < 0.02;

export function veoCameraModel(d: CameraData): CameraModel {
  return {
    toGround: (t, u, v) => videoToGround(d, t, u, v),
    toVideo: (t, g) => groundToVideo(d, t, g),
    fieldWidth: d.fieldWidth,
    aspect: ASPECT,
    covers: d.dirs.length / 3 / CAM_FPS,
    view: t => { const a = cameraDirAt(d, t); return {pan: a.yaw, tilt: a.pitch, fov: a.vfov}; },
    usable: v => isStandardView(v) ? null : 'Switch Veo to its standard (follow-cam) view to place on the video.',
  };
}
