import type { KickOutcomeKey } from './types';

export const KICK_OUTCOMES: { key: KickOutcomeKey; name: string }[] = [
  {key:'entry22', name:'22m Entry'},
  {key:'territorialGain', name:'Territorial Gain'},
  {key:'turnoverWon', name:'Turnover Won'},
  {key:'points', name:'Points'},
  {key:'penaltyFor', name:'Penalty For'},
  {key:'oppError', name:'Opposition Error'},
  {key:'ballRetained', name:'Ball Retained'}
];

// Deliberately distinct from the branded build so the two tools do not
// overwrite each other's autosave in the same browser.
export const STORAGE_KEY = 'live_tag_unbranded_v12';
export const FILE_FORMAT = 'live-tag';
// Match files from the branded build open here, and vice versa.
export const FILE_FORMATS_ACCEPTED = ['live-tag','setmove-live-tag'];
export const FILE_VERSION = 12;
