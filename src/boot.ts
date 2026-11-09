/* The page's sport, chosen before the app loads. A sport's data is read as
   the app's modules load (sports/index.ts), so each entry (main.tsx,
   ext/content.ts, ext/panel.tsx, dev/harness.tsx) works out the match's
   sport from what it has to hand (the address, a stored choice, the
   video source), boots on it here, and only then imports its app. A match
   found to be of another sport once it's loaded reloads the page into it
   (reloadInto). This module imports nothing of the app but the registry. */

import { DEFAULT_SPORT, onOtherSport, SPORTS, useSport, type SportKey } from './sports';

/** Choose the page's sport (null: the default). */
export function bootSport(key: SportKey | null){ useSport(SPORTS[key ?? DEFAULT_SPORT]); }

const AGAIN = 'livetag-sport-reload';

/** What a match of another sport does on this page: `go` records the
    sport where this entry's boot will find it (the address, a store) and
    reloads. One this build doesn't know is refused, with a word why. A
    second reload into the same sport within a few seconds is refused too,
    so a hint that didn't stick can't reload without end. */
export function reloadInto(go: (key: SportKey) => void | Promise<void>){
  onOtherSport(key => {
    if(!key){
      alert("This match is of a sport this version of Live Tag doesn't know. Update Live Tag, then open it again.");
      return;
    }
    try {
      const last = JSON.parse(sessionStorage.getItem(AGAIN) ?? 'null') as {key?: string; at?: number} | null;
      if(last?.key === key && Date.now() - (last.at ?? 0) < 5000){
        alert('This match is '+SPORTS[key].name+', but the page could not switch to it. Reload the page.');
        return;
      }
      sessionStorage.setItem(AGAIN, JSON.stringify({key, at: Date.now()}));
    } catch { /* no session storage: reload anyway */ }
    void Promise.resolve(go(key)).then(() => location.reload());
  });
}
