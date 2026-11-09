/* Football's pitch, in map units (sports/types.ts SportPitch): 105 × 68 m
   at 10 units a metre, centred in the 700 × 1200 frame every sport
   shares, our attack up (y = 75 the goal line we attack, 1125 ours;
   touchlines at x 10 and 690; halfway at 600). */

import type { SportPitch } from '../../../sport-sdk/data';

const TOP = 75, BOT = 1125, LEFT = 10, RIGHT = 690, MID_X = 350, HALF = 600;
const BOX = 165, BOX_W = 201.6;     // penalty area: 16.5 m deep, 40.32 m wide
const SIX = 55, SIX_W = 91.6;       // goal area: 5.5 m deep, 18.32 m wide
const SPOT = 110, R = 91.5;         // penalty spot 11 m; circle and arcs 9.15 m
const GOAL_W = 36.6, GOAL_D = 20;   // goal: 7.32 m wide, drawn 2 m behind the line
// The thirds Trace's zones use (zones.ts), drawn faint.
const THIRDS = [425, 775];

function markings(): string {
  const FIELD = '#F5F5F5', EDGE = '#9BA0A6', SOLID = '#A7A7A7', MID = '#C2C2C2', FAINT = '#CFCFCF';  // faint as rugby's 10 m lines
  const line = (x1: number, y1: number, x2: number, y2: number, c: string, w: number, dash?: string) =>
    '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+c+'" stroke-width="'+w+'"'+(dash ? ' stroke-dasharray="'+dash+'"' : '')+'/>';
  const rect = (x: number, y: number, w: number, h: number, c: string, sw: number) =>
    '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="none" stroke="'+c+'" stroke-width="'+sw+'"/>';
  const dot = (x: number, y: number) => '<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+SOLID+'"/>';

  let g = '<rect x="0" y="0" width="700" height="1200" fill="'+FIELD+'"/>';
  // touchlines and goal lines
  g += rect(LEFT, TOP, RIGHT - LEFT, BOT - TOP, EDGE, 2.5);
  // halfway, the centre circle and spot
  g += line(LEFT, HALF, RIGHT, HALF, MID, 2);
  g += '<circle cx="'+MID_X+'" cy="'+HALF+'" r="'+R+'" fill="none" stroke="'+MID+'" stroke-width="2"/>' + dot(MID_X, HALF);
  // the thirds, faint and dashed (not painted: Trace's zones)
  for(const y of THIRDS) g += line(LEFT, y, RIGHT, y, FAINT, 1.8, '22 16');
  // each end: penalty area, goal area, spot, arc, goal
  for(const [y0, dir] of [[TOP, 1], [BOT, -1]] as const){
    const box = dir > 0 ? y0 : y0 - BOX, six = dir > 0 ? y0 : y0 - SIX;
    g += rect(MID_X - BOX_W, box, BOX_W * 2, BOX, SOLID, 2);
    g += rect(MID_X - SIX_W, six, SIX_W * 2, SIX, SOLID, 2);
    const spot = y0 + dir * SPOT;
    g += dot(MID_X, spot);
    // The arc: the circle round the spot, outside the box.
    const edge = y0 + dir * BOX, dy = Math.abs(edge - spot), dx = Math.sqrt(R * R - dy * dy);
    g += '<path d="M '+(MID_X - dx)+' '+edge+' A '+R+' '+R+' 0 0 '+(dir > 0 ? 0 : 1)+' '+(MID_X + dx)+' '+edge+'" fill="none" stroke="'+SOLID+'" stroke-width="2"/>';
    g += rect(MID_X - GOAL_W, dir > 0 ? y0 - GOAL_D : y0, GOAL_W * 2, GOAL_D, EDGE, 2.4);
  }
  return g;
}

export const PITCH: SportPitch = {
  markings,
  // As drawn: goal lines, the boxes' edges, the thirds, halfway; touchlines and the boxes' sides.
  lines: {across: [TOP, TOP + SIX, TOP + BOX, ...THIRDS, HALF, BOT - BOX, BOT - SIX, BOT].sort((a, b) => a - b),
    along: [LEFT, MID_X - BOX_W, MID_X - SIX_W, MID_X + SIX_W, MID_X + BOX_W, RIGHT]},
  // The penalty area's edge either side of halfway: 52.5 − 16.5 = 36 m.
  landmark: {name: 'penalty area', metres: 36, y: [TOP + BOX, BOT - BOX]},
};
