/* Rugby's pitch maps: the markers for drawing by hand, the maps a new
   match starts with (sports/types.ts SportMaps). The maps drawn from the
   events are rugby's code, in ./generated.ts. */

import type { SportMaps } from '../../sport-sdk/data';

export const MAPS: SportMaps = {
  // Their keys are stored in maps' items: add freely, never rename.
  markers: [
    {key:'ruck',    name:'Ruck',    shape:'triangle', colour:'#156082'},
    {key:'scrum',   name:'Scrum',   shape:'diamond',  colour:'#E97132'},
    {key:'lineout', name:'Lineout', shape:'rect',     colour:'#A02B93'},
    {key:'penalty', name:'Penalty', shape:'hept',     colour:'#FF0000'},
    {key:'tackle',  name:'Tackle',  shape:'cross',    colour:'#C00000'},
    {key:'player',  name:'Player',  shape:'circle',   colour:'#FFFF00'}
  ],
  defaults: ['Tries Scored', 'Tries Conceded'],
};
