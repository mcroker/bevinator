import { createRoot } from 'react-dom/client';
import { startApp } from './app';
import { joinSharing } from './sync/sync';
import { validId } from './ids';
import { state } from './state';
import { changed, subscribe } from './store';
import { isHost } from './session/link';
import { webSession } from './session/web';
import { EnvContext } from './ui/hooks';
import { WebApp } from './ui/WebApp';
import { SignInGate } from './ui/SignIn';
import { Home, setOpening } from './ui/Matches';
import { currentAccount, subscribeAccount, watchAccount } from './sync/account';

/* A shared match lives in the address as #m=<code>, so reloading the page
   (or opening a link someone sent) follows it again. */
const setHash = (id: string | null) =>
  history.replaceState(null, '', location.pathname + location.search + (id ? '#m=' + id : ''));

watchAccount();

webSession().then(session => startApp({ onShareChange: setHash, session })).then(() => {
  createRoot(document.getElementById('root')!).render(<EnvContext.Provider value={{veo: false}}><SignInGate><Home><WebApp/></Home></SignInGate></EnvContext.Provider>);
  // Every window's address follows the match the host is sharing.
  // A window that opened onto a match (New window) shows its link too.
  let shown = state.share.code;
  if(shown) setHash(shown);
  subscribe(() => { if(state.share.code !== shown){ shown = state.share.code; setHash(shown); } });
  if(!isHost()) return;
  const code = validId(location.hash.match(/^#m=(.+)$/)?.[1]);
  if(!code) return;
  setOpening(true);
  // Once signed in and on the club's list: the rules refuse anyone else.
  const join = () => {
    if(currentAccount().status !== 'in') return;
    off();
    // Only a match that is gone loses the link; no signal keeps it for a reload.
    joinSharing(code).then(r => {
      if(r === 'missing') setHash(null);
      setOpening(false);
      changed();
    });
  };
  const off = subscribeAccount(join);
  join();
});
