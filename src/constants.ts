import type { KickOutcomeKey } from './types';
import { version } from '../package.json';

// The app's version, shown in the header badge (and the extension's
// manifest). Set it in package.json. Not the file format: that's FILE_VERSION.
export const APP_VERSION = version;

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
// Match files from the branded build open here. Since v13 they no longer
// open there.
export const FILE_FORMATS_ACCEPTED = ['live-tag','setmove-live-tag'];
// 13: event ids became strings (shared matches).
// 14: an event is a type plus an outcome and details (lineoutWon became
// lineout + won), so the outcome can be added after the match.
// Older builds can't open newer files; this build still reads theirs.
export const FILE_VERSION = 14;
