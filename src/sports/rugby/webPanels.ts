/* The web build's tagging tabs for rugby (ui/TagPanels.tsx draws them):
   per section, its cards, each naming its event types. Class names are
   styles.css's. */

import type { WebPanel } from '../types';
import type { Section } from '../../catalogue';

export const WEB_PANELS: Partial<Record<Section, WebPanel>> = {
  defence: {cards: [
    {cls: 'd-tackle', title: 'Tackles', types: ['tackle']},
    {cls: 'd-oppatt', title: 'Opposition Attack', types: ['oppCarry', 'oppLineBreak', 'entry22'], side: 'opp',
      tip: 'Gainline Conceded — the opposition carrier gets past the point of contact. No Gainline — the opposition carrier is stopped at or behind it; tag one or the other on every opposition carry so the percentage has a proper denominator. Opposition Line Break — they breach the defensive line entirely, usually 5m+ beyond it in open space; tag this in addition to Gainline Conceded. Their 22m Entry — the opposition brings the ball into the team\'s 22.'},
    {cls: 'd-papda', title: 'PAPDA Input — Defensive', types: ['oppPass'],
      tip: 'Opposition PAPDA = opposition passes ÷ team tackle attempts. Measures how aggressive the team\'s defence is.'},
    {cls: 'd-turn', title: 'Turnovers', types: ['turnover']},
    {cls: 'd-disc', title: 'Discipline', types: ['penalty', 'freeKick']},
  ]},
  attack: {cards: [
    {cls: 'a-carry', title: 'Carries & Gainline', types: ['carry']},
    {cls: 'a-break', title: 'Line Breaks', types: ['lineBreak'],
      tip: 'Ball carrier breaches the defensive line entirely — usually 5m+ beyond it in open space. Tag in addition to Gainline Made, not instead of it.'},
    {cls: 'a-hand', title: 'Handling Errors', types: ['handlingError'],
      tip: 'Knock-ons and forward passes — ball lost through handling rather than contact or turnover.'},
    {cls: 'a-entry', title: '22m Entries', types: ['entry22'], side: 'us',
      tip: 'Tag an entry here when the ball is carried into the opposition 22. Entries made by kicking are tagged as an outcome under Kick from Hand, so the two routes stay separate. Points per 22m entry is calculated on the two combined.'},
    {cls: 'a-papda', title: 'PAPDA Input — Attacking', types: ['ourPass', 'oppTackleAttempt'],
      tip: 'Team PAPDA = team passes ÷ opposition tackle attempts. Measures how much time the team gets on the ball.'},
  ]},
  setpiece: {cards: [
    {cls: 'sp-lineout', title: 'Lineout', types: ['lineout']},
    {cls: 'sp-scrum', title: 'Scrum', types: ['scrum']},
    {cls: 'sp-ko', title: 'Kick-offs & Drop-outs', types: ['kickOff', 'dropOut'],
      tip: 'A kick-off puts the ball live for ball-in-play time, so there\'s no need to mark it live as well.'},
    {cls: 'sp-kick', title: 'Kick from Hand', tag: 'KPAO', types: ['kick'],
      tip: 'Kicks from hand only — punts, box kicks, grubbers, chips and territorial clearances in open play. Place kicks and restarts are not tagged here; goal kicks are recorded under Scoring.'},
  ]},
  scoring: {spread: true, cards: [
    {score: 'us', types: ['try', 'conversion', 'ourPen'], side: 'us'},
    {score: 'opp', types: ['try', 'conversion', 'oppPen'], side: 'opp'},
  ]},
};
