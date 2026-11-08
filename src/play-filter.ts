/* What each pass plays (ext/play.ts does the playing). Here, apart from
   it, so review.ts can ask without importing the extension's passes. */

import { state, type PlayFilter, type View } from './state';

/* Each pass's own default, from its definition (ext/passes.ts PASS_DEFS);
   none on the web, where nothing plays a video. */
let DEFAULTS: Partial<Record<View, PlayFilter>> = {};
export function setPlayDefaults(d: Partial<Record<View, PlayFilter>>){ DEFAULTS = d; }

export const playFilter = (view: View = state.view): PlayFilter => state.play[view] ?? DEFAULTS[view] ?? 'all';
