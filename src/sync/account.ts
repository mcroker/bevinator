/* Who is signed in, and whether they're on the club's list. A Google
   account opens the club's matches only with a `members/{email}` doc
   (firestore.rules); admins add people there. Per device, so it has its
   own signal rather than living in `state`. */

import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut as fbSignOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, firestore } from './firebase';
import type { AccountStatus } from '../state';

export type Role = 'admin' | 'coach';
export interface Account {
  status: AccountStatus;
  email?: string;
  name?: string;
  role?: Role;
  error?: string;
}

let account: Account = {status: 'loading'};
let version = 0;
const subs = new Set<() => void>();
function set(a: Account){
  account = a;
  version++;
  for(const fn of [...subs]) fn();
}

export const currentAccount = () => account;
export const accountVersion = () => version;
export function subscribeAccount(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

let watching = false;
/** Follow the sign-in, checking the club list on each change. */
export function watchAccount(){
  if(watching) return;
  watching = true;
  onAuthStateChanged(auth(), async user => {
    // An anonymous sign-in from an older build isn't an account.
    if(!user || user.isAnonymous || !user.email){ set({status: 'out'}); return; }
    const email = user.email.toLowerCase(), name = user.displayName ?? '';
    set({status: 'checking', email, name});
    try{
      const d = await getDoc(doc(await firestore(), 'members', email));
      const role: Role = d.get('role') === 'admin' ? 'admin' : 'coach';
      set(d.exists() ? {status: 'in', email, name, role} : {status: 'notMember', email, name});
    }catch(e){
      const code = (e as {code?: string})?.code || 'error';
      // The rules refuse the read to anyone not on the list.
      set(code === 'permission-denied' ? {status: 'notMember', email, name} : {status: 'error', email, name, error: code});
    }
  });
}

/* How this build signs in: the web app with Firebase's popup; the
   extension through its background worker (setSignIn, ext/content.ts). */
let signInWith = () => signInWithPopup(auth(), new GoogleAuthProvider()).then(() => {});
let signOutWith = () => fbSignOut(auth());
export function setSignIn(signIn: () => Promise<void>, signOut: () => Promise<void>){ signInWith = signIn; signOutWith = signOut; }

/** A Google ID token got elsewhere (the extension's background worker). */
export const signInWithIdToken = (token: string) => signInWithCredential(auth(), GoogleAuthProvider.credential(token)).then(() => {});

const QUIET = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'The user did not approve access.'];
export async function signIn(){
  try{ await signInWith(); }
  catch(e){
    const code = (e as {code?: string})?.code || (e as Error)?.message || 'error';
    // Closing the popup isn't an error worth showing.
    if(!QUIET.includes(code)) set({...account, status: 'error', error: code});
  }
}

export const signOut = () => signOutWith();
