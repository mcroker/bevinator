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
import { sport } from '../sports';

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

   Veo's field needn't sit square on the painted pitch: turned by a degree
   or two, lines drawn along its axes cross the picture askew. So the
   calibration finds halfway itself, from two clicks on it far apart (near
   and far side), which gives its direction as well as where it is, and a
   click on the sport's landmark line for the scale along the pitch
   (rugby's 22: halfway to a 22 is 28m on the map, whatever the real pitch). Across it, Veo's touchlines sit on
   the painted ones, so a spot keeps its fraction of Veo's width, measured
   along halfway from where it crosses Veo's centre line. Until calibrated,
   halfway is Veo's centre, square to its axes, and the pitch 70m wide.

   Map units are portrait: x = 0 at the near touchline, y = 0 at the
   dead-ball line on the camera's left (Veo's −x end). */

/** halfX, halfZ: a point on halfway (on Veo's centre line, z = 0). angle:
    halfway's turn from Veo's z axis. Saves from before angles had neither
    halfZ nor angle, which read as 0: Veo's axes. near: where the near
    touchline is across, from that point along halfway (metres, negative);
    without it, Veo's near edge (−fieldWidth / 2). */
export interface Calibration { halfX: number; halfZ: number; angle: number; perMetre: number; near?: number; }

/* The sport's line either side of halfway that gives the scale (rugby's
   22s, 28 m out): sports/<sport>/pitch.ts. The points stay left22 / right22. */
const landmark = () => sport().pitch.landmark;
const MAP_WIDTH_M = PITCH_W / 10;      // 70m
const MAP_HALF_Y = PITCH_H / 2;
// Halfway's two clicks closer than this give too rough a direction.
const MIN_HALF_SPAN = 15;
// A turn bigger than this means the clicks weren't both on halfway.
const MAX_ANGLE = 0.25;

export function defaultCalibration(d: CameraData): Calibration {
  return {halfX: 0, halfZ: 0, angle: 0, perMetre: d.fieldWidth / MAP_WIDTH_M};
}

/** Halfway's line from two clicks on it, or why not. */
export function halfwayFrom(a: Ground, b: Ground): Pick<Calibration, 'halfX' | 'halfZ' | 'angle'> | string {
  let dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if(len < MIN_HALF_SPAN) return 'Too close to the first click. Click halfway on the other side of the pitch.';
  if(dz < 0){ dx = -dx; dz = -dz; }
  const angle = Math.atan2(dx, dz);
  if(Math.abs(angle) > MAX_ANGLE) return 'That doesn\'t line up with the first click. Click on halfway again.';
  // Where it crosses z = 0, so across keeps Veo's centre.
  return {halfX: a.x - a.z * dx / dz, halfZ: 0, angle};
}

// Halfway's direction (t, near → far) and the pitch's length (n), in Veo's x, z.
const axes = (c: Pick<Calibration, 'angle'>) => {
  const s = Math.sin(c.angle), k = Math.cos(c.angle);
  return {tx: s, tz: k, nx: k, nz: -s};
};
function along(c: Pick<Calibration, 'halfX' | 'halfZ' | 'angle'>, g: Ground){
  const {nx, nz} = axes(c);
  return (g.x - c.halfX) * nx + (g.z - c.halfZ) * nz;
}

const nearOf = (d: CameraData, cal: Calibration) => cal.near ?? -d.fieldWidth / 2;
function acrossOf(c: Pick<Calibration, 'halfX' | 'halfZ' | 'angle'>, g: Ground){
  const {tx, tz} = axes(c);
  return (g.x - c.halfX) * tx + (g.z - c.halfZ) * tz;
}

/** The calibration's clicks, kept on the match (CameraSetup.pts) so they
    show as markers and can be dragged: halfway near and far side, a point
    on each landmark line (rugby's 22s; camera-left, camera-right: the keys
    say 22 whatever the sport, as saves hold them) and on the near touchline. */
export type CalPoint = 'halfNear' | 'halfFar' | 'left22' | 'right22' | 'touch';
export type CalPoints = Partial<Record<CalPoint, Ground>>;

/** The calibration from whichever clicks there are, or why not. Halfway
    needs both its clicks and at least one 22; with both 22s the scale is
    the distance between them, which doesn't depend on where halfway was
    clicked. The near touchline is optional. */
export function calibrationFromPoints(p: CalPoints): Calibration | string {
  if(!p.halfNear || !p.halfFar) return 'Click halfway on both sides of the pitch.';
  const half = halfwayFrom(p.halfNear, p.halfFar);
  if(typeof half === 'string') return half;
  const {name, metres} = landmark();
  const l = p.left22 && along(half, p.left22), r = p.right22 && along(half, p.right22);
  if(l !== undefined && l > -0.2 * metres) return 'The left '+name+' point is not left of halfway.';
  if(r !== undefined && r < 0.2 * metres) return 'The right '+name+' point is not right of halfway.';
  const per = l !== undefined && r !== undefined ? (r - l) / (2 * metres)
    : l !== undefined ? -l / metres : r !== undefined ? r / metres : 0;
  if(!(per > 0.2)) return 'Click on at least one '+name+'.';
  const cal: Calibration = {...half, perMetre: per};
  if(p.touch){
    const near = acrossOf(half, p.touch);
    if(near < 0) cal.near = near;
  }
  return cal;
}

export function groundToPitch(d: CameraData, cal: Calibration, g: Ground){
  const across = acrossOf(cal, g) - nearOf(d, cal);
  return {
    x: across / d.fieldWidth * PITCH_W,
    y: MAP_HALF_Y + along(cal, g) / cal.perMetre * 10,
  };
}

export function pitchToGround(d: CameraData, cal: Calibration, p: {x: number; y: number}): Ground {
  const {tx, tz, nx, nz} = axes(cal);
  const a = p.x / PITCH_W * d.fieldWidth + nearOf(d, cal), b = (p.y - MAP_HALF_Y) / 10 * cal.perMetre;
  return {x: cal.halfX + a * tx + b * nx, z: cal.halfZ + a * tz + b * nz};
}

/** How far along the pitch the camera is looking at `seconds`: where the
    middle of the picture meets the ground, from 0 at the camera's left
    dead-ball line to 1 at its right (unclamped). Lower in the picture if
    the middle is above the horizon; null if that is too. */
export function lookAlong(d: CameraData, cal: Calibration, seconds: number): number | null {
  for(const v of [.55, .7, .85]){
    const g = videoToGround(d, seconds, .5, v);
    if(g) return groundToPitch(d, cal, g).y / PITCH_H;
  }
  return null;
}
