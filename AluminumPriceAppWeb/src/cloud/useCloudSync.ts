// Keeps this device's data and the cloud in step, record by record.
//
// `base` is the last version both sides agreed on (path → hash), kept per user in localStorage:
//  - a record that differs from base here was edited on this device → it is sent to the cloud;
//  - a record that arrives from the cloud is applied, unless it was also edited here and not sent yet (then the
//    edit on this device is kept and sent, so the last save wins);
//  - first connection of a device: whatever is only here is uploaded, whatever is only in the cloud is
//    downloaded, and for a record on both sides the cloud copy wins. Nothing is deleted.
import { dedupeCatalog } from "../quote/dedupeCatalog";
import React from "react";
import type { AppState } from "../types";
import {
  applyRemoteChanges,
  flattenState,
  hashFlat,
  hashValue,
  localChanges,
  parsePath,
  type RecordPath,
  type RemoteChange,
} from "./syncModel";
import { cloudConfigured, deleteRecord, watchRecords, watchUser, writeRecord, type RecordsSnapshot } from "./firebase";

export type CloudStatus = "off" | "signed_out" | "connecting" | "synced" | "syncing" | "offline" | "error";

export type CloudSync = {
  status: CloudStatus;
  email: string | null;
  error: string | null;
  lastSyncedAt: number | null;
  /** Records waiting to reach the cloud. */
  pending: number;
};

const PUSH_DELAY_MS = 1200;

function deviceId(): string {
  try {
    let id = localStorage.getItem("cloud.device");
    if (!id) {
      id = (crypto.randomUUID?.() ?? String(Math.random()).slice(2)).slice(0, 12);
      localStorage.setItem("cloud.device", id);
    }
    return id;
  } catch {
    return "unknown";
  }
}

function loadBase(uid: string): { base: Map<RecordPath, string>; initialized: boolean } {
  try {
    const raw = localStorage.getItem(`cloud.base.${uid}`);
    if (raw) return { base: new Map(Object.entries(JSON.parse(raw) as Record<string, string>)), initialized: true };
  } catch {
    /* ignore */
  }
  return { base: new Map(), initialized: false };
}

function saveBase(uid: string, base: Map<RecordPath, string>) {
  try {
    localStorage.setItem(`cloud.base.${uid}`, JSON.stringify(Object.fromEntries(base)));
  } catch {
    /* ignore */
  }
}

export function useCloudSync({
  state,
  setState,
  ready,
  afterRemote,
  upgrade,
}: {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  /** The local data finished loading (desktop: the data file was read). Nothing is synced before. */
  ready: boolean;
  /** Adjust the state after cloud changes were applied (e.g. reload the open quotation). */
  afterRemote?: (prev: AppState, next: AppState, changedQuoteIds: Set<string>) => AppState;
  /**
   * Bring old data to a newer form (same object when nothing is left to do). Runs only on the server's latest data:
   * on an older copy the result would count as an edit made here and replace newer changes from another device.
   */
  upgrade?: (state: AppState) => AppState;
}): CloudSync {
  const configured = cloudConfigured();
  const [user, setUser] = React.useState<{ uid: string; email: string } | null>(null);
  const [status, setStatus] = React.useState<CloudStatus>(configured ? "connecting" : "off");
  const [error, setError] = React.useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<number | null>(null);
  const [pending, setPending] = React.useState(0);

  const stateRef = React.useRef(state);
  stateRef.current = state;
  const baseRef = React.useRef<Map<RecordPath, string>>(new Map());
  const partsRef = React.useRef<Map<RecordPath, number>>(new Map());
  const initializedRef = React.useRef(false);
  /** Before the first server answer: everything the cloud reported so far (path → value; undefined = deleted). */
  const initRecordsRef = React.useRef<Map<RecordPath, unknown>>(new Map());
  const pendingRef = React.useRef(0);
  const uidRef = React.useRef<string | null>(null);
  const afterRemoteRef = React.useRef(afterRemote);
  afterRemoteRef.current = afterRemote;
  const upgradeRef = React.useRef(upgrade);
  upgradeRef.current = upgrade;
  const device = React.useMemo(deviceId, []);

  const refreshStatus = React.useCallback(() => {
    setPending(pendingRef.current);
    if (!uidRef.current) return;
    if (pendingRef.current > 0) setStatus(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "syncing");
    else {
      setStatus("synced");
      setLastSyncedAt(Date.now());
    }
  }, []);

  // ---- Sign-in state ----
  React.useEffect(() => {
    if (!configured) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    watchUser((u) => {
      setUser(u ? { uid: u.uid, email: u.email ?? "" } : null);
      if (!u) setStatus("signed_out");
    })
      .then((f) => (cancelled ? f() : (unsub = f)))
      .catch((e) => {
        setStatus("error");
        setError(String((e as Error)?.message ?? e));
      });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [configured]);

  React.useEffect(() => {
    const onNet = () => refreshStatus();
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    return () => {
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
    };
  }, [refreshStatus]);

  // ---- Send this device's changes ----
  const push = React.useCallback(() => {
    const uid = uidRef.current;
    if (!uid || !initializedRef.current) return;
    const base = baseRef.current;
    const flat = flattenState(stateRef.current);
    const hashes = hashFlat(flat);
    const { upserts, deletes } = localChanges(hashes, base);
    if (!upserts.length && !deletes.length) return;
    for (const path of upserts) {
      const h = hashes.get(path)!;
      const before = base.get(path);
      base.set(path, h);
      pendingRef.current++;
      writeRecord(uid, path, flat.get(path), h, device, partsRef.current.get(path) ?? 0)
        .then((parts) => partsRef.current.set(path, parts))
        .catch((e) => {
          // Sent again on the next change.
          if (base.get(path) === h) {
            if (before === undefined) base.delete(path);
            else base.set(path, before);
          }
          setError(String((e as Error)?.message ?? e));
        })
        .finally(() => {
          pendingRef.current--;
          refreshStatus();
        });
    }
    for (const path of deletes) {
      base.delete(path);
      pendingRef.current++;
      deleteRecord(uid, path, partsRef.current.get(path) ?? 0)
        .catch((e) => setError(String((e as Error)?.message ?? e)))
        .finally(() => {
          pendingRef.current--;
          refreshStatus();
        });
    }
    saveBase(uid, base);
    refreshStatus();
  }, [device, refreshStatus]);

  const pushTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => {
    if (!user || !ready) return;
    if (pushTimer.current) clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(push, PUSH_DELAY_MS);
    return () => {
      if (pushTimer.current) clearTimeout(pushTimer.current);
    };
  }, [state, user, ready, push]);

  // ---- Receive changes from the cloud ----
  const applyRemote = React.useCallback((changes: RemoteChange[]) => {
    if (!changes.length) return;
    const uid = uidRef.current;
    setState((prev) => {
      // Merged copies from several devices can bring the same add-on / profile twice: keep one.
      let next = dedupeCatalog(applyRemoteChanges(prev, changes));
      const quoteIds = new Set(changes.map((c) => parsePath(c.path)).flatMap((p) => (p.kind === "list" && p.key === "quotes" ? [p.id] : [])));
      if (afterRemoteRef.current) next = afterRemoteRef.current(prev, next, quoteIds);
      // The applied records are now what both sides agree on.
      const flat = flattenState(next);
      for (const c of changes) {
        const v = flat.get(c.path);
        if (v === undefined) baseRef.current.delete(c.path);
        else baseRef.current.set(c.path, hashValue(v));
      }
      if (uid) saveBase(uid, baseRef.current);
      return next;
    });
  }, [setState]);

  const onSnapshot = React.useCallback(
    (snap: RecordsSnapshot) => {
      const parsed: RemoteChange[] = [];
      for (const { type, record } of snap.changes) {
        if (type === "delete") {
          parsed.push({ path: record.path, value: undefined });
          continue;
        }
        partsRef.current.set(record.path, record.parts);
        try {
          parsed.push({ path: record.path, value: JSON.parse(record.data) });
        } catch {
          /* a damaged record is skipped */
        }
      }
      const base = baseRef.current;

      if (!initializedRef.current) {
        const seen = initRecordsRef.current;
        for (const c of parsed) seen.set(c.path, c.value);
        // Wait for the server's answer: an empty offline cache does not mean an empty cloud.
        if (snap.fromCache) return;
        initializedRef.current = true;
        applyRemote([...seen].filter(([, value]) => value !== undefined).map(([path, value]) => ({ path, value })));
        seen.clear();
        setState((s) => upgradeRef.current?.(s) ?? s);
        refreshStatus();
        setTimeout(push, 0);
        return;
      }

      const local = hashFlat(flattenState(stateRef.current));
      const accepted: RemoteChange[] = [];
      for (const change of parsed) {
        const known = base.get(change.path);
        const localHash = local.get(change.path);
        const editedHere = localHash !== known;
        if (change.value === undefined) {
          if (known === undefined) continue;
          if (editedHere && localHash !== undefined) {
            base.delete(change.path); // edited here after it was deleted elsewhere: sent again
            continue;
          }
          accepted.push(change);
          continue;
        }
        const remoteHash = hashValue(change.value);
        if (remoteHash === localHash) {
          base.set(change.path, remoteHash);
          continue;
        }
        if (editedHere && known !== undefined) continue; // the edit here is newer and goes out next
        accepted.push(change);
      }
      applyRemote(accepted);
      if (!snap.fromCache) setState((s) => upgradeRef.current?.(s) ?? s);
      if (!pendingRef.current) {
        setStatus("synced");
        setLastSyncedAt(Date.now());
      }
    },
    [applyRemote, push, refreshStatus, setState]
  );

  React.useEffect(() => {
    if (!user || !ready) {
      uidRef.current = null;
      return;
    }
    uidRef.current = user.uid;
    const loaded = loadBase(user.uid);
    baseRef.current = loaded.base;
    initializedRef.current = loaded.initialized;
    initRecordsRef.current = new Map();
    setStatus("connecting");
    setError(null);
    let unsub: (() => void) | undefined;
    let cancelled = false;
    watchRecords(user.uid, onSnapshot, (e) => {
      setStatus("error");
      setError(String((e as Error)?.message ?? e));
    })
      .then((f) => (cancelled ? f() : (unsub = f)))
      .catch((e) => {
        setStatus("error");
        setError(String((e as Error)?.message ?? e));
      });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [user, ready, onSnapshot]);

  return { status, email: user?.email ?? null, error, lastSyncedAt, pending };
}
