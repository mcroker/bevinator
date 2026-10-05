/* The extension's service worker. Its one job: open a window detached
   from the Veo tab when asked (a content script can't open windows): the
   panel, or the timeline. The window then talks to that tab directly,
   over a port. A detached window asks on the tab's behalf, so it names
   the tab; the Veo tab is the sender. */

chrome.runtime.onMessage.addListener((msg, sender) => {
  if(!msg || typeof msg.open !== 'string') return;
  const tab = typeof msg.tab === 'number' ? msg.tab : sender.tab?.id;
  if(tab === undefined) return;
  const timeline = msg.kind === 'timeline';
  const url = chrome.runtime.getURL('panel.html')+'?tab='+tab+'&slug='+encodeURIComponent(msg.open)+(timeline ? '&kind=timeline' : '');
  if(!timeline){ chrome.windows.create({url, type: 'popup', width: 480, height: 1000}); return; }
  // Wide and short, along the bottom of the screen the tab is on.
  chrome.windows.get(sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT).then(w => {
    const width = Math.max(900, w.width ?? 1400), height = 380;
    chrome.windows.create({url, type: 'popup', width, height, left: w.left ?? 0, top: Math.max(0, (w.top ?? 0) + (w.height ?? 900) - height)});
  }).catch(() => chrome.windows.create({url, type: 'popup', width: 1400, height: 380}));
});
