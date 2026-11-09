import { padSocket, type FromPad, type PadLink, type ToPad } from '../padLink';
import { WINDOWS, isWinKind, type WinKind } from '../windowDefs';

/* The extension's service worker. It signs in to Google (below), relays
   the StreamDock pad (at the end), and opens a window detached
   from the Veo tab when asked (a content script can't open windows): the
   panel, the timeline, the keys, the video control or the stats. The window then talks to that tab directly,
   over a port. A detached window asks on the tab's behalf, so it names
   the tab; the Veo tab is the sender. */

chrome.runtime.onMessage.addListener((msg, sender) => {
  if(!msg || typeof msg.open !== 'string') return;
  const tab = typeof msg.tab === 'number' ? msg.tab : sender.tab?.id;
  if(tab === undefined) return;
  const kind: WinKind = isWinKind(msg.kind) ? msg.kind : 'panel';
  // Its sport: the window boots on it before it loads the app (panel.tsx).
  const sport = typeof msg.sport === 'string' && /^[a-z]{1,20}$/.test(msg.sport) ? '&sport='+msg.sport : '';
  const url = chrome.runtime.getURL('panel.html')+'?tab='+tab+'&slug='+encodeURIComponent(msg.open)+'&kind='+kind+sport;
  const size = WINDOWS[kind].size;
  // 'normal': from a full-screen Veo window (macOS), a new one would open
  // full screen too.
  if(size !== 'strip'){ chrome.windows.create({url, type: 'popup', state: 'normal', ...size}); return; }
  // Wide and short, along the bottom of the screen the tab is on. Chrome
  // refuses bounds it thinks are off screen (several monitors, a full-screen
  // window), so then open it without a position, as Detach does.
  chrome.windows.get(sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT).then(w => {
    const width = Math.min(Math.max(900, w.width ?? 1400), 2400), height = 380;
    return chrome.windows.create({url, type: 'popup', state: 'normal', width, height, left: w.left ?? 0, top: Math.max(0, (w.top ?? 0) + (w.height ?? 900) - height)});
  }).catch(e => {
    console.warn('Live Tag: timeline window bounds refused, opening unplaced', e);
    return chrome.windows.create({url, type: 'popup', state: 'normal', width: 1200, height: 380});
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

/* The StreamDock pad (ext/pad.ts, padLink.ts). Its plugin listens on this
   machine; the socket is here rather than in the Veo tab so Veo's page
   can't see it, and a page on Veo's site isn't asked about reaching this
   machine. Each Veo tab connects a port; the socket stays open (or keeps
   being tried, quietly) while one does. Only one tab has the pad: the one
   that last claimed it (opened, or came to the front), which then draws
   every key; presses go to it alone. */
const padPorts = new Set<chrome.runtime.Port>();
let padOwner: chrome.runtime.Port | null = null;
let pad: PadLink | null = null;
let padShape: FromPad | null = null;

function padClaim(port: chrome.runtime.Port | null){
  padOwner = port;
  if(port && padShape) port.postMessage(padShape);
}

chrome.runtime.onConnect.addListener(port => {
  if(port.name !== 'livetag-pad') return;
  padPorts.add(port);
  if(!pad){
    pad = padSocket();
    pad.onMessage(m => {
      if(m.t === 'pad'){ padShape = m; padOwner?.postMessage(m); }
      else if(m.t === 'press') padOwner?.postMessage(m);
      else { padShape = null; for(const p of padPorts) p.postMessage(m); }
    });
  }
  // Only a tab that's on show claims it (it says so, 'claim'): ports from
  // tabs behind reconnect whenever this worker restarts, and once took the
  // pad from the tab in use. With no owner yet, the first has it.
  if(!padOwner) padClaim(port);
  port.onMessage.addListener((m: {t?: string}) => {
    if(m?.t === 'claim') padClaim(port);
    else if(m?.t === 'keys' && port === padOwner) pad?.send(m as ToPad);
  });
  port.onDisconnect.addListener(() => {
    padPorts.delete(port);
    if(padOwner === port) padClaim([...padPorts].pop() ?? null);
    if(!padPorts.size){ pad?.close(); pad = null; padShape = null; }
  });
});
