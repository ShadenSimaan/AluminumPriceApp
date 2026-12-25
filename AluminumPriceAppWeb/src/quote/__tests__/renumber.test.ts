import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DEFAULT_STATE, normalizeState } from "../../appState";
import { jobItems } from "../../production/jobItems";
import { createRfqItem, referenceNumber } from "../../rfq/presets";
import type { AppState, LineItem } from "../../types";
import { numbersClash, renumberState } from "../renumber";

const line = (id: string, ref: string, door = false): LineItem =>
  ({ id, widthCm: "100", heightCm: "100", qty: "1", addons: [], configuration: createRfqItem({ id: `c-${id}`, openingType: door ? "sliding_door" : "sliding_window", unit: "cm", reference: ref }) }) as unknown as LineItem;
const refs = (items: LineItem[]) => items.map((i) => i.configuration?.reference);

describe("renumbering saved quotations", () => {
  const items = [line("a", "W-01"), line("b", "D-01", true), line("c", ""), line("d", "כניסה", true), line("e", "W-02")];
  const order = (status: string) => ({ id: status, quoteId: "q", status, lines: [{ rowKey: "b:0", reference: "D-01" }, { rowKey: "c:0", reference: "פריט 3" }, { reference: "W-02" }] });
  const state = {
    ...DEFAULT_STATE,
    quotes: [{ id: "q", items }, { id: "ok", items: [line("x", "W-01"), line("y", "D-05", true)] }],
    production: {
      ...DEFAULT_STATE.production,
      projects: { q: { quoteId: "q", measurements: { b: { reference: "D-01", widthCm: 90 } }, preframes: { rows: [{ lineId: "e", reference: "W-02" }] } } },
      glassOrders: [order("draft"), order("sent")],
    },
  } as unknown as AppState;
  const next = renumberState(state);

  it("counts in item order, fills empty names and keeps typed ones", () => {
    expect(refs(next.quotes[0].items)).toEqual(["W-01", "D-02", "W-03", "כניסה", "W-04"]);
    expect(next.quotes[1]).toBe(state.quotes[1]);
  });
  it("carries the names to the job and to draft orders only", () => {
    const p = next.production.projects.q as unknown as { measurements: Record<string, unknown>; preframes: { rows: unknown[] } };
    expect(p.measurements.b).toEqual({ reference: "D-02", widthCm: 90 });
    expect(p.preframes.rows[0]).toMatchObject({ reference: "W-04" });
    expect(next.production.glassOrders[0].lines.map((l) => l.reference)).toEqual(["D-02", "W-03", "W-04"]);
    expect(next.production.glassOrders[1]).toBe(state.production.glassOrders[1]);
  });
  it("runs once", () => expect(renumberState(next)).toBe(next));

  // DATA=<app-data.json> npx vitest run renumber: check the result on a copy of real data.
  it.runIf(process.env.DATA)("real data", () => {
    const before = normalizeState(JSON.parse(readFileSync(process.env.DATA!, "utf8")));
    const after = renumberState(before);
    after.quotes.forEach((q, i) => {
      const old = before.quotes[i];
      if (q === old) return;
      const names = jobItems(q.items, after.production.projects[q.id]).map((x) => x.jobName!);
      console.log(q.id.slice(0, 8), names.join(" "));
      expect(names.map(referenceNumber)).toEqual(names.map((_, n) => n + 1));
      const strip = (x: unknown) => JSON.stringify(x, (k, v) => (k === "reference" ? undefined : v));
      expect(strip(q)).toBe(strip(old));
    });
    for (const q of [...after.quotes, after.current]) expect(numbersClash(refs(q.items))).toBe(false);
    for (const r of after.supplierRequests) console.log("req", r.number, r.items.map((x) => x.reference).join(" "));
    for (const o of after.production.glassOrders) console.log("order", o.number, o.status, o.lines.map((x) => x.reference).join(" "));
  });
});
