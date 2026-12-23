import { describe, expect, it } from "vitest";
import { createRfqItem } from "../presets";
import { createSupplierRequest, rfqUuid } from "../rfqState";
import { backfillSupplierCosts, buildCustomerQuoteFromRfq } from "../toCustomerQuote";
import { applyQuotationToRequest } from "../import/quotationImport";
import { applyEklienToLine, defaultEklienConfig } from "../../quote/eklienPricing";
import { parseLooseNumber } from "../../quote/pricing";
import type { LineItem } from "../../types";
import { toCustomerPdfItem } from "../../quote/customerPayload";
import { priceListUnitUsd, supplierLineView, supplierPerM2, supplierPriceRows, supplierUnitOriginal, supplierEklienSeries } from "../../quote/supplierCost";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog, newProject } from "../../production/catalog";
import { computeProject } from "../../production/compute";
import type { Quote } from "../../types";

function request() {
  const req = createSupplierRequest({
    company: { name: "Company", contactPerson: "", phone: "050", email: "a@b.c", address: "", website: "" },
    defaultUnit: "cm",
  });
  req.number = 7;
  req.supplier.name = "Ekleindoor / KLEIN (EKLIEN)";
  req.supplierProfileId = "sup-ekleindoor";
  const w = createRfqItem({ id: rfqUuid(), openingType: "sliding_window", unit: "cm", reference: "W-01" });
  w.widthCm = 200;
  w.heightCm = 150;
  w.quantity = 2;
  w.supplierPrice = {
    currency: "USD",
    unitPriceOriginal: 306,
    screenPriceOriginal: 25,
    lineTotalOriginal: 662,
    unitPriceIls: 1132.2,
    screenPriceIls: 92.5,
    lineTotalIls: 2449.4,
    profileSeries: "SWR110-3",
    remarks: "white",
  };
  req.items = [w];
  req.supplierQuotation = {
    quotationNumber: "K-88",
    quotationDate: "2026-12-01",
    currency: "USD",
    exchangeRateToIls: 3.7,
    productSubtotalOriginal: 662,
    packagingOriginal: null,
    inlandTransportOriginal: null,
    grandTotalOriginal: 662,
    productSubtotalIls: 2449.4,
    packagingIls: null,
    inlandTransportIls: null,
    grandTotalIls: 2449.4,
    importedAt: Date.now(),
    sourceFileName: "q.xlsx",
  };
  return req;
}

const opts = { customerName: "Customer", markupPercent: 30, shippingIls: 0, deliveryIls: 0, laborIls: 0 };

describe("supplier prices on converted quote lines", () => {
  it("keeps the supplier's original price of each window on the line", () => {
    const line = buildCustomerQuoteFromRfq(request(), opts).items[0];
    const s = line.supplierCost!;
    expect(s).toMatchObject({
      supplierName: "Ekleindoor / KLEIN (EKLIEN)",
      requestNumber: 7,
      quotationNumber: "K-88",
      reference: "W-01",
      currency: "USD",
      unitPriceOriginal: 306,
      screenPriceOriginal: 25,
      exchangeRateToIls: 3.7,
      unitCostIls: 1224.7,
      markupPercent: 30,
      widthCm: 200,
      heightCm: 150,
      quantity: 2,
      profileSeries: "SWR110-3",
    });
    expect(supplierUnitOriginal(s)).toBe(331);
    // 306 USD for 3 m²
    expect(supplierPerM2(s)).toBe(102);
    expect(supplierEklienSeries(s)?.id).toBe("SWR110-3");
    // The EKLIEN price list for 200×150 in 2 glass panels of 1.5 m² (the screen runs on the third track) × $102
    expect(priceListUnitUsd(s, "sliding_window")).toBe(306);
    // Three glass panels of 1 m² are charged at the 1.5 m² minimum each
    expect(priceListUnitUsd(s, "sliding_window", 3)).toBe(459);
    expect(priceListUnitUsd({ ...s, profileSeries: "special", remarks: undefined })).toBeNull();
    const v = supplierLineView(line)!;
    expect(v.costIls).toBe(2449.4);
    expect(v.sellIls).toBe(Math.round(1224.7 * 1.3 * 100) / 100 * 2);
    expect(v.sizeChanged).toBe(false);
    expect(supplierLineView({ ...line, widthCm: "210" })!.sizeChanged).toBe(true);
  });

  it("never puts the supplier price on the customer document", () => {
    const line = buildCustomerQuoteFromRfq(request(), opts).items[0];
    const pdf = toCustomerPdfItem(line) as unknown as Record<string, unknown>;
    expect(pdf.supplierCost).toBeUndefined();
    expect(JSON.stringify(pdf)).not.toMatch(/[:"]306[,"}]/);
  });

  it("production costs count the window as bought from the supplier", () => {
    const line = buildCustomerQuoteFromRfq(request(), opts).items[0];
    const settings = { ...DEFAULT_COSTING_SETTINGS, labor: { manufacturingPerUnit: 500, manufacturingPerM2: 0, installationPerUnit: 100, installationPerM2: 0 } };
    const c = computeProject({ items: [line], taxPercentText: "18" }, { ...newProject("q", settings), extraCosts: [] }, settings, effectiveCatalog(settings));
    const l = c.lines[0];
    expect(l.purchaseCost).toBe(2449.4);
    expect(l.aluminumCost + l.glassCost + l.hardwareCost + l.shutterCost + l.screenCost).toBe(0);
    // installation only (no manufacturing for a ready-made window)
    expect(l.laborCost).toBe(200);
    expect(l.totalCost).toBe(2649.4);
    expect(c.costs.purchased).toBe(2449.4);
    expect(c.costs.total).toBe(2649.4);
    expect(c.estimates).toEqual([]);
    expect(c.glassRows).toEqual([]);
  });

  it("lists every saved window with a supplier price for the production price list", () => {
    const items = buildCustomerQuoteFromRfq(request(), opts).items;
    const quote = { id: "q1", customerId: "c1", title: "הצעת מחיר", date: 1, items, taxPercent: 18, quoteNumber: 12 } as Quote;
    const rows = supplierPriceRows([quote], [{ id: "c1", name: "דני", createdAt: 1 }]);
    expect(rows).toHaveLength(1);
    expect(rows[0].customerName).toBe("דני");
  });

  it("restores supplier prices on quotes converted before they were kept, with the supplier's own file row", () => {
    const req = request();
    const imported = applyQuotationToRequest(
      req,
      {
        lines: [
          { reference: "W-01", productType: "Sliding window", profileSeries: "SWR110-3", widthMm: 2000, heightMm: 1500, quantity: 2, unitPriceOriginal: 306, screenPriceOriginal: 25, lineTotalOriginal: 662, remarks: "white", currency: "USD" },
        ],
        summary: { quotationNumber: "K-88", quotationDate: "", customer: "", project: "", currency: "USD", validityDays: null, productSubtotalOriginal: 662, packagingOriginal: 40, inlandTransportOriginal: 60, grandTotalOriginal: 762 },
        currency: "USD",
        itemsSheetName: "Items",
      },
      { exchangeRateToIls: 3.7, sourceFileName: "eklien.csv" }
    ).request;
    expect(imported.items[0].supplierPrice?.quoted).toMatchObject({ productType: "Sliding window", widthMm: 2000, heightMm: 1500, quantity: 2, unitPrice: 306 });
    // An old conversion: the line has no supplier price.
    const { supplierCost: _drop, ...old } = buildCustomerQuoteFromRfq(imported, opts).items[0];
    void _drop;
    const quote = { id: "q1", items: [old as LineItem] };
    const [filled] = backfillSupplierCosts([quote], [imported]);
    const s = filled.items[0].supplierCost!;
    expect(s).toMatchObject({ reference: "W-01", unitPriceOriginal: 306, unitCostIls: 1224.7, markupPercent: 30, backfilled: true, sourceFileName: "eklien.csv" });
    expect(s.quoted?.productType).toBe("Sliding window");
    // packaging + transport $100 = ₪370 over one line of 2 units → ₪185 a unit
    expect(s.shippingShareIls).toBe(185);
    // Nothing to do the second time.
    expect(backfillSupplierCosts([filled], [imported])[0]).toBe(filled);

    const settings = { ...DEFAULT_COSTING_SETTINGS, labor: { manufacturingPerUnit: 500, manufacturingPerM2: 0, installationPerUnit: 0, installationPerM2: 0 } };
    const c = computeProject({ items: filled.items, taxPercentText: "18" }, { ...newProject("q", settings), extraCosts: [] }, settings, effectiveCatalog(settings));
    expect(c.costs.purchased).toBe(2449.4);
    expect(c.costs.purchaseShipping).toBe(370);
    expect(c.costs.aluminum + c.costs.glass + c.costs.hardware).toBe(0);
  });

  it("an EKLIEN calculator line costs its price-list price before the markup", () => {
    const base = { id: "e1", profileName: "", widthCm: "100", heightCm: "120", qty: "1", unitPrice: "0", addons: [] } as unknown as LineItem;
    const line = applyEklienToLine(base, defaultEklienConfig("casement_window", { usdToIls: 3.7, markupPercent: 30 }), parseLooseNumber);
    const settings = { ...DEFAULT_COSTING_SETTINGS, labor: { manufacturingPerUnit: 500, manufacturingPerM2: 0, installationPerUnit: 0, installationPerM2: 0 } };
    const c = computeProject({ items: [line], taxPercentText: "18" }, { ...newProject("q", settings), extraCosts: [] }, settings, effectiveCatalog(settings));
    // 1.5 m² minimum × $56 + one opening sash $95 = $179 × 3.7
    expect(c.lines[0].supplier?.source).toBe("price_list");
    expect(c.costs.purchased).toBeCloseTo(662.3, 1);
    expect(c.costs.aluminum + c.costs.glass + c.costs.hardware + c.costs.labor).toBe(0);
  });
});
