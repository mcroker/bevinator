/* Maps drawn from the tagged events rather than by hand: kicks (from →
   to), goal kicks (made / missed), penalties, ours and conceded (by the option taken) and
   restarts (where they landed). Built afresh whenever they're needed, so
   they always match the events; never stored or shared, and not editable.
   Whether each goes in the deck is a per-person choice (genInDeck). */

import { state } from '../state';
import type { MapItem, MarkerShape, PitchMap, TagEvent } from '../types';
import { attrOf, eventSide, isSuggested, locateSteps } from '../catalogue';
import { registerToolNames } from './tools';

export interface GenTool { key: string; name: string; shape?: MarkerShape; colour: string }

/* Their key names and looks; tools.ts looks names up here too. */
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

registerToolNames(Object.fromEntries(GEN_TOOLS.map(t => [t.key, t.name])));

export const isGenerated = (id: string | null | undefined) => !!id && id.startsWith('gen-');

const tool = (key: string) => GEN_TOOLS.find(t => t.key === key)!;
const marker = (e: TagEvent, key: string, p: {x: number; y: number}): MapItem =>
  ({id: 'g'+e.id, kind: 'marker', tool: key, shape: tool(key).shape ?? 'circle', colour: tool(key).colour, x: p.x, y: p.y});

export function generatedMaps(): PitchMap[] {
  // Only what Locate places (the catalogue's `locate`: our kicks,
  // penalties, …), so a map and its pass agree on what's in it.
  const evs = state.events.filter(e => !isSuggested(e) && locateSteps(e).length);
  const PEN: Record<string, string> = {shot: 'penShot', shotMissed: 'penShot', kick: 'penKick', kickMissed: 'penKick', tap: 'penTap', scrum: 'penScrum'};
  // By who conceded it (an unanswered side is on neither), marked by the
  // option the other side took.
  const pens = (id: string, name: string, by: 'us' | 'opp'): PitchMap => ({id, name, items: evs
    .filter(e => e.type === 'penalty' && e.pos && attrOf(e, 'side') === by && e.attrs?.option && PEN[e.attrs.option])
    .map(e => marker(e, PEN[e.attrs!.option], e.pos!))});
  const maps: PitchMap[] = [
    {id: 'gen-kicks', name: 'Kicks from hand', items: evs.filter(e => e.type === 'kick' && e.pos && e.end).map((e): MapItem =>
      ({id: 'g'+e.id, kind: 'line', tool: 'kick', colour: '#0D1B2A', x1: e.pos!.x, y1: e.pos!.y, x2: e.end!.x, y2: e.end!.y}))},
    // Ours: goal kicks, and conversions placed in Confirm or Details.
    {id: 'gen-goals', name: 'Goal kicks', items: evs.filter(e => (e.type === 'goalKick' || (e.type === 'conversion' && attrOf(e, 'side') === 'us')) && e.pos && e.outcome)
      .map(e => marker(e, e.outcome === 'made' ? 'goalMade' : 'goalMissed', e.pos!))},
    pens('gen-pens', 'Our penalties', 'opp'),
    pens('gen-pens-conceded', 'Penalties conceded', 'us'),
    {id: 'gen-restarts', name: 'Restarts', items: evs.filter(e => (e.type === 'kickOff' || e.type === 'dropOut') && e.end)
      .map(e => marker(e, eventSide(e) === 'opp' ? 'restartOpp' : 'restartUs', e.end!))},
  ];
  return maps.filter(m => m.items.length).map(m => ({...m, inDeck: state.genInDeck[m.id] !== false}));
}
