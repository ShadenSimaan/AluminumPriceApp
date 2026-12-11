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

/** Null = no cloud: the app then works on this device only. */
export const FIREBASE_CONFIG: FirebaseWebConfig | null = {
  apiKey: "AIzaSyBhcDH2onsMWKRnGC-qFlOrK3s0d3OCIKE",
  authDomain: "alum-simaan-app.firebaseapp.com",
  projectId: "alum-simaan-app",
  storageBucket: "alum-simaan-app.firebasestorage.app",
  messagingSenderId: "40203982589",
  appId: "1:40203982589:web:f69d4acd866cc8aad8d094",
};
