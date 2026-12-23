import appletFirebaseConfig from '../../firebase-applet-config.json';

/**
 * Firebase Web SDK configuration bound to project "industrial-ridge-pskhn"
 * and named Firestore database "eieil".
 * Honors optional VITE_FIREBASE_* overrides (e.g. Railway / Vercel env vars)
 * while falling back directly to firebase-applet-config.json.
 */
export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
  databaseId: string;
}

const resolvedDatabaseId =
  import.meta.env.VITE_FIREBASE_DATABASE_ID ||
  appletFirebaseConfig.firestoreDatabaseId ||
  'eieil';

export const firebaseConfig: FirebaseClientConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || appletFirebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || appletFirebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || appletFirebaseConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || appletFirebaseConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || appletFirebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || appletFirebaseConfig.appId,
  firestoreDatabaseId: resolvedDatabaseId,
  databaseId: resolvedDatabaseId,
};

export function isFirebaseClientConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.projectId &&
      firebaseConfig.appId &&
      firebaseConfig.projectId !== 'remixed-project-id' &&
      firebaseConfig.firestoreDatabaseId !== 'remixed-firestore-database-id',
  );
}

export const FIRESTORE_COLLECTIONS = [
  'users',
  'repairs',
  'payments',
  'services',
  'settings',
  'auditLogs',
  'admins',
  'technicians',
] as const;
