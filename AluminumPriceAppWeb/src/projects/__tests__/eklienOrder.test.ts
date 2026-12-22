import { writeFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_STATE } from "../../appState";
import { defaultEklienConfig, DEFAULT_EKLIEN_DEFAULTS, computeEklienQuote } from "../../quote/eklienPricing";
import type { AppState, LineItem, Quote } from "../../types";
import { eklienPaymentRows, eklienPaymentTotals, refreshedEklienRequest } from "../eklienOrder";
import { buildEklienJobPdf } from "../eklienOrderPdf";

const cfg = { ...defaultEklienConfig("sliding_door", DEFAULT_EKLIEN_DEFAULTS), liftSlide: true, liftSlideSet: "gu-2" };
const line = (id: string, ref: string, extra: Partial<LineItem> = {}): LineItem =>
  ({ id, profileName: "EKLIEN · SLM2-118", unitPrice: "0", manualUnitPrice: "9999", widthCm: "300", heightCm: "240", qty: "2", addons: [], eklien: cfg, location: ref, ...extra }) as unknown as LineItem;
const klil = { ...line("b", "W-02"), eklien: undefined, profileName: "קליל 7300" } as LineItem;
const quote = { id: "q1", customerId: "", status: "approved", items: [line("a", "D-01"), klil] } as unknown as Quote;
const state = { ...DEFAULT_STATE, quotes: [quote], eklienDefaults: DEFAULT_EKLIEN_DEFAULTS } as unknown as AppState;

describe("sending a confirmed EKLIEN job", () => {
  it("lists only the EKLIEN windows with the supplier price we pay, not the customer's", () => {
    const rows = eklienPaymentRows(quote, state);
    expect(rows).toHaveLength(1);
    const unit = computeEklienQuote(cfg, 300, 240)!.unitUsd;
    expect(rows[0]).toMatchObject({ units: 2, unitUsd: unit, totalUsd: Math.round(unit * 2 * 100) / 100, source: "list" });
    expect(rows[0].spec).toContain("SLM2");
    expect(eklienPaymentTotals(rows, 3.65).usd).toBe(rows[0].totalUsd);
    expect(JSON.stringify(rows)).not.toContain("9999");
  });

  it("prefers the supplier's own quotation price", () => {
    const q = { ...quote, items: [line("a", "D-01", { supplierCost: { currency: "USD", unitPriceOriginal: 1500, screenPriceOriginal: 100 } as never })] } as Quote;
    expect(eklienPaymentRows(q, state)[0]).toMatchObject({ unitUsd: 1600, totalUsd: 3200, source: "quoted" });
  });

  it("refreshing keeps the request's number and id, and the file ends with the amount to pay", async () => {
    const first = { ...refreshedEklienRequest(state, quote, undefined), number: 7 };
    const again = refreshedEklienRequest(state, quote, first);
    expect(again).toMatchObject({ id: first.id, number: 7 });
    expect(again.items).toHaveLength(1);
    const rows = eklienPaymentRows(quote, state);
    const bytes = await buildEklienJobPdf(again, rows, eklienPaymentTotals(rows, 3.65), "en");
    const { buildRfqPdfBytes } = await import("../../rfq/pdf/rfqPdf");
    const plain = await PDFDocument.load(await buildRfqPdfBytes(again, { lang: "en" }));
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(plain.getPageCount() + 1);
    if (process.env.OUT) writeFileSync(process.env.OUT, bytes);
  }, 30_000);
});
