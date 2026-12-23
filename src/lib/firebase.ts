import {getApp, getApps, initializeApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {doc, getDocFromServer, getFirestore} from 'firebase/firestore';
import {firebaseConfig} from './firebaseConfig.ts';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// CRITICAL: Explicitly target the named Firestore database (eieil), never (default).
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const BOOTSTRAPPED_ADMIN_EMAIL = 'nithikorn2204@gmail.com';

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutFirebase() {
  return signOut(auth);
}

let connectionCheckStarted = false;

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // A permission-denied response still confirms live reachability to Firestore database eieil.
    return true;
  }
}

if (typeof window !== 'undefined' && !connectionCheckStarted) {
  connectionCheckStarted = true;
  void testConnection();
}
