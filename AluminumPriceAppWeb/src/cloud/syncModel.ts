// What is shared between devices, and how one app state becomes cloud records and back.
// Pure functions (no Firebase here) so the rules are tested in __tests__/syncModel.test.ts.
//
// Every customer, quotation, supplier request, profile, add-on, company and production job is its own record
// ("quotes/<id>"); the other shared settings are one record each ("state/<key>"). What belongs to one device stays
// local: the open document, screen state, the PDF folder, the market-check API keys and its cache, the RFQ draft.
import type { AppState } from "../types";

/** Never leaves the device. */
export const DEVICE_ONLY_KEYS = new Set<string>(["current", "ui", "pdfSaveFolder", "rfqDraft", "marketSettings", "marketCache", "savedAt", "numberingVersion"]);

/** Lists stored one record per item (each item has a string id). */
export const RECORD_LISTS = ["customers", "quotes", "supplierRequests", "profiles", "addons", "manufacturers"] as const;

export type RecordPath = string;
/** path → the record's value (plain JSON data). */
export type FlatState = Map<RecordPath, unknown>;

const PROJECTS = "production.projects";

/** "quotes/abc" → { kind: "list", key: "quotes", id: "abc" } */
export function parsePath(path: RecordPath):
  | { kind: "list"; key: string; id: string }
  | { kind: "project"; id: string }
  | { kind: "value"; key: string } {
  const slash = path.indexOf("/");
  const head = path.slice(0, slash);
  const tail = path.slice(slash + 1);
  if (head === "state") return { kind: "value", key: tail };
  if (head === PROJECTS) return { kind: "project", id: tail };
  return { kind: "list", key: head, id: tail };
}

/** Split the shared part of the app state into records. */
export function flattenState(state: AppState): FlatState {
  const out: FlatState = new Map();
  const s = state as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(s)) {
    if (DEVICE_ONLY_KEYS.has(key) || value === undefined) continue;
    if ((RECORD_LISTS as readonly string[]).includes(key) && Array.isArray(value)) {
      for (const item of value) {
        const id = item && typeof item === "object" ? (item as { id?: unknown }).id : undefined;
        if (typeof id === "string" && id) out.set(`${key}/${id}`, item);
      }
      continue;
    }
    if (key === "production" && value && typeof value === "object") {
      const { projects, ...rest } = value as { projects?: Record<string, unknown> } & Record<string, unknown>;
      for (const [id, project] of Object.entries(projects ?? {})) out.set(`${PROJECTS}/${id}`, project);
      for (const [k, v] of Object.entries(rest)) if (v !== undefined) out.set(`state/production.${k}`, v);
      continue;
    }
    out.set(`state/${key}`, value);
  }
  return out;
}

/** JSON with sorted keys, so the same data always gives the same text (and hash). */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : stableStringify(v))).join(",")}]`;
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`).join(",")}}`;
}

/** cyrb53: a fast 53-bit string hash, written as base 36. */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Records are immutable between edits, so each object's hash is computed once. */
const hashCache = new WeakMap<object, string>();
export function hashValue(value: unknown): string {
  if (value && typeof value === "object") {
    const cached = hashCache.get(value);
    if (cached) return cached;
    const h = hashText(stableStringify(value));
    hashCache.set(value, h);
    return h;
  }
  return hashText(stableStringify(value));
}

export function hashFlat(flat: FlatState): Map<RecordPath, string> {
  const out = new Map<RecordPath, string>();
  for (const [path, value] of flat) out.set(path, hashValue(value));
  return out;
}

export type LocalChanges = { upserts: RecordPath[]; deletes: RecordPath[] };

/** What this device changed since the last state both sides agreed on (`base`: path → hash). */
export function localChanges(current: Map<RecordPath, string>, base: Map<RecordPath, string>): LocalChanges {
  const upserts: RecordPath[] = [];
  const deletes: RecordPath[] = [];
  for (const [path, h] of current) if (base.get(path) !== h) upserts.push(path);
  for (const path of base.keys()) if (!current.has(path)) deletes.push(path);
  return { upserts, deletes };
}

/** A change that arrived from the cloud: the record's new value, or undefined when it was deleted. */
export type RemoteChange = { path: RecordPath; value: unknown | undefined };

/** Counters such as nextQuoteNumber never go back: two devices that each made a quote keep the higher number. */
function mergeValue(key: string, local: unknown, remote: unknown): unknown {
  if (/^next[A-Z]/.test(key) && typeof local === "number" && typeof remote === "number") return Math.max(local, remote);
  return remote;
}

/** Apply cloud changes to the app state (lists keep their order; new items are added at the end). */
export function applyRemoteChanges(state: AppState, changes: RemoteChange[]): AppState {
  if (!changes.length) return state;
  const next = { ...(state as unknown as Record<string, unknown>) };
  const lists = new Map<string, unknown[]>();
  const listOf = (key: string) => {
    let list = lists.get(key);
    if (!list) {
      list = Array.isArray(next[key]) ? [...(next[key] as unknown[])] : [];
      lists.set(key, list);
    }
    return list;
  };
  let production = next.production as { projects?: Record<string, unknown> } & Record<string, unknown>;
  let projects: Record<string, unknown> | null = null;
  for (const { path, value } of changes) {
    const p = parsePath(path);
    if (p.kind === "list") {
      if (DEVICE_ONLY_KEYS.has(p.key)) continue;
      const list = listOf(p.key);
      const at = list.findIndex((item) => (item as { id?: string })?.id === p.id);
      if (value === undefined) {
        if (at >= 0) list.splice(at, 1);
      } else if (at >= 0) list[at] = value;
      else list.push(value);
    } else if (p.kind === "project") {
      projects ??= { ...(production?.projects ?? {}) };
      if (value === undefined) delete projects[p.id];
      else projects[p.id] = value;
    } else if (p.key.startsWith("production.")) {
      const k = p.key.slice("production.".length);
      production = { ...production, [k]: value === undefined ? production?.[k] : value };
    } else if (!DEVICE_ONLY_KEYS.has(p.key)) {
      if (value === undefined) delete next[p.key];
      else next[p.key] = mergeValue(p.key, next[p.key], value);
    }
  }
  for (const [key, list] of lists) next[key] = list;
  if (projects) production = { ...production, projects };
  next.production = production;
  return next as unknown as AppState;
}

/** Firestore document ids cannot hold "/": "quotes/abc" ↔ "quotes~abc". */
export const docIdOf = (path: RecordPath) => path.replace(/\//g, "~");
export const pathOfDocId = (id: string) => id.replace("~", "/");

/** Firestore keeps a document under 1 MiB; long records are cut into parts of this many characters. */
export const PART_CHARS = 250_000;

export function splitParts(text: string): string[] {
  if (text.length <= PART_CHARS) return [text];
  const parts: string[] = [];
  for (let i = 0; i < text.length; i += PART_CHARS) parts.push(text.slice(i, i + PART_CHARS));
  return parts;
}
