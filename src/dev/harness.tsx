/* Dev only: the harness (harnessApp.tsx) on the sport its address names
   (/harness.html?sport=<sport>, else the default; boot.ts), as each build
   chooses it before it loads the app. Its windows open on the same sport;
   one that finds the match is of another puts it in its address and reloads. */

import { bootSport, reloadInto } from '../boot';
import { knownSport } from '../sports';

bootSport(knownSport(new URLSearchParams(location.search).get('sport')));
reloadInto(key => {
  const u = new URL(location.href);
  u.searchParams.set('sport', key);
  history.replaceState(null, '', u.toString());
});
void import('./harnessApp');
