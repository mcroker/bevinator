/* From a point on Veo's follow-cam picture to a spot on the pitch map, and
   back. Pure maths: Veo's data comes in through veo.ts.

   The geometry is Veo's own, read from its "Draw on pitch" code:
     view = camera2world · logic2camera · rotateY(yaw) · rotateX(pitch)
   a pinhole camera looking down +z with y pointing down, whose vertical
   field of view is the frame's third value and whose width follows from
   16:9. The ground is the plane y = 0 of Veo's world, in which its field
   is centred on the origin with x along it and z across it. */

import { cameraDirAt, type CameraData, type Mat3, type Vec3 } from './veo';
import { PITCH_H, PITCH_W } from '../maps/tools';

const ASPECT = 16 / 9;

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

export interface Ground { x: number; z: number; }

/** u, v across the picture from 0 to 1 → the ground, or null above the horizon. */
export function videoToGround(d: CameraData, seconds: number, u: number, v: number): Ground | null {
  const {rot, halfH} = viewAt(d, seconds);
  const ray = apply(rot, [(u - .5) * 2 * halfH * ASPECT, (v - .5) * 2 * halfH, 1]);
  if(ray[1] <= 1e-6) return null;
  const s = -d.camPos[1] / ray[1];
  return {x: d.camPos[0] + s*ray[0], z: d.camPos[2] + s*ray[2]};
}

/** The ground → u, v across the picture, or null behind the camera. */
export function groundToVideo(d: CameraData, seconds: number, g: Ground): {u: number; v: number} | null {
  const {rot, halfH} = viewAt(d, seconds);
  const c = applyT(rot, [g.x - d.camPos[0], -d.camPos[1], g.z - d.camPos[2]]);
  if(c[2] < 0.01) return null;
  return {u: c[0] / c[2] / (2 * halfH * ASPECT) + .5, v: c[1] / c[2] / (2 * halfH) + .5};
}

/** Where the picture actually sits inside the element (object-fit: contain). */
export function contentRect(v: HTMLVideoElement){
  const r = v.getBoundingClientRect();
  const s = Math.min(r.width / ASPECT, r.height);
  const w = s * ASPECT, h = s;
  return {left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h};
}

/* ---- Veo's ground → the pitch map ----

   Across the pitch, Veo's touchlines sit on the painted ones, so a spot
   keeps its fraction of the way between them. Along it, Veo's field length
   doesn't match any rugby line, so a calibration says where halfway is and
   how many Veo units make a metre of the map (halfway to a 22 is 28m on
   the map, whatever the real pitch). Until calibrated, halfway is taken as
   Veo's centre and the pitch as 70m wide.

   Map units are portrait: x = 0 at the near touchline, y = 0 at the
   dead-ball line on the camera's left (Veo's −x end). */

export interface Calibration { halfX: number; perMetre: number; }

export const HALF_TO_22 = 28;          // metres on the map
const MAP_WIDTH_M = PITCH_W / 10;      // 70m
const MAP_HALF_Y = PITCH_H / 2;

export function defaultCalibration(d: CameraData): Calibration {
  return {halfX: 0, perMetre: d.fieldWidth / MAP_WIDTH_M};
}

/** From a click on halfway and a click on either 22. */
export function calibrationFrom(halfX: number, x22: number): Calibration | null {
  const per = Math.abs(x22 - halfX) / HALF_TO_22;
  return per > 0.2 ? {halfX, perMetre: per} : null;
}

export function groundToPitch(d: CameraData, cal: Calibration, g: Ground){
  return {
    x: (g.z / d.fieldWidth + .5) * PITCH_W,
    y: MAP_HALF_Y + (g.x - cal.halfX) / cal.perMetre * 10,
  };
}

export function pitchToGround(d: CameraData, cal: Calibration, p: {x: number; y: number}): Ground {
  return {
    x: cal.halfX + (p.y - MAP_HALF_Y) / 10 * cal.perMetre,
    z: (p.x / PITCH_W - .5) * d.fieldWidth,
  };
}
