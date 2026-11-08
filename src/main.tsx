import { createRoot } from 'react-dom/client';
import { startApp } from './app';
import { webListDefaults } from './listFilter';
import { joinSharing } from './sync/sync';
import { validId } from './ids';
import { state } from './state';
import { changed, subscribe } from './store';
import { isHost } from './session/link';
import { webSession } from './session/web';
import { EnvContext } from './ui/hooks';
import { WebApp } from './ui/WebApp';
import { StatsWindow } from './ui/StatsWindow';
import { SignInGate } from './ui/SignIn';
import { Home, setOpening } from './ui/Matches';
import { currentAccount, subscribeAccount, watchAccount } from './sync/account';

// No Confirm or Check here: Review shows every engine's suggestions to start with.
webListDefaults();

/* A shared match lives in the address as #m=<code>, so reloading the page
   (or opening a link someone sent) follows it again. */
const setHash = (id: string | null) =>
  history.replaceState(null, '', location.pathname + location.search + (id ? '#m=' + id : ''));

watchAccount();

webSession().then(session => startApp({ onShareChange: setHash, session })).then(() => {
  // ?kind=stats is the Stats window (Report's Open ⧉), following the match the others have open.
  const stats = new URLSearchParams(location.search).get('kind') === 'stats';
  createRoot(document.getElementById('root')!).render(<EnvContext.Provider value={{veo: false}}><SignInGate>
    {stats ? <StatsWindow/> : <Home><WebApp/></Home>}
  </SignInGate></EnvContext.Provider>);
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
