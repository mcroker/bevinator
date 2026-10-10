/* The club's matches are behind Google sign-in and the members list
   (sync/account.ts). Until both pass, this stands in for the app. */

import { useSyncExternalStore } from 'react';
import { accountVersion, currentAccount, signIn, signOut, subscribeAccount, type Account } from '../sync/account';

export function useAccount(): Account {
  useSyncExternalStore(subscribeAccount, accountVersion);
  return currentAccount();
}

const ERRORS: Record<string, string> = {
  'auth/popup-blocked': 'The browser blocked the sign-in window. Allow pop-ups for this site and try again.',
  'auth/network-request-failed': 'No connection. Sign-in needs a signal.',
  'auth/operation-not-allowed': 'Google sign-in isn\'t switched on for this project yet.',
  unavailable: 'No connection. Sign-in needs a signal.',
};

export function SignInGate({children}: {children: React.ReactNode}){
  const a = useAccount();
  if(a.status === 'in') return <>{children}</>;
  const who = a.email ? <p>Signed in as <b>{a.email}</b>.</p> : null;
  return <div className="signin card">
    <h1>Live Tag</h1>
    {a.status === 'loading' || a.status === 'checking' ? <p>Signing in…</p>
      : a.status === 'notMember' ? <>
        {who}
        <p>This account isn't on the club's list. Ask your Live Tag admin to add <b>{a.email}</b>.</p>
        <button className="ghost" onClick={() => signOut()}>Use another account</button>
      </>
      : <>
        {a.status === 'error' && <p className="signin-error">{ERRORS[a.error ?? ''] ?? 'Sign-in failed ('+a.error+').'}</p>}
        {who}
        <p>Sign in with the Google account your club added.</p>
        <button onClick={() => signIn()}>Sign in with Google</button>
        {a.email && <button className="ghost" onClick={() => signOut()}>Sign out</button>}
      </>}
  </div>;
}

/** Who's signed in, with sign out: in the share bar. */
export function AccountChip(){
  const a = useAccount();
  if(a.status !== 'in') return null;
  return <span className="account-chip">
    <span title={a.role === 'admin' ? 'Admin' : 'Coach'}>{a.name || a.email}</span>
    <button className="ghost" onClick={() => signOut()}>Sign out</button>
  </span>;
}
