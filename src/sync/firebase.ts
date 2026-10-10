/* Firebase: the club's matches, behind Google sign-in. Who may open them
   is the `members` list (account.ts, firestore.rules). The SDK is bundled
   (static imports). No Analytics: it would load gtag from Google's CDN. */

import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, inMemoryPersistence, initializeAuth, type Auth } from 'firebase/auth';
import {
  initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager, type Firestore,
} from 'firebase/firestore';

/* Web config, not a secret: what protects the data is firestore.rules. */
const CONFIG = {
  apiKey: 'AIzaSyC-w12VABG94-gV2s7LSD4MKt5JpP6JHEE',
  authDomain: 'livetag-4fe27.firebaseapp.com',
  projectId: 'livetag-4fe27',
  storageBucket: 'livetag-4fe27.firebasestorage.app',
  messagingSenderId: '1058679829113',
  appId: '1:1058679829113:web:f6ac22a08c982498659aa8',
};

let app: FirebaseApp | null = null;
let db: Firestore | null = null;

const firebaseApp = () => app = app || initializeApp(CONFIG);

let authInst: Auth | null = null;
export const auth = (): Auth => authInst = authInst || getAuth(firebaseApp());

/* The extension's Veo tab keeps the login and Firestore's cache in memory,
   never in Veo's storage, where Veo's own scripts could read them. A
   shared cache there would also tie Veo tabs together: only one of them
   talks to the server, and an old or signed-out one strands the others'
   writes. The extension's own autosave (chrome.storage) is the local copy. */
let inMemory = false;
/** Before anything else touches auth or Firestore. */
export function memoryAuth(){
  inMemory = true;
  authInst = authInst || initializeAuth(firebaseApp(), {persistence: inMemoryPersistence});
}

/** Firestore, once someone is signed in. The persistent cache keeps a
    match readable, and queues tags, while the signal drops pitch-side.
    Signed out, it fails ('unauthenticated'): the match stays local. */
export async function firestore(): Promise<Firestore> {
  const a = auth();
  await a.authStateReady();
  if(!a.currentUser) throw Object.assign(new Error('Not signed in'), {code: 'unauthenticated'});
  return db = db || initializeFirestore(firebaseApp(), {
    localCache: inMemory ? memoryLocalCache() : persistentLocalCache({tabManager: persistentMultipleTabManager()}),
    // An event tagged live has no videoTime key at all, but be safe.
    ignoreUndefinedProperties: true,
  });
}
