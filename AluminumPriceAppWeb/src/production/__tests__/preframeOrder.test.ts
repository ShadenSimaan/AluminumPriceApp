import { describe, expect, it } from "vitest";
import { newPreframeRow, normalizePreframeOrder, preframeTotals, rowMeters, rowsFromItems } from "../preframeOrder";
import { buildPreframeOrderPdf, preframeOrderCsv } from "../pdf/productionPdfs";
import type { LineItem } from "../../types";

describe("הזמנת פריקסטים", () => {
  it("counts running metres for 4 and 3 sides", () => {
    expect(rowMeters(newPreframeRow({ widthCm: 180, heightCm: 220, qty: 1, sides: 4 }))).toBeCloseTo(8);
    // 3 sides: one width + two heights, × qty
    expect(rowMeters(newPreframeRow({ widthCm: 100, heightCm: 210, qty: 2, sides: 3 }))).toBeCloseTo(10.4);
  });

  it("totals only complete rows and prices per metre", () => {
    const order = {
      ...normalizePreframeOrder({}),
      pricePerM: 50,
      rows: [newPreframeRow({ widthCm: 180, heightCm: 220, qty: 1 }), newPreframeRow({ widthCm: 0, heightCm: 100, qty: 3 })],
    };
    expect(preframeTotals(order)).toEqual({ pieces: 1, meters: 8, cost: 400 });
  });

  it("copies sizes from items with dimensions only", () => {
    const items = [
      { id: "a", widthCm: "240", heightCm: "150", qty: "2", unitPrice: "900", location: "סלון", addons: [], subtotal: 0 },
      { id: "b", widthCm: "", heightCm: "", qty: "1", unitPrice: "100", addons: [], subtotal: 0 },
    ] as unknown as LineItem[];
    const rows = rowsFromItems(items);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lineId: "a", widthCm: 240, heightCm: 150, qty: 2, location: "סלון", sides: 4 });
  });

  it("keeps saved data through normalisation", () => {
    const saved = { rows: [{ id: "x", reference: "W1", location: "", widthCm: "120", heightCm: 130, qty: 1, sides: 3, note: "n" }], supplier: "ספק", material: "פח", notes: "", pricePerM: "40" };
    const n = normalizePreframeOrder(saved);
    expect(n.rows[0]).toMatchObject({ id: "x", widthCm: 120, heightCm: 130, sides: 3 });
    expect(n.pricePerM).toBe(40);
    expect(normalizePreframeOrder(undefined).rows).toEqual([]);
  });

  it("builds the supplier PDF and the Excel file", async () => {
    const order = { ...normalizePreframeOrder({}), supplier: "ספק", rows: [newPreframeRow({ reference: "W-01", widthCm: 180, heightCm: 220, qty: 2 })], pricePerM: 55 };
    const ctx = { customerName: "משפחת כהן", quoteLabel: "הצעה מס׳ 0001", dateMs: Date.now() };
    const bytes = await buildPreframeOrderPdf(order, ctx, { withPrices: true });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const csv = preframeOrderCsv(order, false);
    expect(csv).toContain("W-01");
    expect(csv).not.toContain("מחיר");
  }, 20000);
});
