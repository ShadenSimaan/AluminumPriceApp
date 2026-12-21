import { describe, expect, it } from "vitest";
import { DEFAULT_STATE } from "../../appState";
import type { LineItem, Quote } from "../../types";
import { effectiveCatalog, newProject, normalizeProductionState } from "../catalog";
import { computeProject, quoteLike } from "../compute";
import { createGlassOrder } from "../glassOrders";
import {
  applyMissing,
  clearGlassSizes,
  emptyAnswers,
  glassAnswerError,
  glassOrderNeeds,
  hasTypedGlass,
  needsFor,
  supplierNeed,
  valueKey,
  varKey,
  type MissingAnswers,
} from "../missingData";
import type { MissingNeed } from "../missingNeeds";
import type { ProductionState } from "../types";

const base: LineItem = { id: "l1", widthCm: "100", heightCm: "200", qty: "2", unitPrice: "1800", addons: [], subtotal: 0, location: "מטבח", profileName: "5600 חלון", seriesRefs: ["5600"] } as unknown as LineItem;

/** A 5600 tilt window over a fixed light (t112): the template came without a glass formula. */
function job(items: LineItem[] = [base], lines: Record<string, { templateId: string; vars?: Record<string, number> }> = { l1: { templateId: "t112", vars: { H1: 1200, H2: 800 } } }) {
  const quote = { id: "q1", customerId: "c1", date: 1, items, freeFormAdditions: [], documentType: "quote", quoteNumber: 6, status: "approved", totals: { sub: 0, tax: 0, grand: 0 } } as unknown as Quote;
  let production = normalizeProductionState(undefined);
  production = { ...production, projects: { q1: { ...newProject("q1", production.settings), lines } } };
  return { quote, production };
}
const cost = (p: ProductionState, quote: Quote) => computeProject(quoteLike(quote), p.projects[quote.id] ?? newProject(quote.id, p.settings), p.settings, effectiveCatalog(p.settings));
const find = <K extends MissingNeed["kind"]>(needs: MissingNeed[], kind: K) => needs.find((n) => n.kind === kind) as Extract<MissingNeed, { kind: K }> | undefined;
const answer = (patch: Partial<MissingAnswers>): MissingAnswers => ({ ...emptyAnswers(), ...patch });

describe("missing data pop-up", () => {
  it("asks for the glass of a template without a glass formula, on the glass order without the cutting sub-dimensions", () => {
    const withVars = job();
    expect(find(cost(withVars.production, withVars.quote).needs, "glassSize")).toMatchObject({ rowKey: "l1:0", templateId: "t112", units: 2 });
    const noVars = job([base], { l1: { templateId: "t112" } });
    const needs = cost(noVars.production, noVars.quote).needs;
    expect(needs.filter((n) => n.kind === "lineVar").map((n) => n.id)).toEqual(["lineVar:l1:H1", "lineVar:l1:H2"]);
    const { order } = createGlassOrder({ ...DEFAULT_STATE, quotes: [noVars.quote], production: noVars.production }, "q1", "o1");
    expect(glassOrderNeeds(order, cost(noVars.production, noVars.quote), noVars.production.settings).map((n) => n.id)).toEqual(["glassSize:l1:0"]);
  });

  it("sizes for this job: every pane reaches the costing and the draft order, and survives a reload from the job", () => {
    const { quote, production } = job();
    const state = { ...DEFAULT_STATE, quotes: [quote], production };
    const { production: withOrder, order } = createGlassOrder(state, "q1", "o1");
    expect(order.lines).toHaveLength(1);
    const needs = glassOrderNeeds(order, cost(withOrder, quote), withOrder.settings);
    const n = find(needs, "glassSize")!;
    const saved = applyMissing(withOrder, needs, answer({ glass: { [n.id]: { scope: "job", panes: [{ w: "882", h: "1100", qty: 2 }, { w: "947", h: "765", qty: 2 }] } } }), { quote, orderId: "o1" });
    const lines = saved.glassOrders[0].lines;
    expect(lines.map((l) => [l.reference, l.widthMm, l.heightMm, l.qty, Boolean(l.needsReview)])).toEqual([
      [order.lines[0].reference, 882, 1100, 2, false],
      [order.lines[0].reference, 947, 765, 2, false],
    ]);
    expect(lines[1].build).toEqual(order.lines[0].build);
    const after = cost(saved, quote);
    expect(find(after.needs, "glassSize")).toBeUndefined();
    expect(after.glassRows.map((r) => r.widthMm)).toEqual([882, 947]);
    // A new order (what "reload from the job" builds) has the same sizes, also after saving and loading.
    const loaded = normalizeProductionState(JSON.parse(JSON.stringify(saved)));
    expect(createGlassOrder({ ...state, production: loaded }, "q1").order.lines.map((l) => l.widthMm)).toEqual([882, 947]);
    expect(loaded.glassOrders[0].lines[0].rowKey).toBe("l1:0");
    // Typed sizes can be cleared, and are then asked for again.
    expect(hasTypedGlass(saved.projects.q1, "l1")).toBe(true);
    const cleared = { ...saved, projects: { q1: clearGlassSizes(saved.projects.q1, "l1") } };
    expect(find(cost(cleared, quote).needs, "glassSize")).toBeDefined();
  });

  it("a formula is kept on the template, for every window and job that uses it", () => {
    const second = { ...base, id: "l2", widthCm: "80" };
    const { quote, production } = job([base, second], { l1: { templateId: "t112", vars: { H1: 1200, H2: 800 } }, l2: { templateId: "t112", vars: { H1: 900, H2: 1100 } } });
    const needs = needsFor("production", cost(production, quote).needs);
    const panes = [{ w: "L-100", h: "H1-110", qty: 1 }, { w: "L-60", h: "H2-40", qty: 1 }];
    const ids = needs.filter((n) => n.kind === "glassSize").map((n) => n.id);
    expect(ids).toHaveLength(2);
    const saved = applyMissing(production, needs, answer({ glass: Object.fromEntries(ids.map((id) => [id, { scope: "template" as const, panes }])) }), { quote });
    expect(effectiveCatalog(saved.settings).templateById.get("t112")!.glass.map((g) => g.eqH)).toEqual(["H1-110", "H2-40"]);
    expect(cost(saved, quote).glassRows.map((r) => [r.widthMm, r.heightMm, r.qty])).toEqual([[900, 1090, 2], [940, 760, 2], [700, 790, 2], [740, 1060, 2]]);
  });

  it("fills orders made before rows had keys, and never touches a row that has a size", () => {
    const { quote, production } = job();
    const made = createGlassOrder({ ...DEFAULT_STATE, quotes: [quote], production }, "q1", "o1");
    const old = { ...made.order.lines[0], rowKey: undefined };
    const sized = { ...old, id: "x", reference: "אחר", widthMm: 500, heightMm: 600 };
    const p = { ...made.production, glassOrders: [{ ...made.order, lines: [sized, old] }] };
    const needs = cost(p, quote).needs;
    const n = find(needs, "glassSize")!;
    const saved = applyMissing(p, needs, answer({ glass: { [n.id]: { scope: "job", panes: [{ w: "800", h: "900", qty: 2 }] } } }), { quote });
    expect(saved.glassOrders[0].lines.map((l) => l.widthMm)).toEqual([500, 800]);
    expect(saved.glassOrders[0].lines[0]).toEqual(sized);
    // A sent order is only changed from its own page.
    const sent = { ...p, glassOrders: [{ ...p.glassOrders[0], status: "sent" as const }] };
    const a = answer({ glass: { [n.id]: { scope: "job", panes: [{ w: "800", h: "900", qty: 2 }] } } });
    expect(applyMissing(sent, needs, a, { quote }).glassOrders[0].lines[1].widthMm).toBe(0);
    expect(applyMissing(sent, needs, a, { quote, orderId: "o1" }).glassOrders[0].lines[1].widthMm).toBe(800);
  });

  it("stores prices, weights and labour on the price list", () => {
    const { quote, production } = job();
    const s = { ...production.settings, kgPriceBySeries: {} };
    const p = { ...production, settings: { ...s, profileOverrides: { p657: { weightGm: 0 } } } };
    const needs = cost(p, quote).needs;
    expect(find(needs, "kgPrice")).toMatchObject({ series: "5600" });
    expect(find(needs, "profileWeight")).toMatchObject({ profileId: "p657" });
    expect(find(needs, "labor")).toBeDefined();
    const values = { [valueKey("kgPrice:5600")]: 41, [valueKey("profileWeight:p657")]: 1234, [valueKey("labor", "installationPerUnit")]: 150 };
    const saved = applyMissing(p, needs, answer({ values }), { quote });
    expect(saved.settings.kgPriceBySeries["5600"]).toBe(41);
    expect(saved.settings.profileOverrides.p657.weightGm).toBe(1234);
    expect(saved.settings.labor).toMatchObject({ installationPerUnit: 150, manufacturingPerUnit: 0 });
    const left = cost(saved, quote).needs.map((n) => n.kind);
    expect(left).not.toContain("kgPrice");
    expect(left).not.toContain("profileWeight");
    expect(left).not.toContain("labor");
  });

  it("adds hardware rules for a series that has none, with a new item and its price", () => {
    const { quote, production } = job();
    const p = { ...production, settings: { ...production.settings, hardwareRules: [] } };
    const needs = cost(p, quote).needs;
    const n = find(needs, "hardwareRules")!;
    expect(n.series).toBe("5600");
    const saved = applyMissing(p, needs, answer({ rules: { [n.id]: [{ accessoryId: "", makat: "K1", name: "ידית", basis: "sash", qty: 1, price: 60 }] } }), { quote });
    const after = cost(saved, quote);
    expect(find(after.needs, "hardwareRules")).toBeUndefined();
    expect(after.hardware).toMatchObject([{ makat: "K1", unitPrice: 60 }]);
  });

  it("empty answers change nothing, and bad glass is reported", () => {
    const { quote, production } = job();
    const needs = cost(production, quote).needs;
    const same = applyMissing(production, needs, emptyAnswers(), { quote });
    expect(same.settings).toBe(production.settings);
    expect(same.projects).toBe(production.projects);
    const vars = { L: 1000, H: 2000 };
    const g = (scope: "job" | "template", w: string, h: string, qty = 1) => glassAnswerError({ scope, panes: [{ w, h, qty }] }, vars);
    expect(g("job", "", "")).toBeNull();
    expect(g("job", "500", "")).toBeTruthy();
    expect(g("job", "L-100", "500")).toBeTruthy();
    expect(g("template", "L-100", "H-100")).toBeNull();
    expect(g("template", "L-100", "H1-100")).toContain("H1");
    expect(g("template", "L-1200", "H-100")).toBeTruthy();
  });

  it("uses the sub-dimension typed next to a new formula", () => {
    const { quote, production } = job([base], { l1: { templateId: "t112", vars: { H1: 1200, H2: 800 } } });
    const needs = cost(production, quote).needs;
    const n = find(needs, "glassSize")!;
    const a = answer({ glass: { [n.id]: { scope: "template", panes: [{ w: "L1-50", h: "H1-110", qty: 1 }] } }, values: { [varKey("l1", "L1")]: 700 } });
    expect(cost(applyMissing(production, needs, a, { quote }), quote).glassRows[0]).toMatchObject({ widthMm: 650, heightMm: 1090 });
  });

  it("supplier contact: asked when there is no phone, then kept for the next order", () => {
    const { quote, production } = job();
    const n = supplierNeed(production, "hardware", "גרציאני")!;
    expect(n.optional).toBe(true);
    const saved = applyMissing(production, [n], answer({ values: { [valueKey(n.id, "phone")]: "0501234567" } }), { quote });
    expect(supplierNeed(saved, "hardware", "גרציאני")).toBeNull();
    expect(saved.projects.q1.hardwareSupplier).toBe("גרציאני");
  });
});
