/* The web build's tagging tabs for football (ui/TagPanels.tsx draws them):
   per section, its cards, each naming its event types. */

import type { WebPanel, Section } from '../../../sport-sdk/data';

export const WEB_PANELS: Partial<Record<Section, WebPanel>> = {
  attack: {cards: [
    {title: 'Passing', types: ['pass', 'cross']},
    {title: 'Shots', types: ['shot']},
    {title: 'Dribbles', types: ['dribble']},
  ]},
  defence: {cards: [
    {title: 'Tackles', types: ['tackle', 'interception']},
    {title: 'Clearances & Saves', types: ['clearance', 'save']},
  ]},
  setpiece: {cards: [
    {title: 'Restarts', types: ['kickOff', 'throwIn', 'corner', 'goalKick']},
    {title: 'Free Kicks & Penalties', types: ['freeKick', 'penalty']},
  ]},
  discipline: {cards: [
    {title: 'Discipline', types: ['foul', 'offside', 'card']},
  ]},
  scoring: {spread: true, cards: [
    {score: 'us', types: ['goal'], side: 'us'},
    {score: 'opp', types: ['goal'], side: 'opp'},
  ]},
};
