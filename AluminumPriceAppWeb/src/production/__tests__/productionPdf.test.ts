import { readFileSync } from "fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog, newProject } from "../catalog";
import { computeProject } from "../compute";
import { buildCostReportPdf, buildCustomerCostsPdf, buildCuttingPdf, buildHardwareOrderPdf } from "../pdf/productionPdfs";
import { customerCostView } from "../customerCosts";
import type { SupplierLineCost } from "../../rfq/types";
import { toCustomerPdfPayload } from "../../quote/customerPayload";
import { buildQuotePdfBytes } from "../../buildPdfWithPdfLib";
import { DEFAULT_STATE } from "../../appState";
import type { LineItem } from "../../types";

const font = readFileSync("public/fonts/NotoSansHebrew-Regular.ttf");
const originalFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("NotoSansHebrew") || url.includes("noto-sans-hebrew")) return new Response(font, { status: 200 });
    if (url.includes("/brand/")) {
      try {
        return new Response(readFileSync(`public/brand/${url.split("/brand/")[1].split(/[?#]/)[0]}`), { status: 200 });
      } catch {
        return new Response(null, { status: 404 });
      }
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});

const line = (id: string, profileName: string, w: string, h: string, qty = "1"): LineItem => ({
  id,
  widthCm: w,
  heightCm: h,
  qty,
  profileName,
  unitPrice: "1800",
  addons: [],
  subtotal: 1800 * (Number(w) / 100) * (Number(h) / 100) * Number(qty),
  location: "סלון",
});

function sampleCosting() {
  const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
  const catalog = effectiveCatalog(settings);
  const project = newProject("q", settings);
  project.lines.a = { templateId: "t45" };
  project.lines.b = { templateId: "t111" };
  project.lines.c = { templateId: "t110" };
  const items = [line("a", "7300 זכוכית ורשת", "176", "173", "2"), line("b", "5600 כנף ורשת", "90", "120"), line("c", "7600 זכוכית", "300", "230")];
  return computeProject({ items, taxPercentText: "18" }, project, settings, catalog);
}

const ctx = { customerName: "ישראל ישראלי", quoteLabel: "הצעה מס׳ 0012", dateMs: Date.UTC(2026, 10, 27), supplierName: "זכוכית הצפון" };

describe("production documents", () => {
  it("computes glass for 7300, 5600 and 7600 from the template formulas", () => {
    const c = sampleCosting();
    const byRef = (lineId: string) => c.glassRows.filter((g) => g.lineId === lineId);
    // 5600 דריי קיפ: L-118 × H-118, build-up 6-10-5 (5 mm inside).
    expect(byRef("b")[0]).toMatchObject({ widthMm: 782, heightMm: 1082, qty: 1, config: "6-10-5" });
    // 7600 sliding door: L/2-67 × H-146, two panes.
    expect(byRef("c")[0]).toMatchObject({ widthMm: 1433, heightMm: 2154, qty: 2, config: "6-12-6" });
    // Two units of the 7300 window → four panes.
    expect(byRef("a")[0].qty).toBe(4);
    expect(c.groups.length).toBeGreaterThan(10);
    expect(c.costs.aluminum).toBeGreaterThan(0);
  });

  it("builds the hardware order, cutting list and cost report PDFs", async () => {
    const c = sampleCosting();
    for (const bytes of [
      await buildHardwareOrderPdf(c.hardware, ctx, { withPrices: false }),
      await buildHardwareOrderPdf(c.hardware, ctx, { withPrices: true }),
      await buildCuttingPdf(c, ctx, { kerfMm: 4, trimMm: 10 }),
      await buildCostReportPdf(c, ctx),
    ]) {
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBeGreaterThan(0);
    }
  }, 30_000);

  it("shows an imported job's expenses to the customer at the price after the markup, never the real cost", async () => {
    const settings = structuredClone(DEFAULT_COSTING_SETTINGS);
    const project = { ...newProject("q", settings), extraCosts: [{ id: "x", name: "מכס ומסים", amount: 500 }, { id: "y", name: "הובלה ימית", amount: 0 }] };
    const supplierCost = { supplierName: "EKLIEN", profileSeries: "AWR75", currency: "USD", unitPriceOriginal: 200, screenPriceOriginal: 0, lineTotalOriginal: 400, unitCostIls: 740, markupPercent: 50, widthCm: 80, heightCm: 100, quantity: 2, shippingShareIls: 100, convertedAt: 0, reference: "W-1" } as SupplierLineCost;
    const items: LineItem[] = [{ ...line("a", "EKLIEN · AWR75", "80", "100", "2"), unitPrice: "0", priceBasis: "per_unit", manualUnitPrice: "1110", subtotal: 2220, supplierCost }];
    const c = computeProject({ items, taxPercentText: "18" }, project, settings, effectiveCatalog(settings));
    const view = customerCostView(c, project);
    expect(view.lines[0]).toMatchObject({ reference: c.lines[0].reference, series: "AWR75", size: "80×100", units: 2, unitPrice: 1110, total: 2220 });
    // Packing ₪100 a unit with the same 50% markup as the window.
    expect(view.packing).toBe(300);
    expect(view.extras).toEqual([{ name: "מכס ומסים", amount: 500 }]);
    expect(view.total).toBe(2220 + 300 + 500 + view.installation);
    // A percentage chosen in the internal tab: real cost ₪740 + 20% = ₪888 a window, packing likewise.
    const chosen = customerCostView(c, { ...project, customerMarkup: { enabled: true, percent: 20 } });
    expect(chosen.lines[0]).toMatchObject({ unitPrice: 888, total: 1776 });
    expect(chosen.packing).toBe(240);
    expect(customerCostView(c, { ...project, customerMarkup: { enabled: false, percent: 20 } }).lines[0].unitPrice).toBe(1110);
    const doc = await PDFDocument.load(await buildCustomerCostsPdf(view, ctx));
    expect(doc.getPageCount()).toBe(1);
  }, 30_000);
});

describe("customer PDF stays free of internal costs", () => {
  const current = {
    ...DEFAULT_STATE.current,
    customerName: "לקוח",
    items: [line("a", "7300 זכוכית ורשת", "176", "173")],
  };
  const glassTypes = DEFAULT_STATE.production.settings.glassTypes;

  it("copies glass names and descriptions only — never purchase prices", () => {
    const payload = toCustomerPdfPayload(current, { glassTypes });
    expect(payload.glassOptions?.map((g) => g.name)).toEqual(["זכוכית שקופה", "אנטי סאן", "Low-E"]);
    const json = JSON.stringify(payload);
    expect(json).not.toContain("pricePerM2");
    expect(json).not.toContain("kgPrice");
    expect(json).not.toContain("production");
    expect(payload.originalHardwareNote).toBe(true);
  });

  it("can switch off the glass section and the hardware note per quotation", () => {
    const payload = toCustomerPdfPayload({ ...current, glassOptionsSection: false, originalHardwareNote: false }, { glassTypes });
    expect(payload.glassOptions).toBeUndefined();
    expect(payload.originalHardwareNote).toBe(false);
  });

  it("adds one glass-options page at the end of the quotation", async () => {
    const base = { ...toCustomerPdfPayload({ ...current, includeProductDetails: false }, { glassTypes }), pdfDateMs: Date.UTC(2026, 10, 27) };
    const withGlass = await PDFDocument.load(await buildQuotePdfBytes(base));
    const without = await PDFDocument.load(await buildQuotePdfBytes({ ...base, glassOptions: undefined }));
    expect(withGlass.getPageCount()).toBe(without.getPageCount() + 1);
  }, 30_000);
});

describe("glass options page only when relevant", () => {
  const glassTypes = DEFAULT_STATE.production.settings.glassTypes;
  it("is left out for a quote without windows or doors, and gives examples to the built-in types", () => {
    const pergola = { ...DEFAULT_STATE.current, items: [line("a", "פרגולה אלומיניום", "400", "300")] };
    expect(toCustomerPdfPayload(pergola, { glassTypes }).glassOptions).toBeUndefined();
    const windows = { ...DEFAULT_STATE.current, items: [line("a", "7300 חלון הזזה", "176", "173")] };
    const opts = toCustomerPdfPayload(windows, { glassTypes }).glassOptions!;
    expect(opts.find((o) => o.id === "low_e")?.examples).toContain("ממוזג");
    expect(JSON.stringify(opts)).not.toContain("pricePerM2");
  });
});
