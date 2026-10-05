/* Firebase for shared matches. Nothing here runs until someone shares or
   joins a match, so a device that never shares makes no network calls.
   The SDK is bundled (static imports), keeping the build one offline file.
   No Analytics: it would load gtag from Google's CDN. */

import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore,
} from 'firebase/firestore';

/* Web config, not a secret: what protects the data is firestore.rules.
   The key has no HTTP-referrer restriction because the offline file is
   opened from file://, which sends no referrer. */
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
let ready: Promise<Firestore> | null = null;

/** Signed in (anonymously) and ready. The persistent cache keeps a shared
    match readable, and queues tags, while the signal drops pitch-side. */
export function firestore(): Promise<Firestore> {
  if(!ready){
    ready = (async () => {
      app = app || initializeApp(CONFIG);
      db = db || initializeFirestore(app, {
        localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()}),
        // An event tagged live has no videoTime key at all, but be safe.
        ignoreUndefinedProperties: true,
      });
      const auth = getAuth(app);
      await auth.authStateReady();
      if(!auth.currentUser) await signInAnonymously(auth);
      return db;
    })();
    // A failed sign-in (offline on first use) can be retried later.
    ready.catch(() => { ready = null; });
  }
  return ready;
}
