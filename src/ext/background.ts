/* The extension's service worker. Its one job: open the detached panel
   when the Veo tab asks (a content script can't open windows). The
   window then talks to that tab directly, over a port. */

chrome.runtime.onMessage.addListener((msg, sender) => {
  const tab = sender.tab?.id;
  if(!msg || typeof msg.open !== 'string' || tab === undefined) return;
  const url = chrome.runtime.getURL('panel.html')+'?tab='+tab+'&slug='+encodeURIComponent(msg.open);
  chrome.windows.create({url, type: 'popup', width: 480, height: 1000});
});
