/* What each pass plays (ext/play.ts does the playing). Here, apart from
   it, so review.ts can ask without importing the extension's passes. */

import { state, type PlayFilter, type View } from './state';

const DEFAULTS: Partial<Record<View, PlayFilter>> = {track: 'game', tag: 'live', review: 'queue', measure: 'queue', rucks: 'queue', players: 'queue'};

export const playFilter = (view: View = state.view): PlayFilter => state.play[view] ?? DEFAULTS[view] ?? 'all';
