/**
 * Firebase Web SDK configuration adapter for database "eiei".
 * Reads scoped public Firebase keys from Vite environment variables (.env).
 * When left empty, the app persists seamlessly to the local Express "eiei" JSON store.
 */
export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  databaseId: string;
}

export const firebaseConfig: FirebaseClientConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
  databaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || 'eiei',
};

export function isFirebaseClientConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
}

export const FIRESTORE_COLLECTIONS = [
  'users',
  'repairs',
  'payments',
  'services',
  'settings',
  'auditLogs',
] as const;
