// The Firebase project the app syncs with (Firebase console → Project settings → Your apps → Web app → Config).
// These values identify the project; they are not secrets. Access to the data is controlled by the sign-in and by
// the rules in /firestore.rules (each signed-in user reads and writes only their own records).
export type FirebaseWebConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
};

/** Null until the project is set up: the app then works on this device only, as before. */
export const FIREBASE_CONFIG: FirebaseWebConfig | null = null;
