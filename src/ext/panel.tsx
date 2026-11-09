/* A window detached from the Veo tab: its sport first (boot.ts), from the
   address the tab opened it with (?sport=), then the window's app
   (panelApp.tsx). A match of another sport (the tab's, once it syncs)
   puts that in the address and reloads. */

import { bootSport, reloadInto } from '../boot';
import { knownSport } from '../sports';

bootSport(knownSport(new URLSearchParams(location.search).get('sport')));
reloadInto(key => {
  const u = new URL(location.href);
  u.searchParams.set('sport', key);
  history.replaceState(null, '', u.toString());
});
void import('./panelApp');
