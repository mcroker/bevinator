/* The extension's way to open a window (windows.ts): a content script
   can't open one, so the Veo tab, and any window detached from it, asks
   the service worker (background.ts), naming the Veo tab the window will
   connect to. A window raises itself through chrome.windows, which needs
   no permission from an extension page. */

import type { WindowHost } from '../windows';
import { pageSport } from '../sports';

/** `tab`: the Veo tab's id, from a detached window (the Veo tab itself is the sender). */
export const extWindowHost = (slug: string, tab?: number): WindowHost => ({
  open: kind => { chrome.runtime.sendMessage({open: slug, kind, sport: pageSport(), ...(tab != null ? {tab} : {})}).catch(() => {}); },
  raise: () => {
    // Only an extension page has chrome.windows; the Veo tab is never asked to raise itself.
    chrome.windows?.getCurrent().then(w => { if(w.id != null) return chrome.windows.update(w.id, {focused: true}); }).catch(() => {});
  },
});
