import { describe, expect, it } from "vitest";
import type { AppState } from "../../types";
import { applyRemoteChanges, flattenState, hashFlat, hashValue, localChanges, splitParts, PART_CHARS, stableStringify } from "../syncModel";

const state = (over: Record<string, unknown> = {}): AppState =>
  ({
    customers: [{ id: "c1", name: "כהן" }],
    quotes: [{ id: "q1", customerId: "c1", items: [] }],
    profiles: [],
    manufacturers: [],
    addons: [],
    supplierRequests: [],
    current: { quoteId: "q1" },
    ui: { tab: "quote" },
    marketSettings: { apiKey: "secret" },
    marketCache: {},
    rfqDraft: null,
    pdfSaveFolder: "C:/pdf",
    nextQuoteNumber: 5,
    production: { settings: { a: 1 }, projects: { q1: { quoteId: "q1" } } },
    ...over,
  }) as unknown as AppState;

describe("flattenState", () => {
  it("makes one record per item and keeps device-only data out", () => {
    const flat = flattenState(state());
    expect([...flat.keys()].sort()).toEqual(
      ["customers/c1", "quotes/q1", "production.projects/q1", "state/production.settings", "state/nextQuoteNumber"].sort()
    );
    expect(JSON.stringify([...flat.values()])).not.toContain("secret");
  });
});

describe("hashing", () => {
  it("ignores key order", () => {
    expect(stableStringify({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(stableStringify({ a: [1, { c: 3, d: 2 }], b: 1 }));
    expect(hashValue({ x: 1, y: 2 })).toBe(hashValue({ y: 2, x: 1 }));
    expect(hashValue({ x: 1 })).not.toBe(hashValue({ x: 2 }));
  });
});

describe("localChanges", () => {
  it("finds edits, new records and deletions since the agreed version", () => {
    const base = hashFlat(flattenState(state()));
    const edited = state({ customers: [{ id: "c1", name: "כהן בע״מ" }, { id: "c2", name: "לוי" }], quotes: [] });
    const { upserts, deletes } = localChanges(hashFlat(flattenState(edited)), base);
    expect(upserts.sort()).toEqual(["customers/c1", "customers/c2"]);
    expect(deletes).toEqual(["quotes/q1"]);
  });
});

describe("applyRemoteChanges", () => {
  it("updates, adds and removes records without touching device-only data", () => {
    const next = applyRemoteChanges(state(), [
      { path: "customers/c1", value: { id: "c1", name: "חדש" } },
      { path: "customers/c9", value: { id: "c9", name: "נוסף" } },
      { path: "quotes/q1", value: undefined },
      { path: "production.projects/q2", value: { quoteId: "q2" } },
      { path: "state/production.settings", value: { a: 2 } },
    ]);
    expect(next.customers.map((c) => c.name)).toEqual(["חדש", "נוסף"]);
    expect(next.quotes).toEqual([]);
    expect(Object.keys(next.production.projects).sort()).toEqual(["q1", "q2"]);
    expect((next.production.settings as unknown as { a: number }).a).toBe(2);
    expect(next.pdfSaveFolder).toBe("C:/pdf");
    expect(next.current).toEqual({ quoteId: "q1" });
  });

  it("keeps the higher document counter", () => {
    expect(applyRemoteChanges(state(), [{ path: "state/nextQuoteNumber", value: 3 }]).nextQuoteNumber).toBe(5);
    expect(applyRemoteChanges(state(), [{ path: "state/nextQuoteNumber", value: 9 }]).nextQuoteNumber).toBe(9);
  });

  it("round-trips: what one device flattens, another device rebuilds", () => {
    const a = state({ customers: [{ id: "c1", name: "א" }, { id: "c2", name: "ב" }] });
    const changes = [...flattenState(a)].map(([path, value]) => ({ path, value }));
    const b = applyRemoteChanges(state({ customers: [], quotes: [], production: { settings: {}, projects: {} } }), changes);
    expect(hashFlat(flattenState(b))).toEqual(hashFlat(flattenState(a)));
  });
});

describe("splitParts", () => {
  it("cuts long records and keeps short ones whole", () => {
    expect(splitParts("abc")).toEqual(["abc"]);
    const long = "x".repeat(PART_CHARS * 2 + 5);
    const parts = splitParts(long);
    expect(parts).toHaveLength(3);
    expect(parts.join("")).toBe(long);
  });
});
