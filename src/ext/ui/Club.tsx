/* The extension's link to the club: signed in, each recording is saved as
   the club's match for it (content.ts saveToClub). Sign-in is the Veo
   tab's (state.account), so the buttons run there from any window. */

import { state } from '../../state';
import { useStore } from '../../ui/hooks';
import { command } from '../../session/link';
import { SHARE_LABELS } from '../../sync/sync';
import { Info, Msg } from '../../ui/common';

export function ClubBar(){
  useStore();
  const a = state.account, sh = state.share;
  const [label, cls] = SHARE_LABELS[sh.status];
  const out = <button className="ghost" onClick={() => command('signOut')}>Sign out</button>;
  return <div className="sharebar on" id="shareBar">
    {a.status === 'in' ? <>
      <span className={'share-dot '+cls}>{sh.code ? label + (sh.status === 'error' && sh.error ? ' ('+sh.error+')' : '') : 'Opening the club\'s match…'}</span>
      <span>{a.email}</span>{out}
    </> : a.status === 'notMember' ? <>
      <span className="share-dot bad">{a.email} isn't on the club's list</span>{out}
    </> : a.status === 'loading' || a.status === 'checking' ? <span className="share-dot wait">Signing in…</span>
    : <>
      <span className="share-dot">{a.status === 'error' ? 'Sign-in failed ('+a.error+')' : 'Saved on this computer only'}</span>
      <button onClick={() => command('signIn')}>Sign in</button>
    </>}
    <Info left tip="Signed in with a Google account on the club's list, this recording is saved to the club as you tag, and anyone else on the list who opens it tags the same match. Signed out, it's kept on this computer."/>
    <Msg k="share"/>
  </div>;
}
