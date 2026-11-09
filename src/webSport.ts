/* The web build's page sport, where its boot (main.tsx) finds it: the
   address (#m=<match>&s=<sport>) and this browser's last choice. Imports
   nothing of the app but the registry, as it runs before the sport is
   chosen. */

import { DEFAULT_SPORT, knownSport, pageSport, type SportKey } from './sports';

const KEY = 'livetag-sport';

/** The address's hash as parameters: m, the club match; s, its sport. */
export const hashParams = () => new URLSearchParams(location.hash.slice(1));

export function storedWebSport(): SportKey | null {
  try { return knownSport(localStorage.getItem(KEY)); } catch { return null; }
}
export function rememberWebSport(key: SportKey){
  try { localStorage.setItem(KEY, key); } catch { /* private window: the address still has it */ }
}

/** The hash for a club match on this page: its sport only when not the default. */
export const matchHash = (id: string | null) =>
  id ? '#m='+id+(pageSport() !== DEFAULT_SPORT ? '&s='+pageSport() : '') : '';
