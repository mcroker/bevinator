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

/* Google sign-in for the club's matches (sync/account.ts). The Veo tab
   can't run Google's sign-in itself, and a login kept there would sit in
   Veo's storage, readable by Veo's scripts. So it asks here: Chrome's web
   sign-in flow (any Google account, not just Chrome's own), which comes
   back to https://<extension id>.chromiumapp.org/: that address must be
   an authorised redirect on the client below. The ID token it returns
   goes to the tab, which signs in to Firebase with it, in memory only.
   Silent (interactive false) on each load, with the last account as a
   hint; the button asks interactively. */
const CLIENT_ID = '1058679829113-vtb0ov2h9vu09bdttv509ch5gptcsqm9.apps.googleusercontent.com';
const HINT = 'livetag-account-hint';

async function googleIdToken(interactive: boolean): Promise<string> {
  const hint = (await chrome.storage.local.get(HINT))[HINT];
  const nonce = crypto.randomUUID();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'id_token', redirect_uri: chrome.identity.getRedirectURL(),
    scope: 'openid email profile', nonce, prompt: interactive ? 'select_account' : 'none',
    ...(typeof hint === 'string' && hint ? {login_hint: hint} : {}),
  }).toString();
  // Google's silent sign-in redirects back by script, after its own page
  // has loaded: wait for that rather than giving up on the first load.
  const back = await chrome.identity.launchWebAuthFlow({url: url.toString(), interactive,
    ...(interactive ? {} : {abortOnLoadForNonInteractive: false, timeoutMsForNonInteractive: 10_000})});
  const p = new URLSearchParams(new URL(back ?? '').hash.slice(1));
  const token = p.get('id_token');
  if(!token) throw new Error(p.get('error') || 'no token');
  // The token must be the answer to this request.
  const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  if(claims.nonce !== nonce) throw new Error('nonce mismatch');
  if(typeof claims.email === 'string') chrome.storage.local.set({[HINT]: claims.email});
  return token;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if(msg?.signIn){
    googleIdToken(!!msg.interactive).then(idToken => reply({idToken}), e => reply({error: String(e?.message ?? e)}));
    return true; // replies later
  }
  if(msg?.signOut){
    // Forget the hint, so the silent sign-in doesn't put the account straight back.
    chrome.storage.local.remove(HINT).then(() => reply({}));
    return true;
  }
});
