/* From a point on a source's picture to a spot on the pitch map, and back.
   Pure maths. The source's camera comes in as a CameraModel (Veo's:
   veoCamera.ts): it maps the picture to its own ground plane and back, at
   any moment of the recording; everything here works on that ground, so
   the calibration, placing, pins and lines work the same for any source
   that has one. */

import { PITCH_H, PITCH_W } from '../maps/tools';
import { sport } from '../sports';

/** A point on the source's ground plane, in metres: x along its field, z across it. */
export interface Ground { x: number; z: number; }

/** A source's camera: what the calibration, placing on the video, pins,
    lines and Trace's click on the ball need of it. */
export interface CameraModel {
  /** u, v across the picture from 0 to 1, at `seconds` → the ground, or null above the horizon. */
  toGround(seconds: number, u: number, v: number): Ground | null;
  /** The ground → u, v across the picture at `seconds`, or null behind the camera. */
  toVideo(seconds: number, g: Ground): {u: number; v: number} | null;
  /** The ground's own width (metres): the near touchline until one is clicked, and the scale until calibrated. */
  fieldWidth: number;
  /** The picture's width / height. */
  aspect: number;
  /** Seconds of the recording it has views for. */
  covers: number;
  /** Where it pointed at `seconds` (radians) and its vertical field of
      view: Setup video's search for still, zoomed-in moments. */
  view(seconds: number): {pan: number; tilt: number; fov: number};
  /** null when clicks on this picture can be placed, else why not. */
  usable(video: HTMLVideoElement): string | null;
}

/** Where the picture actually sits inside the element (object-fit: contain). */
export function contentRect(v: HTMLVideoElement, aspect: number){
  const r = v.getBoundingClientRect();
  const s = Math.min(r.width / aspect, r.height);
  const w = s * aspect, h = s;
  return {left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h};
}

/* ---- The source's ground → the pitch map ----

   Said of Veo's, the one source with a camera so far. Veo's field needn't sit square on the painted pitch: turned by a degree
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

export function defaultCalibration(m: CameraModel): Calibration {
  return {halfX: 0, halfZ: 0, angle: 0, perMetre: m.fieldWidth / MAP_WIDTH_M};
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

const nearOf = (m: CameraModel, cal: Calibration) => cal.near ?? -m.fieldWidth / 2;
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

export function groundToPitch(m: CameraModel, cal: Calibration, g: Ground){
  const across = acrossOf(cal, g) - nearOf(m, cal);
  return {
    x: across / m.fieldWidth * PITCH_W,
    y: MAP_HALF_Y + along(cal, g) / cal.perMetre * 10,
  };
}

export function pitchToGround(m: CameraModel, cal: Calibration, p: {x: number; y: number}): Ground {
  const {tx, tz, nx, nz} = axes(cal);
  const a = p.x / PITCH_W * m.fieldWidth + nearOf(m, cal), b = (p.y - MAP_HALF_Y) / 10 * cal.perMetre;
  return {x: cal.halfX + a * tx + b * nx, z: cal.halfZ + a * tz + b * nz};
}

/** How far along the pitch the camera is looking at `seconds`: where the
    middle of the picture meets the ground, from 0 at the camera's left
    dead-ball line to 1 at its right (unclamped). Lower in the picture if
    the middle is above the horizon; null if that is too. */
export function lookAlong(m: CameraModel, cal: Calibration, seconds: number): number | null {
  for(const v of [.55, .7, .85]){
    const g = m.toGround(seconds, .5, v);
    if(g) return groundToPitch(m, cal, g).y / PITCH_H;
  }
  return null;
}
