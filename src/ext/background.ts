/* The extension's service worker. Its one job: open a window detached
   from the Veo tab when asked (a content script can't open windows): the
   panel, the timeline, the keys or the video control. The window then talks to that tab directly,
   over a port. A detached window asks on the tab's behalf, so it names
   the tab; the Veo tab is the sender. */

chrome.runtime.onMessage.addListener((msg, sender) => {
  if(!msg || typeof msg.open !== 'string') return;
  const tab = typeof msg.tab === 'number' ? msg.tab : sender.tab?.id;
  if(tab === undefined) return;
  const kind = ['timeline', 'keys', 'control'].includes(msg.kind) ? msg.kind as string : null;
  const url = chrome.runtime.getURL('panel.html')+'?tab='+tab+'&slug='+encodeURIComponent(msg.open)+(kind ? '&kind='+kind : '');
  if(kind === 'keys'){ chrome.windows.create({url, type: 'popup', width: 380, height: 620}); return; }
  if(kind === 'control'){ chrome.windows.create({url, type: 'popup', width: 480, height: 190}); return; }
  if(!kind){ chrome.windows.create({url, type: 'popup', width: 480, height: 1000}); return; }
  // Wide and short, along the bottom of the screen the tab is on. Chrome
  // refuses bounds it thinks are off screen (several monitors, a full-screen
  // window), so then open it without a position, as Detach does.
  chrome.windows.get(sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT).then(w => {
    const width = Math.min(Math.max(900, w.width ?? 1400), 2400), height = 380;
    return chrome.windows.create({url, type: 'popup', width, height, left: w.left ?? 0, top: Math.max(0, (w.top ?? 0) + (w.height ?? 900) - height)});
  }).catch(e => {
    console.warn('Live Tag: timeline window bounds refused, opening unplaced', e);
    return chrome.windows.create({url, type: 'popup', width: 1200, height: 380});
  }).catch(e => console.error('Live Tag: could not open the timeline window', e));
});
