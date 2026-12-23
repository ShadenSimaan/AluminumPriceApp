// מדידה בשטח: a measured size reaches everything the job makes, and never the customer's price or a sent order.
import { describe, expect, it } from "vitest";
import type { LineItem, Quote } from "../../types";
import { DEFAULT_SHUTTER_MOTORS } from "../../quote/shutterMotors";
import { createRfqItem } from "../../rfq/presets";
import { effectiveCatalog, normalizeProductionState } from "../catalog";
import { computeProject, quoteLike } from "../compute";
import { createGlassOrder } from "../glassOrders";
import { jobItems, windowSections } from "../jobItems";
import { newBlindFrameRow } from "../blindFrame";
import { addWindow, linkFrame, measurementNotices, projectOf, removeWindow, setMeasurement, suggestFrameWindows } from "../siteMeasure";
import type { ProductionState } from "../types";

const line = (id: string, ref: string | null, w: string, h: string, over: Partial<LineItem> = {}): LineItem => ({
  id, widthCm: w, heightCm: h, qty: "1", unitPrice: "1000", profileName: "קליל 7300", addons: [], subtotal: 0,
  ...(ref == null ? {} : { configuration: { ...createRfqItem({ id: `c-${id}`, openingType: "sliding_window", unit: "cm", reference: ref }), widthCm: Number(w), heightCm: Number(h) } }),
  ...over,
});
const quote = { id: "q", customerId: "c", taxPercent: 18, items: [line("a", "W-01", "176", "173"), line("b", "", "120", "110"), line("d", "D-01", "90", "210")] } as unknown as Quote;
const ctx = { profiles: [], shutterMotors: DEFAULT_SHUTTER_MOTORS };
const fresh = () => normalizeProductionState(undefined);
const cost = (p: ProductionState) => computeProject(quoteLike(quote), projectOf(p, "q"), p.settings, effectiveCatalog(p.settings), [], DEFAULT_SHUTTER_MOTORS);
const withOrder = (p: ProductionState) => createGlassOrder({ production: p, profiles: [], customers: [], quotes: [quote] }, "q", "o1").production;

describe("site measurement", () => {
  it("names every window in the same format and keeps the quotation's own names", () => {
    expect(jobItems(quote.items, undefined).map((x) => x.jobName)).toEqual(["W-01", "W-02", "D-01"]);
    expect(cost(fresh()).lines.map((l) => l.reference)).toEqual(["W-01", "W-02", "D-01"]);
  });

  it("changes glass and cutting, not the income", () => {
    const before = cost(fresh());
    const after = cost(setMeasurement(fresh(), quote, "a", { widthCm: 180, heightCm: 170 }, ctx));
    expect(after.lines[0]).toMatchObject({ widthMm: 1800, heightMm: 1700 });
    expect(before.lines[0].pieces.length).toBeGreaterThan(0);
    expect(after.lines[0].pieces.map((p) => p.lengthMm)).not.toEqual(before.lines[0].pieces.map((p) => p.lengthMm));
    expect(after.lines[0].glass[0].widthMm).not.toBe(before.lines[0].glass[0].widthMm);
    expect(after.revenue).toBe(before.revenue);
    expect(before.revenue).toBeGreaterThan(0);
  });

  it("survives saving and loading, and clearing it returns to the quotation", () => {
    const p = setMeasurement(fresh(), quote, "a", { widthCm: 180, note: "קיר עקום", done: true, sections: [100, null] }, ctx);
    const loaded = normalizeProductionState(JSON.parse(JSON.stringify(p)));
    expect(loaded.projects.q.measurements).toEqual(p.projects.q.measurements);
    const back = setMeasurement(p, quote, "a", { widthCm: undefined, note: undefined, done: undefined, sections: undefined }, ctx);
    expect(back.projects.q.measurements).toEqual({});
  });

  it("updates untouched rows of a draft glass order, not typed ones and not a sent order", () => {
    const p = withOrder(fresh());
    const size = (x: ProductionState) => x.glassOrders[0].lines.find((l) => l.rowKey?.startsWith("a:"))!.widthMm;
    const next = setMeasurement(p, quote, "a", { widthCm: 180 }, ctx);
    expect(size(next)).toBe(cost(next).glassRows.find((r) => r.lineId === "a")!.widthMm);
    expect(size(next)).not.toBe(size(p));
    expect(measurementNotices(next, quote, ctx)).toEqual([]);
    const edit = (x: ProductionState, f: object, o: object = {}) => ({ ...x, glassOrders: x.glassOrders.map((g) => ({ ...g, ...o, lines: g.lines.map((l) => ({ ...l, ...f })) })) });
    expect(size(setMeasurement(edit(p, { widthMm: 777 }), quote, "a", { widthCm: 180 }, ctx))).toBe(777);
    const sent = setMeasurement(edit(p, {}, { status: "sent" }), quote, "a", { widthCm: 180 }, ctx);
    expect(size(sent)).toBe(size(p));
    expect(measurementNotices(sent, quote, ctx).some((n) => n.key === "order:o1")).toBe(true);
  });

  it("a window cancelled on site leaves the orders and comes back", () => {
    const p = withOrder(fresh());
    const rows = (x: ProductionState) => x.glassOrders[0].lines.filter((l) => l.rowKey?.startsWith("a:")).length;
    const off = setMeasurement(p, quote, "a", { qty: 0 }, ctx);
    expect(rows(off)).toBe(0);
    expect(cost(off).lines[0].pieces).toHaveLength(0);
    expect(rows(setMeasurement(off, quote, "a", { qty: undefined }, ctx))).toBe(rows(p));
  });

  it("a window added on site joins the draft glass order and leaves it when deleted", () => {
    const n = (x: ProductionState) => x.glassOrders[0].lines.filter((l) => l.rowKey?.startsWith("x1:")).length;
    const p = addWindow(withOrder(fresh()), quote, "a", { widthCm: 100, heightCm: 100 }, ctx, "x1");
    expect(n(p)).toBeGreaterThan(0);
    expect(measurementNotices(p, quote, ctx)).toEqual([]);
    expect(n(removeWindow(p, quote, "x1", ctx))).toBe(0);
  });

  it("linked frames follow only while they equal the window", () => {
    const base = fresh();
    const project = projectOf(base, "q");
    const frames = [
      newBlindFrameRow({ lineId: "a", reference: "W-01", widthCm: 176, heightCm: 173, box: true }),
      newBlindFrameRow({ lineId: "a", reference: "W-01", widthCm: 179, heightCm: 176, box: true }),
    ];
    const p = { ...base, projects: { q: { ...project, preframes: { ...project.preframes, blindRows: frames } } } };
    const next = setMeasurement(p, quote, "a", { widthCm: 180 }, ctx);
    expect(next.projects.q.preframes.blindRows.map((r) => r.widthCm)).toEqual([180, 179]);
    expect(measurementNotices(next, quote, ctx).filter((n) => n.key.startsWith("frame:"))).toHaveLength(1);
  });

  it("a window added on site is made and costed without income, and can be removed", () => {
    const before = cost(fresh());
    const p = addWindow(fresh(), quote, "a", { widthCm: 100, heightCm: 100 }, ctx, "x1");
    const after = cost(p);
    expect(after.lines).toHaveLength(4);
    expect(after.lines[3]).toMatchObject({ reference: "W-03", widthMm: 1000, extraWindow: true, revenue: 0 });
    expect(after.revenue).toBe(before.revenue);
    expect(after.costs.total).toBeGreaterThan(before.costs.total);
    expect(cost(removeWindow(p, quote, "x1", ctx)).lines).toHaveLength(3);
  });

  it("measured parts are used and the rest share what is left", () => {
    const p = setMeasurement(fresh(), quote, "a", { widthCm: 200, sections: [120, null] }, ctx);
    const it0 = jobItems(quote.items, projectOf(p, "q"))[0];
    expect(it0.configuration?.widthCm).toBe(200);
    expect(windowSections(it0)?.sizes.map(Math.round)).toEqual([120, 80]);
    expect(quote.items[0].widthCm).toBe("176");
  });

  it("suggests frames by size only when close, and keeps the old number", () => {
    const items = jobItems(quote.items, undefined);
    const rows = [newBlindFrameRow({ id: "f1", reference: "1", widthCm: 93, heightCm: 213 }), newBlindFrameRow({ id: "f2", reference: "2", widthCm: 300, heightCm: 100 })];
    const s = suggestFrameWindows(rows, items);
    expect([...s]).toEqual([["f1", "d"]]);
    expect(linkFrame(rows[0], items[2])).toMatchObject({ lineId: "d", reference: "D-01", note: "מס׳ קודם: 1" });
  });
});

describe("measuring sheet", () => {
  it("lists the quoted size, the measured size, and a blank for what was not measured", async () => {
    const { measureRows, siteMeasureCsv } = await import("../pdf/siteMeasurePdf");
    const p = setMeasurement(fresh(), quote, "a", { widthCm: 180, done: true }, ctx);
    const rows = measureRows(quote, projectOf(p, "q"));
    expect(rows[0]).toMatchObject({ name: "W-01", quoted: [176, 173], width: 180, height: 173, done: true });
    expect(rows[1]).toMatchObject({ name: "W-02", quoted: [120, 110], width: null, height: null });
    expect(siteMeasureCsv(rows, "mm")).toContain("1800");
  });
});
