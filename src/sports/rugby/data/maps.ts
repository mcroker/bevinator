/* Rugby's pitch maps: the markers for drawing by hand, the maps a new
   match starts with (sports/types.ts SportMaps). The maps drawn from the
   events are rugby's code, in ./generated.ts. */

import type { GenTool, SportMaps } from '../../../sport-sdk/data';

/* The generated maps' symbols (generated.ts): their keys are stored on their items. */
export const GEN_TOOLS: GenTool[] = [
  {key: 'goalMade', name: 'Goal kick made', shape: 'circle', colour: '#4EA72E'},
  {key: 'goalMissed', name: 'Goal kick missed', shape: 'cross', colour: '#FF0000'},
  {key: 'penShot', name: 'Penalty: shot at goal', shape: 'hept', colour: '#4EA72E'},
  {key: 'penKick', name: 'Penalty: kick to touch', shape: 'hept', colour: '#156082'},
  {key: 'penTap', name: 'Penalty: tap', shape: 'hept', colour: '#E97132'},
  {key: 'penScrum', name: 'Penalty: scrum', shape: 'hept', colour: '#A02B93'},
  {key: 'restartUs', name: 'Our restart landed', shape: 'circle', colour: '#156082'},
  {key: 'restartOpp', name: 'Their restart landed', shape: 'circle', colour: '#E97132'},
];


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
  generated: GEN_TOOLS,
};
