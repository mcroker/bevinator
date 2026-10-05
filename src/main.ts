import { mountApp } from './app';
import { joinSharing } from './sync/sync';
import { validId } from './ids';

/* A shared match lives in the address as #m=<code>, so reloading the page
   (or opening a link someone sent) follows it again. */
const setHash = (id: string | null) =>
  history.replaceState(null, '', location.pathname + location.search + (id ? '#m=' + id : ''));

mountApp({ root: document, onShareChange: setHash }).then(() => {
  const code = validId(location.hash.match(/^#m=(.+)$/)?.[1]);
  // Only a match that is gone loses the link; no signal keeps it for a reload.
  if(code) joinSharing(code).then(r => { if(r === 'missing') setHash(null); });
});
