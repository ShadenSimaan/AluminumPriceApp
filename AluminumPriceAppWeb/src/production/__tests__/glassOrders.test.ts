import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_STATE } from "../../appState";
import { normalizeProductionState } from "../catalog";
import { createGlassOrder, linePrice, orderByBuild, orderMessage, orderNumberText, orderTotals } from "../glassOrders";
import { buildGlassFactoryOrderPdf, glassFactoryOrderCsv } from "../pdf/productionPdfs";
import type { AppState, LineItem, Quote } from "../../types";

const font = readFileSync("public/fonts/NotoSansHebrew-Regular.ttf");
globalThis.fetch = (async () => new Response(font)) as typeof fetch;

const item: LineItem = {
  id: "l1",
  widthCm: "176",
  heightCm: "173",
  qty: "2",
  unitPrice: "1800",
  addons: [],
  subtotal: 0,
  location: "סלון",
  profileName: "7300 חלון הזזה",
  seriesRefs: ["7300"],
} as LineItem;

function stateWithJob(): AppState {
  const quote = {
    id: "q1",
    customerId: "c1",
    date: Date.now(),
    items: [item],
    freeFormAdditions: [],
    documentType: "quote",
    quoteNumber: 12,
    status: "approved",
    totals: { sub: 0, tax: 0, grand: 0 },
  } as unknown as Quote;
  return {
    ...DEFAULT_STATE,
    customers: [{ id: "c1", name: "משפחת כהן", createdAt: 0 }],
    quotes: [quote],
    production: normalizeProductionState(undefined),
  };
}

describe("glass orders to the factory", () => {
  it("creates a numbered draft from an approved job with the job's glass sizes and build-ups", () => {
    const state = stateWithJob();
    const { production, order } = createGlassOrder(state, "q1", "o1");
    expect(order).toMatchObject({ id: "o1", number: 1, quoteId: "q1", customerName: "משפחת כהן", status: "draft" });
    expect(orderNumberText(order)).toBe("ז-0001");
    expect(production.nextGlassOrderNumber).toBe(2);
    // 7300 two-sash sliding: L/2-91 × H-172 → 789 × 1558, 2 panes per window × 2 windows, 6-8-6.
    expect(order.lines).toHaveLength(1);
    expect(order.lines[0]).toMatchObject({ widthMm: 789, heightMm: 1558, qty: 4, series: "7300" });
    expect(order.lines[0].build).toMatchObject({ outer: { thickness: "6" }, gapMm: 8, inner: { thickness: "6" } });
    const t = orderTotals(order, production.settings);
    expect(t.units).toBe(4);
    expect(t.area).toBeCloseTo((0.789 * 1.558 * 4), 4);
    expect(t.cost).toBeCloseTo(t.area * 180, 2);
  });

  it("uses the agreed line price, then the series factory price, then the price list", () => {
    const state = stateWithJob();
    const { production, order } = createGlassOrder(state, "q1", "o1");
    const settings = production.settings;
    const l = order.lines[0];
    expect(linePrice(l, settings).price).toBe(180);
    const withSeries = { ...settings, glassConfigs: settings.glassConfigs.map((g) => (g.series === "7300" ? { ...g, pricePerM2: 205 } : g)) };
    expect(linePrice(l, withSeries).price).toBe(205);
    expect(linePrice({ ...l, pricePerM2: 190 }, withSeries)).toMatchObject({ price: 190, agreed: true });
  });

  it("survives a save/load round trip and keeps numbering after the highest order", () => {
    const state = stateWithJob();
    const { production } = createGlassOrder(state, "q1", "o1");
    const loaded = normalizeProductionState(JSON.parse(JSON.stringify({ ...production, nextGlassOrderNumber: 1 })));
    expect(loaded.glassOrders[0].lines[0].widthMm).toBe(789);
    expect(loaded.nextGlassOrderNumber).toBe(2);
  });

  it("builds the factory PDF, the CSV and the WhatsApp text", async () => {
    const state = stateWithJob();
    const { production, order } = createGlassOrder(state, "q1", "o1");
    const o = { ...order, supplierName: "זכוכית הצפון", requiredBy: Date.now() };
    const types = new Map(production.settings.glassTypes.map((t) => [t.id, t]));
    expect(orderByBuild(o, types)).toHaveLength(1);
    const msg = orderMessage(o, production.settings, "אלום");
    expect(msg).toContain("ז-0001");
    expect(msg).toContain("4 יחידות");
    expect(msg).toContain("6 | 8 | 6");
    const csv = glassFactoryOrderCsv(o, production.settings);
    expect(csv).toContain("חוץ (מ״מ),מרווח,פנים (מ״מ)");
    expect(csv).toContain(",6,8,6,");
    for (const withPrices of [false, true]) {
      const bytes = await buildGlassFactoryOrderPdf(o, production.settings, { withPrices });
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBeGreaterThan(0);
    }
  });
});
