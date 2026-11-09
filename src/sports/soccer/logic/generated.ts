/* Football's maps drawn from the tagged events (maps/generated.ts): our
   shots by outcome, theirs, and free kicks by who took them. */

import { attrOf, type MapItem, type PitchMap, type TagEvent } from '../../../sport-sdk';
import { GEN_TOOLS } from '../data/maps';

const tool = (key: string) => GEN_TOOLS.find(t => t.key === key)!;
const marker = (e: TagEvent, key: string, p: {x: number; y: number}): MapItem =>
  ({id: 'g'+e.id, kind: 'marker', tool: key, shape: tool(key).shape ?? 'circle', colour: tool(key).colour, x: p.x, y: p.y});

const SHOT: Record<string, string> = {onTarget: 'shotOn', offTarget: 'shotOff', blocked: 'shotBlocked'};

/** The maps from these events (placed in Details, not suggestions), empty ones included. */
export function soccerGeneratedMaps(evs: TagEvent[]): PitchMap[] {
  return [
    {id: 'gen-shots', name: 'Our shots', items: evs.filter(e => e.type === 'shot' && e.pos && attrOf(e, 'side') === 'us' && e.outcome && SHOT[e.outcome])
      .map(e => marker(e, SHOT[e.outcome!], e.pos!))},
    {id: 'gen-shots-opp', name: 'Their shots', items: evs.filter(e => e.type === 'shot' && e.pos && attrOf(e, 'side') === 'opp').map(e => marker(e, 'shotOpp', e.pos!))},
    {id: 'gen-freekicks', name: 'Free kicks', items: evs.filter(e => e.type === 'freeKick' && e.pos && attrOf(e, 'side'))
      .map(e => marker(e, attrOf(e, 'side') === 'opp' ? 'freeKickOpp' : 'freeKickUs', e.pos!))},
  ];
}
