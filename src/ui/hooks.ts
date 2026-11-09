/* React's view of the store. `state` is one mutable object; components
   read it directly while rendering, and re-render whenever changed() is
   called (store.ts). The video (session/video.ts) has its own signal: it
   changes many times a second, and only what follows it re-renders. */

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { storeVersion, subscribe } from '../store';
import { subscribeVideo, videoVersion } from '../session/video';

/** Re-render on every change to `state`. Returns the version, for memos. */
export function useStore(): number {
  return useSyncExternalStore(subscribe, storeVersion);
}

/** Re-render on every change to the video's position or state. */
export function useVideo(): number {
  return useSyncExternalStore(subscribeVideo, videoVersion);
}

/** Re-render only when what `sel` picks from the video changes (a
    string, number or flag): not five times a second as it plays. */
export function useVideoSelect<T extends string | number | boolean | null>(sel: () => T): T {
  return useSyncExternalStore(subscribeVideo, sel);
}

/** Re-render every `ms` (the running clock, a playing video's time). */
export function useTick(ms: number, on = true){
  const [, set] = useState(0);
  useEffect(() => {
    if(!on) return;
    const id = setInterval(() => set(n => n + 1), ms);
    return () => clearInterval(id);
  }, [ms, on]);
}

/** Which build, and which window, this is. */
export interface Env {
  /** The Veo extension (a panel on Veo's page, or a window detached from it). */
  veo: boolean;
  /** This window is detached from the Veo tab. */
  detached?: boolean;
  /** Veo's camera data has loaded: placing on the video. */
}

export const EnvContext = createContext<Env>({veo: false});
export const useEnv = () => useContext(EnvContext);
