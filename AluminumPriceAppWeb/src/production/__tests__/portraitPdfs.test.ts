import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_STATE } from "../../appState";
import { DEFAULT_SHUTTER_MOTORS } from "../../quote/shutterMotors";
import type { LineItem, Quote } from "../../types";
import { newBlindFrameRow } from "../blindFrame";
import { effectiveCatalog, newProject, normalizeProductionState } from "../catalog";
import { computeProject, quoteLike } from "../compute";
import { createGlassOrder } from "../glassOrders";
import { motorOrderRows } from "../motorOrder";
import { newPreframeRow, normalizePreframeOrder } from "../preframeOrder";
import { profileOrderRows } from "../profileOrder";
import { createRfqItem } from "../../rfq/presets";
import type { RfqOpeningType } from "../../rfq/types";
import { itemShapes } from "../itemShapes";
import { buildSiteMeasurePdf, measureRows } from "../pdf/siteMeasurePdf";
import { buildCostReportPdf, buildCuttingPdf, buildGlassFactoryOrderPdf, buildHardwareOrderPdf, buildMotorOrderPdf, buildPreframeOrderPdf, buildProfileOrderPdf } from "../pdf/productionPdfs";

// PDF_SAMPLES=<folder> also writes the documents there, to look at.
const originalFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = decodeURIComponent(String(input).replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0]).replace(/^\/+/, "");
    try {
      return new Response(readFileSync(path.includes("NotoSansHebrew") ? "public/fonts/NotoSansHebrew-Regular.ttf" : `public/${path}`), { status: 200 });
    } catch {
      return new Response(null, { status: 404 });
    }
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});

const SHAPE: Record<string, RfqOpeningType> = { "7300": "sliding_window", "5600": "tilt_turn_window", "7600": "sliding_door" };
const item = (id: string, profileName: string, w: string, h: string, qty: string, location: string, series: string): LineItem =>
  ({
    id,
    widthCm: w,
    heightCm: h,
    qty,
    profileName,
    seriesRefs: [series],
    unitPrice: "1800",
    addons: [{ id: "m1", name: "מנוע חשמלי סמפי/נייס", price: "816", checked: true }],
    subtotal: 5400,
    location,
    configuration: { ...createRfqItem({ id: `cfg-${id}`, openingType: SHAPE[series], unit: "cm", reference: "" }), widthCm: Number(w), heightCm: Number(h) },
  }) as unknown as LineItem;

describe("production PDFs", () => {
  it("are all A4 portrait", async () => {
    const items = [item("a", "7300 חלון הזזה", "176", "173", "2", "סלון — קומת קרקע", "7300"), item("b", "5600 דריי קיפ", "90", "120", "1", "חדר שינה הורים", "5600"), item("c", "7600 דלת הזזה", "300", "230", "1", "מטבח", "7600")];
    const quote = { id: "q1", customerId: "c1", date: 1, items, freeFormAdditions: [], documentType: "quote", quoteNumber: 12, status: "approved", totals: { sub: 16000, tax: 0, grand: 0 } } as unknown as Quote;
    let production = normalizeProductionState(undefined);
    const project = { ...newProject("q1", production.settings), lines: { a: { templateId: "t45" }, b: { templateId: "t111" }, c: { templateId: "t110" } } };
    production = { ...production, projects: { q1: project } };
    const costing = computeProject(quoteLike(quote), project, production.settings, effectiveCatalog(production.settings));
    const made = createGlassOrder({ ...DEFAULT_STATE, quotes: [quote], production }, "q1", "o1").order;
    const order = { ...made, customerName: "ישראל ישראלי", supplierName: "זכוכית הצפון", site: "רחוב הגפן 12, נצרת עילית", notes: "נא לארוז לפי חדרים.", lines: made.lines.map((l, i) => (i === 1 ? { ...l, needsReview: true, notes: "זכוכית עם חיתוך פינה" } : l)) };
    const ctx = { customerName: "ישראל ישראלי", quoteLabel: "הצעה מס׳ 0012", dateMs: Date.UTC(2026, 11, 19), supplierName: "קליל", notes: "אספקה עד סוף החודש", shapes: itemShapes(items) };
    const preframes = {
      ...normalizePreframeOrder({}),
      supplier: "ספק",
      pricePerM: 55,
      rows: [newPreframeRow({ reference: "W-01", location: "סלון", widthCm: 180, heightCm: 220, qty: 2 }), newPreframeRow({ reference: "W-02", widthCm: 100, heightCm: 210, sides: 3 }), newPreframeRow({ reference: "W-03", shutterWidthCm: 200, shutterHeightCm: 30, widthCm: 160, heightCm: 150, sides: 3, wallThicknessCm: 25 })],
      blindRows: [newBlindFrameRow({ reference: "W-01", location: "סלון", widthCm: 160, heightCm: 150, box: true, boxWidthCm: 200, boxHeightCm: 30, qty: 2 }), newBlindFrameRow({ reference: "W-02", widthCm: 90, heightCm: 210, sill: false, connected: false })],
    };
    const motors = motorOrderRows(items, DEFAULT_SHUTTER_MOTORS);
    const docs: Record<string, Uint8Array> = {
      glass: await buildGlassFactoryOrderPdf(order, production.settings),
      glassPrices: await buildGlassFactoryOrderPdf(order, production.settings, { withPrices: true }),
      cutting: await buildCuttingPdf(costing, ctx, production.settings.cutting),
      cost: await buildCostReportPdf(costing, ctx),
      measure: await buildSiteMeasurePdf(measureRows(quote, { ...project, measurements: { a: { widthCm: 180, heightCm: 172, note: "קיר לא ישר", done: true } } }), ctx, "cm"),
      hardware: await buildHardwareOrderPdf(costing.hardware, ctx, { withPrices: true }),
      profiles: await buildProfileOrderPdf(profileOrderRows(costing, project), ctx, { withPrices: true }),
      motors: await buildMotorOrderPdf(motors, ctx, { withPrices: true, kgPerM2: 15 }),
      preframes: await buildPreframeOrderPdf(preframes, ctx, { withPrices: true }),
    };
    for (const [name, bytes] of Object.entries(docs)) {
      const pages = (await PDFDocument.load(bytes)).getPages();
      expect(pages.length, name).toBeGreaterThan(0);
      for (const p of pages) expect(p.getHeight(), name).toBeGreaterThan(p.getWidth());
      const dir = process.env.PDF_SAMPLES;
      if (dir) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(`${dir}/${name}.pdf`, bytes);
      }
    }
  }, 120_000);
});
