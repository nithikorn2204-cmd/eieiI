import {type User, onAuthStateChanged} from 'firebase/auth';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  auth,
  signInWithGoogle,
  signOutFirebase,
} from '../lib/firebase.ts';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isVerifiedAdmin: boolean;
  signingIn: boolean;
  firebaseProjectId: string;
  firebaseDatabaseId: string;
  signInGoogle: () => Promise<User | null>;
  signOutGoogle: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({children}: {children: ReactNode}) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInGoogle = useCallback(async () => {
    setSigningIn(true);
    try {
      const cred = await signInWithGoogle();
      return cred.user;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutGoogle = useCallback(async () => {
    await signOutFirebase();
  }, []);

  const isVerifiedAdmin = Boolean(
    user && user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL,
  );

  const value = useMemo<FirebaseContextValue>(
    () => ({
      user,
      authReady,
      isVerifiedAdmin,
      signingIn,
      firebaseProjectId: FIREBASE_PROJECT_ID,
      firebaseDatabaseId: FIREBASE_DATABASE_ID,
      signInGoogle,
      signOutGoogle,
    }),
    [user, authReady, isVerifiedAdmin, signingIn, signInGoogle, signOutGoogle],
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
