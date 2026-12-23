// ייצור ועלויות counts what the job's own pages say is bought, once.
import { describe, expect, it } from "vitest";
import type { LineItem } from "../../types";
import { DEFAULT_SHUTTER_MOTORS } from "../../quote/shutterMotors";
import { newBlindFrameRow } from "../blindFrame";
import { jobBoxRows, jobShutterRows, orderTotal } from "../boxShutterOrder";
import { effectiveCatalog, newProject, normalizeProductionState } from "../catalog";
import { computeProject } from "../compute";
import { linesFromRows, orderTotals } from "../glassOrders";
import { jobMotorRows, motorOrderTotal } from "../motorOrder";
import { newPreframeRow, preframeTotals } from "../preframeOrder";
import { profileOrderRows, rowCost } from "../profileOrder";
import type { CostingSettings, GlassOrder, ProjectRecord } from "../types";

const base = normalizeProductionState(undefined).settings;
const settings: CostingSettings = { ...base, shutter: { price: 385, unit: "m2" } };
const catalog = effectiveCatalog(settings);
const M = DEFAULT_SHUTTER_MOTORS;
const win = (id: string, w: string, h: string, motor = true) =>
  ({ id, widthCm: w, heightCm: h, qty: "1", unitPrice: "2600", profileName: "7300 חלון הזזה — זכוכית, רשת ותריס אור", addons: motor ? [{ id: `m-${id}`, name: "מנוע חשמלי", price: "900", checked: true }] : [], subtotal: 0 }) as unknown as LineItem;
const items = [win("a", "160", "140"), win("b", "120", "110")];
const free = (name: string, price: string) => ({ id: name, name, price, qty: "1" });
const clean: ProjectRecord = { ...newProject("q", settings), extraCosts: [] };
const cost = (p: Partial<ProjectRecord> = {}, o: { orders?: GlassOrder[]; free?: ReturnType<typeof free>[]; items?: LineItem[] } = {}) =>
  computeProject({ items: o.items ?? items, freeFormAdditions: o.free ?? [], taxPercentText: "18" }, { ...clean, ...p }, settings, catalog, [], M, o.orders);
const frame = (w: number, h: number, lineId?: string) => newBlindFrameRow({ reference: "", location: "", widthCm: w, heightCm: h, qty: 1, box: true, ...(lineId ? { lineId } : {}) });
const sum = (c: ReturnType<typeof cost>) => {
  const x = c.costs;
  return x.aluminum + x.glass + x.hardware + x.motors + x.shutters + x.boxes + x.frames + x.screens + x.labor + x.purchased + x.purchaseShipping + x.extras + x.quoteExpenses;
};

describe("costs follow the job's pages", () => {
  it("motors: quantity, capacity and removed rows of the motor order", () => {
    const motorEdits = { "a|m-a": { qty: 2, maxKg: 110 }, "b|m-b": { removed: true } };
    const c = cost({ motorEdits });
    expect(c.costs.motors).toBe(2 * 1123);
    expect(c.costs.motors).toBe(motorOrderTotal(jobMotorRows(items, M, { ...clean, motorEdits })));
    expect(cost().costs.motors).toBe(motorOrderTotal(jobMotorRows(items, M, clean)));
  });

  it("a motor supplier without prices is reported, not counted as free", () => {
    const c = cost({ motorSupplierId: "graziani" });
    expect(c.costs.motors).toBe(0);
    expect(c.unpriced).toContainEqual({ category: "motors", count: 2 });
  });

  it("boxes and shutters are the order pages' totals, linked to windows or not", () => {
    for (const link of [true, false]) {
      const preframes = { ...clean.preframes, blindRows: [frame(170, 150, link ? "a" : undefined), frame(130, 120, link ? "b" : undefined)] };
      const c = cost({ preframes });
      const project = { ...clean, preframes };
      expect(c.costs.boxes).toBeCloseTo(orderTotal(jobBoxRows(project, M.boxes)), 6);
      expect(c.costs.shutters).toBeCloseTo(orderTotal(jobShutterRows(project, M.rollerShutters)), 6);
      expect(c.lines.reduce((s, l) => s + l.frameCost, 0)).toBeCloseTo(c.costs.boxes, 6);
      expect(c.unpriced).toContainEqual({ category: "frames", count: 2 });
      expect(c.costs.total).toBeCloseTo(sum(c), 6);
    }
  });

  it("a shutter not on the order yet keeps its calculated price", () => {
    const preframes = { ...clean.preframes, blindRows: [frame(170, 150, "a")] };
    const c = cost({ preframes });
    const before = cost();
    expect(c.lines[1].shutterCost).toBeCloseTo(before.lines[1].shutterCost, 6);
    expect(c.lines[0].shutterCost).toBeCloseTo(orderTotal(jobShutterRows({ ...clean, preframes }, M.rollerShutters)), 6);
  });

  it("pre-frames and blind frames by their price per metre", () => {
    const preframes = { ...clean.preframes, rows: [newPreframeRow({ widthCm: 100, heightCm: 100 })], pricePerM: 50, blindRows: [frame(100, 100)], blindPricePerM: 80 };
    const c = cost({ preframes });
    expect(preframeTotals(preframes).cost).toBe(200);
    expect(c.costs.frames).toBeCloseTo(200 + 4 * 80, 6);
    expect(c.unpriced.some((x) => x.category === "frames")).toBe(false);
  });

  it("aluminium: bars changed, dropped and added on the profile order", () => {
    const plain = cost();
    const [g, h] = plain.groups;
    const profileEdits = { [g.key]: { bars: 5 }, [h.key]: { removed: true } };
    const extraProfiles = [{ id: "x", makat: "1", name: "", series: g.series, supplier: "", bars: 2, stockMm: 6000, weightGm: 1000 }];
    const s = { ...settings, kgPriceBySeries: { ...settings.kgPriceBySeries, [g.series]: 40, 7300: 40 } };
    const project = { ...clean, profileEdits, extraProfiles };
    const c = computeProject({ items, taxPercentText: "18" }, project, s, effectiveCatalog(s), [], M);
    const page = profileOrderRows(c, project, s.kgPriceBySeries).reduce((t, r) => t + (rowCost(r) ?? 0), 0);
    expect(c.costs.aluminum).toBeCloseTo(page, 4);
  });

  it("glass orders: the agreed price counts, the same glass on another order counts once", () => {
    const plain = cost();
    const lines = linesFromRows(plain.glassRows, settings.defaultGlassTypeId).map((l) => ({ ...l, pricePerM2: 500 }));
    const order = (id: string, updatedAt: number, status: GlassOrder["status"], price: number): GlassOrder =>
      ({ id, number: 1, quoteId: "q", customerName: "", site: "", supplierName: "", status, createdAt: 0, updatedAt, supplierRef: "", delivery: "delivery", notes: "", lines: lines.map((l) => ({ ...l, pricePerM2: price })) }) as GlassOrder;
    const sent = order("1", 1, "sent", 500);
    const c = cost({}, { orders: [sent, order("2", 9, "draft", 900), order("3", 10, "cancelled", 1)] });
    expect(orderTotals(sent, settings).cost).toBeGreaterThan(0);
    expect(c.costs.glass).toBeCloseTo(orderTotals(sent, settings).cost, 6);
    // Half of the glass ordered: the other half keeps the calculated price.
    const half = { ...sent, lines: sent.lines.map((l) => ({ ...l, heightMm: l.heightMm / 2 })) };
    expect(cost({}, { orders: [half] }).costs.glass).toBeCloseTo((orderTotals(sent, settings).cost + plain.costs.glass) / 2, 0);
  });

  it("a draft with old sizes changes nothing; a price agreed on it does", () => {
    const plain = cost();
    const lines = linesFromRows(plain.glassRows, settings.defaultGlassTypeId).map((l) => ({ ...l, widthMm: l.widthMm * 2, qty: 1 }));
    const draft = { id: "1", number: 1, quoteId: "q", status: "draft", updatedAt: 1, createdAt: 0, lines } as unknown as GlassOrder;
    expect(cost({}, { orders: [draft] }).costs.glass).toBeCloseTo(plain.costs.glass, 6);
    const area = plain.glassRows.reduce((s, r) => s + r.areaM2, 0);
    expect(cost({}, { orders: [{ ...draft, lines: lines.map((l) => ({ ...l, pricePerM2: 300 })) }] }).costs.glass).toBeCloseTo(area * 300, 4);
  });

  it("delivery and labour of the quotation, unless the job lists its own expenses", () => {
    const f = [free("משלוח", "2000"), free("עלות עבודה", "3000"), free("פרגולה", "9000")];
    // The windows already carry a labour cost.
    expect(cost({}, { free: f }).costs.quoteExpenses).toBe(2000);
    expect(cost({}, { free: f, items: [] }).costs.quoteExpenses).toBe(5000);
    expect(cost({ extraCosts: [{ id: "1", name: "הובלה", amount: 1500 }] }, { free: f }).costs).toMatchObject({ quoteExpenses: 0, extras: 1500 });
  });

  it("a box expense typed by hand is not added to the calculated boxes, unless asked", () => {
    const preframes = { ...clean.preframes, blindRows: [frame(170, 150)] };
    const typed = { id: "1", name: "ארגזי אופן ארט", amount: 8000 };
    expect(cost({ extraCosts: [typed] }).costs.extras).toBe(8000);
    expect(cost({ preframes, extraCosts: [typed] }).costs.extras).toBe(0);
    expect(cost({ preframes, extraCosts: [{ ...typed, countAnyway: true }] }).costs.extras).toBe(8000);
    const saved = normalizeProductionState(JSON.parse(JSON.stringify({ projects: { q: { ...clean, extraCosts: [{ ...typed, countAnyway: true }] } } })));
    expect(saved.projects.q.extraCosts[0].countAnyway).toBe(true);
  });
});
