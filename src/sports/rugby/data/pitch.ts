/* Rugby's pitch, in map units (sports/types.ts SportPitch): 700 across by
   1200 long at 10 units per metre, our attack up (y = 0 the dead-ball line
   we attack): try lines at 100 and 1100, the 22s at 320 and 880, halfway
   at 600. */

import type { SportPitch } from '../../../sport-sdk/data';

function markings(): string {
  /* Markings copied from the pitch graphic used in the reports:
       - touchlines, dead ball lines, try lines and 22s solid
       - halfway solid but lighter, 10m lines dashed
       - a dashed 5m line parallel to each try line
       - the 5m channels run the length of the pitch, dashed, and solid for
         the first five metres out from each try line
       - the 15m channels are NOT drawn through; they appear as short ticks
         where they cross each marking
       - distances read sideways, sitting below the line on the left of the
         pitch and above it on the right
     70m across by 120m long at 10 units per metre. */
  const FIELD = '#F5F5F5';
  const EDGE  = '#9BA0A6';
  const SOLID = '#A7A7A7';
  const MID   = '#C2C2C2';
  const FAINT = '#CFCFCF';
  const TXT   = '#8A8F96';

  const line = (x1: number, y1: number, x2: number, y2: number, c: string, w: number, dash?: string) =>
    '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+c+
    '" stroke-width="'+w+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';

  const TRY_T = 100, TRY_B = 1100;      // try lines
  const FIVE_T = 150, FIVE_B = 1050;    // 5m lines, parallel to the try lines
  const M22_T = 320, M22_B = 880;
  const M10_T = 500, M10_B = 700;
  const HALF = 600;
  const CH5 = [50, 650], CH15 = [150, 550];

  let g = '<rect x="0" y="0" width="700" height="1200" fill="'+FIELD+'"/>';

  // touchlines and dead ball lines
  g += line(1,0,1,1200,EDGE,2.5) + line(699,0,699,1200,EDGE,2.5);
  g += line(0,1,700,1,EDGE,2.5) + line(0,1199,700,1199,EDGE,2.5);

  // try lines, 22s, halfway, 10m lines
  g += line(0,TRY_T,700,TRY_T,SOLID,2.5) + line(0,TRY_B,700,TRY_B,SOLID,2.5);
  g += line(0,M22_T,700,M22_T,SOLID,2) + line(0,M22_B,700,M22_B,SOLID,2);
  g += line(0,HALF,700,HALF,MID,2);
  g += line(0,M10_T,700,M10_T,FAINT,1.8,'22 16') + line(0,M10_B,700,M10_B,FAINT,1.8,'22 16');

  // the 5m lines, dashed across the full width
  g += line(0,FIVE_T,700,FIVE_T,FAINT,1.8,'22 16') + line(0,FIVE_B,700,FIVE_B,FAINT,1.8,'22 16');

  // 5m channels: solid out to the 5m line, dashed the rest of the way
  CH5.forEach(x => {
    g += line(x,TRY_T,x,FIVE_T,SOLID,1.6) + line(x,FIVE_B,x,TRY_B,SOLID,1.6);
    g += line(x,FIVE_T,x,FIVE_B,FAINT,1.4,'16 18');
  });

  // 15m channels: solid out to the 5m line, then ticks only at each marking
  CH15.forEach(x => {
    g += line(x,TRY_T,x,FIVE_T,SOLID,1.6) + line(x,FIVE_B,x,TRY_B,SOLID,1.6);
    [M22_T,M10_T,HALF,M10_B,M22_B].forEach(y => { g += line(x,y-14,x,y+14,SOLID,1.6); });
  });

  // goal posts, standing on each try line
  const posts = (y: number, up: boolean) => {
    const top = y + (up ? -62 : 62), bar = y + (up ? -38 : 38);
    return line(322,y,322,top,EDGE,2.6) + line(378,y,378,top,EDGE,2.6) +
           line(322,bar,378,bar,EDGE,2.6);
  };
  g += posts(TRY_T,true) + posts(TRY_B,false);

  // distances: below the line on the left, above it on the right
  const mark = (y: number, t: string) => {
    const one = (x: number, ty: number) =>
      '<text x="'+x+'" y="'+ty+'" fill="'+TXT+'" font-size="20" font-family="Arial, Helvetica, sans-serif" text-anchor="middle" transform="rotate(-90 '+x+' '+ty+')">'+t+'</text>';
    return one(105, y+28) + one(595, y-28);
  };
  g += mark(M22_T,'22') + mark(M10_T,'10') + mark(HALF,'50') +
       mark(M10_B,'10') + mark(M22_B,'22');

  return g;
}

export const PITCH: SportPitch = {
  markings,
  // As drawn above: dead-ball lines, try lines, 5m lines, 22s, 10m lines, halfway; touchlines and channels.
  lines: {across: [0, 100, 150, 320, 500, 600, 700, 880, 1050, 1100, 1200], along: [0, 50, 150, 550, 650, 700]},
  landmark: {name: '22', metres: 28, y: [320, 880]},
};
