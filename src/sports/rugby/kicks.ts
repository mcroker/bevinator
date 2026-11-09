/* A kick from hand's good results (its `multi` outcomes in the catalogue,
   and a number each in the stats). Keys are stored on events: keep them. */

export type KickOutcomeKey =
  | 'entry22' | 'territorialGain' | 'turnoverWon' | 'points'
  | 'penaltyFor' | 'oppError' | 'ballRetained';

export const KICK_OUTCOMES: { key: KickOutcomeKey; name: string }[] = [
  {key:'entry22', name:'22m Entry'},
  {key:'territorialGain', name:'Territorial Gain'},
  {key:'turnoverWon', name:'Turnover Won'},
  {key:'points', name:'Points'},
  {key:'penaltyFor', name:'Penalty For'},
  {key:'oppError', name:'Opposition Error'},
  {key:'ballRetained', name:'Ball Retained'}
];
