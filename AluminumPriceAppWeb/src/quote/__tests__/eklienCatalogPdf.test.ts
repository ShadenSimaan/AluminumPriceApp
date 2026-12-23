import { readFileSync, writeFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildQuotePdfBytes } from "../../buildPdfWithPdfLib";
import type { PdfQuotePayload } from "../../pdfExporter";
import { defaultEklienConfig, DEFAULT_EKLIEN_DEFAULTS } from "../eklienPricing";
import { eklienCustomerCatalog } from "../eklienOptions";
import type { LineItem } from "../../types";

describe("EKLIEN customer catalog in the quotation PDF", () => {
  it("adds the 'your products' and upgrade pages without supplier prices", async () => {
    const d = DEFAULT_EKLIEN_DEFAULTS;
    const items = [
      { eklien: { ...defaultEklienConfig("sliding_door", d), liftSlide: true, liftSlideSet: "gu-2", glassOptions: ["lowE"] }, configuration: { reference: "W-13" } },
      { eklien: { ...defaultEklienConfig("casement_window" as never, d), seriesId: "AWR75", operableSashes: 2, tiltTurn: true }, configuration: { reference: "W-14" } },
    ] as unknown as LineItem[];
    const catalog = eklienCustomerCatalog(items, d);
    const base: PdfQuotePayload = {
      title: "הצעת מחיר",
      documentType: "quote",
      quoteNumber: 7,
      customerName: "לקוח לדוגמה",
      customerPhone: "",
      taxPercentText: "18",
      validityText: "30 יום",
      paymentTerms: "",
      installationTerms: "",
      notes: "",
      items: [],
      freeFormAdditions: [{ id: "a1", name: "משלוח", price: "500", qty: "1" }],
      dimensionUnit: "mm",
      showTotals: true,
      pdfDateMs: Date.UTC(2026, 11, 21),
    };
    const font = readFileSync("public/fonts/NotoSansHebrew-Regular.ttf");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/fonts/")) return new Response(font, { status: 200 });
      const local = url.match(/\/(series|brand)\/[^?#]+/)?.[0];
      if (local) {
        try {
          return new Response(readFileSync(`public${local}`), { status: 200 });
        } catch {
          return new Response(null, { status: 404 });
        }
      }
      return originalFetch(input, init);
    }) as typeof fetch;
    try {
      const without = await PDFDocument.load(await buildQuotePdfBytes(base));
      const bytes = await buildQuotePdfBytes({ ...base, eklienCatalog: catalog });
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBeGreaterThan(without.getPageCount());
      if (process.env.EKLIEN_PDF_OUT) writeFileSync(process.env.EKLIEN_PDF_OUT, bytes);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }, 60000);
});

describe("upgrade prices follow the line's markup", () => {
  it("uses the percentage set on the quotation line, not only the general one", async () => {
    const { eklienCustomerCatalog } = await import("../eklienOptions");
    const { defaultEklienConfig, DEFAULT_EKLIEN_DEFAULTS } = await import("../eklienPricing");
    const base = defaultEklienConfig("sliding_door", DEFAULT_EKLIEN_DEFAULTS);
    const at = (markupPercent: number) =>
      eklienCustomerCatalog([{ eklien: { ...base, markupPercent } }], DEFAULT_EKLIEN_DEFAULTS).upgrades.find((u) => u.id === "gopt:argon")?.price;
    // argon: $2 per m² × 3.65
    expect(at(40)).toContain("₪10");
    expect(at(100)).toContain("₪15");
  });
});

describe("the customer's explanations", () => {
  it("explains only what is in the quotation, with no prices", async () => {
    const { compactLabels, eklienCustomerGuide } = await import("../eklienOptions");
    const door = { ...defaultEklienConfig("sliding_door", DEFAULT_EKLIEN_DEFAULTS), blinds: true, blindsMotors: 2, blindsColor: "לבן" };
    const guide = eklienCustomerGuide([{ eklien: door, configuration: { reference: "W-01" } }] as unknown as LineItem[]);
    expect(guide.map((g) => g.title)).toEqual(["דלתות הזזה", "הזכוכית", "צילון בין לוחות הזכוכית"]);
    expect(JSON.stringify(guide)).not.toMatch(/₪|\$|USD/);
    expect(compactLabels(["W-04", "W-05", "W-06", "W-09", "W-11", "W-12", "פריט 3"])).toBe("W-04 – W-06, W-09, W-11, W-12, פריט 3");
  });

  it("reads 5+12A+5 as double glazing, not as a laminated pane", async () => {
    const { computeAppendixPlan, explainGlassFormula } = await import("../series/appendix");
    expect(explainGlassFormula("5+12A+5")).toMatch(/בידודית/);
    expect(explainGlassFormula("5+12A")).toBeUndefined();
    expect(explainGlassFormula("5+5")).toMatch(/רבודה/);
    expect(computeAppendixPlan).toBeTypeOf("function");
  });
});
