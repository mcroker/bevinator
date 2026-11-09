/* The extension on a video source's page: the recording's sport first
   (boot.ts), then the Veo tab's app (veoTab.ts).

   The choice has to be synchronous: this is one IIFE, and Rollup inlines
   the import below, evaluating the app's modules straight after this
   file's own code, before any promise could resolve. So the sport is what
   this tab last found for the recording (veoSport.ts, in sessionStorage),
   else the default; then the recording's own sport is looked up (this
   browser's choice, else Veo's match data) and, if it differs, kept and
   the page reloaded into it, once. */

import { bootSport } from '../boot';
import { checkRecordingSport, lastRecordingSport, matchSlug } from './veoSport';

const slug = matchSlug();
bootSport(lastRecordingSport(slug));
void import('./veoTab');
checkRecordingSport(slug);
