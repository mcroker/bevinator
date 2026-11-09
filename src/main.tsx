/* The web build's entry: the page's sport first (boot.ts), then the app
   (webMain.tsx). The sport is the address's (#m=<match>&s=<sport>, which
   the app keeps), else the one last used in this browser (Home's choice),
   else the default. */

import { bootSport, reloadInto } from './boot';
import { knownSport } from './sports';
import { hashParams, rememberWebSport, storedWebSport } from './webSport';

bootSport(knownSport(hashParams().get('s')) ?? storedWebSport());
// A match of another sport: into the address and this browser, and reload.
reloadInto(key => {
  rememberWebSport(key);
  const p = hashParams();
  if(p.get('m')){ p.set('s', key); history.replaceState(null, '', location.pathname+location.search+'#'+p.toString()); }
});
void import('./webMain');
