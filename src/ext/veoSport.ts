/* A Veo recording's sport, for the Veo tab's boot (content.ts): this
   browser's choice for it (Setup's Set sport, or a match found to be of
   another sport), else what Veo's match data says (`sport: "football"`, in
   what a public viewer sees, so the page's cookie is enough: no token),
   else none (the default). Imports nothing of the app but the registry,
   as it runs before the sport is chosen.

   The boot has to choose synchronously (content.ts), so what was found
   last is kept in this tab's sessionStorage (`livetag-sport:<slug>`: only
   a sport's key, nothing of Veo's or the match's), and the lookup after
   the boot reloads the page if the recording turns out to be another. */

import { DEFAULT_SPORT, knownSport, pageSport, sportFromSource, type SportKey } from '../sports';

/** The recording's slug, from the address of Veo's match page. */
export function matchSlug(path = location.pathname): string | null {
  const m = path.match(/^\/matches\/([^/]+)/);
  return m ? m[1] : null;
}

/** Where this browser keeps a recording's sport (chrome.storage.local), and this tab its last lookup (sessionStorage). */
export const sportStoreKey = (slug: string) => 'livetag-sport:'+slug;

/** The sport this tab last found for the recording: what the boot runs on. */
export function lastRecordingSport(slug: string | null): SportKey | null {
  if(!slug) return null;
  try { return knownSport(sessionStorage.getItem(sportStoreKey(slug))); } catch { return null; }
}

/** The recording's sport: this browser's choice, else Veo's match data. */
export async function recordingSport(slug: string | null): Promise<SportKey | null> {
  if(!slug) return null;
  try {
    const k = knownSport((await chrome.storage.local.get(sportStoreKey(slug)))[sportStoreKey(slug)]);
    if(k) return k;
  } catch { /* no storage: ask Veo */ }
  try {
    const r = await fetch(location.origin+'/api/app/matches/'+encodeURIComponent(slug)+'/', {credentials: 'same-origin'});
    if(r.ok) return sportFromSource('veo', ((await r.json()) as {sport?: unknown} | null)?.sport);
  } catch { /* offline, or not a match: the default */ }
  return null;
}

/** Keep a recording's sport for the next boot (and, `chosen`, as this browser's choice), so a reload lands on it. */
export async function rememberSport(slug: string, key: SportKey, chosen = false){
  try { sessionStorage.setItem(sportStoreKey(slug), key); } catch { /* the lookup finds it again */ }
  if(chosen) await chrome.storage.local.set({[sportStoreKey(slug)]: key});
}

/** Look the recording's sport up; another than the page's is kept and the page reloaded into it. */
export function checkRecordingSport(slug: string | null){
  if(!slug) return;
  void recordingSport(slug).then(async k => {
    const key = k ?? DEFAULT_SPORT;
    if(key === pageSport()) return;
    await rememberSport(slug, key);
    // Only once it's kept, so the reload boots on it (else it would reload without end).
    if(lastRecordingSport(slug) === key) location.reload();
  });
}
