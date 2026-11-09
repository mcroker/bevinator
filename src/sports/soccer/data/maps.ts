/* Football's pitch maps: the markers for drawing by hand, the maps a new
   match starts with, and the generated maps' symbols (logic/generated.ts;
   their keys are stored on their items). */

import type { GenTool, SportMaps } from '../../../sport-sdk/data';

export const GEN_TOOLS: GenTool[] = [
  {key: 'shotOn', name: 'Shot on target', shape: 'circle', colour: '#4EA72E'},
  {key: 'shotOff', name: 'Shot off target', shape: 'cross', colour: '#FF0000'},
  {key: 'shotBlocked', name: 'Shot blocked', shape: 'triangle', colour: '#E97132'},
  {key: 'shotOpp', name: 'Their shot', shape: 'circle', colour: '#A02B93'},
  {key: 'freeKickUs', name: 'Our free kick', shape: 'hept', colour: '#156082'},
  {key: 'freeKickOpp', name: 'Their free kick', shape: 'hept', colour: '#E97132'},
];

export const MAPS: SportMaps = {
  // Their keys are stored in maps' items: add freely, never rename.
  markers: [
    {key: 'shot',   name: 'Shot',   shape: 'circle',   colour: '#156082'},
    {key: 'foul',   name: 'Foul',   shape: 'cross',    colour: '#C00000'},
    {key: 'corner', name: 'Corner', shape: 'triangle', colour: '#E97132'},
    {key: 'setPiece', name: 'Free kick', shape: 'hept', colour: '#A02B93'},
    {key: 'player', name: 'Player', shape: 'circle',   colour: '#FFFF00'},
  ],
  defaults: ['Goals Scored', 'Goals Conceded'],
  generated: GEN_TOOLS,
};
