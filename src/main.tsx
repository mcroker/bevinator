import { createRoot } from 'react-dom/client';
import { startApp } from './app';
import { joinSharing } from './sync/sync';
import { validId } from './ids';
import { state } from './state';
import { subscribe } from './store';
import { isHost } from './session/link';
import { webSession } from './session/web';
import { EnvContext } from './ui/hooks';
import { WebApp } from './ui/WebApp';

/* A shared match lives in the address as #m=<code>, so reloading the page
   (or opening a link someone sent) follows it again. */
const setHash = (id: string | null) =>
  history.replaceState(null, '', location.pathname + location.search + (id ? '#m=' + id : ''));

webSession().then(session => startApp({ onShareChange: setHash, session })).then(() => {
  createRoot(document.getElementById('root')!).render(<EnvContext.Provider value={{veo: false}}><WebApp/></EnvContext.Provider>);
  // Every window's address follows the match the host is sharing.
  let shown = state.share.code;
  subscribe(() => { if(state.share.code !== shown){ shown = state.share.code; setHash(shown); } });
  if(!isHost()) return;
  const code = validId(location.hash.match(/^#m=(.+)$/)?.[1]);
  // Only a match that is gone loses the link; no signal keeps it for a reload.
  if(code) joinSharing(code).then(r => { if(r === 'missing') setHash(null); });
});
