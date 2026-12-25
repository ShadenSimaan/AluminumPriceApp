// Firebase (Auth + Firestore) for the cloud sync. Loaded on demand so the app starts as fast as before.
// Layout in Firestore:  users/{uid}/records/{docId}  { path, data, parts, hash, updatedAt, device }
//                        users/{uid}/parts/{docId}~{n} { data }   (only for records longer than PART_CHARS)
import type { FirebaseApp } from "firebase/app";
import type { Auth, User } from "firebase/auth";
import type { Firestore, Unsubscribe } from "firebase/firestore";
import { FIREBASE_CONFIG } from "./firebaseConfig";
import { docIdOf, splitParts, type RecordPath } from "./syncModel";

export const cloudConfigured = () => FIREBASE_CONFIG !== null;

type Sdk = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  authMod: typeof import("firebase/auth");
  fs: typeof import("firebase/firestore");
};
let sdkPromise: Promise<Sdk> | null = null;

export function loadSdk(): Promise<Sdk> {
  if (!FIREBASE_CONFIG) return Promise.reject(new Error("cloud not configured"));
  sdkPromise ??= (async () => {
    const [{ initializeApp }, authMod, fs] = await Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore")]);
    const app = initializeApp(FIREBASE_CONFIG!);
    const auth = authMod.getAuth(app);
    await authMod.setPersistence(auth, authMod.browserLocalPersistence);
    let db: Firestore;
    try {
      // Offline copy in IndexedDB: the app keeps working without internet and sends the changes later.
      db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
    } catch {
      db = fs.getFirestore(app);
    }
    return { app, auth, db, authMod, fs };
  })();
  return sdkPromise;
}

export async function watchUser(cb: (user: User | null) => void): Promise<Unsubscribe> {
  const { auth, authMod } = await loadSdk();
  return authMod.onAuthStateChanged(auth, cb);
}

export async function signIn(email: string, password: string): Promise<void> {
  const { auth, authMod } = await loadSdk();
  await authMod.signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signUp(email: string, password: string): Promise<void> {
  const { auth, authMod } = await loadSdk();
  await authMod.createUserWithEmailAndPassword(auth, email.trim(), password);
}

export async function resetPassword(email: string): Promise<void> {
  const { auth, authMod } = await loadSdk();
  await authMod.sendPasswordResetEmail(auth, email.trim());
}

export async function signOutCloud(): Promise<void> {
  const { auth, authMod } = await loadSdk();
  await authMod.signOut(auth);
}

/** Hebrew text for the sign-in errors people actually meet. */
export function authErrorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "אימייל או סיסמה שגויים";
  if (code.includes("email-already-in-use")) return "כבר יש חשבון עם האימייל הזה — התחברו במקום להירשם";
  if (code.includes("weak-password")) return "סיסמה חלשה — לפחות 6 תווים";
  if (code.includes("invalid-email")) return "כתובת אימייל לא תקינה";
  if (code.includes("network")) return "אין חיבור לאינטרנט";
  if (code.includes("too-many-requests")) return "יותר מדי ניסיונות — נסו שוב בעוד כמה דקות";
  if (code.includes("operation-not-allowed")) return "ההרשמה באימייל וסיסמה לא הופעלה בפרויקט Firebase";
  return "הפעולה נכשלה" + (code ? ` (${code})` : "");
}

export type RemoteRecord = { path: RecordPath; data: string; parts: number; hash: string; device?: string };
export type RecordsSnapshot = {
  /** Every record (first call) or only what changed (later calls). */
  changes: { type: "upsert" | "delete"; record: RemoteRecord }[];
  first: boolean;
  fromCache: boolean;
};

/** Live view of the user's records. Parts of long records are fetched before the record is reported. */
export async function watchRecords(uid: string, cb: (snap: RecordsSnapshot) => void, onError: (e: unknown) => void): Promise<Unsubscribe> {
  const { db, fs } = await loadSdk();
  let first = true;
  let lastFromCache: boolean | null = null;
  // Snapshots are handled one after another, even while the parts of a long record are being fetched.
  let chain: Promise<void> = Promise.resolve();
  return fs.onSnapshot(
    fs.collection(db, "users", uid, "records"),
    // Also told when the server confirmed that the offline copy is up to date (no record changed).
    { includeMetadataChanges: true },
    (snap) => {
      chain = chain.then(async () => {
      const changes: RecordsSnapshot["changes"] = [];
      for (const ch of snap.docChanges()) {
        const d = ch.doc.data() as Partial<RemoteRecord>;
        if (typeof d.path !== "string") continue;
        const record: RemoteRecord = { path: d.path, data: d.data ?? "", parts: d.parts ?? 0, hash: d.hash ?? "", device: d.device };
        if (ch.type === "removed") {
          changes.push({ type: "delete", record });
          continue;
        }
        if (record.parts > 1) {
          try {
            const texts = await Promise.all(
              Array.from({ length: record.parts }, (_, i) => fs.getDoc(fs.doc(db, "users", uid, "parts", `${ch.doc.id}~${i}`)).then((p) => (p.data()?.data as string) ?? ""))
            );
            record.data = texts.join("");
          } catch (e) {
            onError(e);
            continue;
          }
        }
        changes.push({ type: "upsert", record });
      }
      const fromCache = snap.metadata.fromCache;
      if (!changes.length && fromCache === lastFromCache) return;
      lastFromCache = fromCache;
      const wasFirst = first;
      first = false;
      cb({ changes, first: wasFirst, fromCache });
      });
    },
    onError
  );
}

/** Write one record (and its parts when it is long). Resolves when the server has it. */
export async function writeRecord(uid: string, path: RecordPath, value: unknown, hash: string, device: string, oldParts: number): Promise<number> {
  const { db, fs } = await loadSdk();
  const id = docIdOf(path);
  const text = JSON.stringify(value);
  const parts = splitParts(text);
  const batch = fs.writeBatch(db);
  if (parts.length > 1) parts.forEach((data, i) => batch.set(fs.doc(db, "users", uid, "parts", `${id}~${i}`), { data }));
  for (let i = parts.length > 1 ? parts.length : 0; i < oldParts; i++) batch.delete(fs.doc(db, "users", uid, "parts", `${id}~${i}`));
  batch.set(fs.doc(db, "users", uid, "records", id), {
    path,
    data: parts.length > 1 ? "" : text,
    parts: parts.length > 1 ? parts.length : 0,
    hash,
    device,
    updatedAt: fs.serverTimestamp(),
  });
  await batch.commit();
  return parts.length > 1 ? parts.length : 0;
}

export async function deleteRecord(uid: string, path: RecordPath, oldParts: number): Promise<void> {
  const { db, fs } = await loadSdk();
  const id = docIdOf(path);
  const batch = fs.writeBatch(db);
  batch.delete(fs.doc(db, "users", uid, "records", id));
  for (let i = 0; i < oldParts; i++) batch.delete(fs.doc(db, "users", uid, "parts", `${id}~${i}`));
  await batch.commit();
}
