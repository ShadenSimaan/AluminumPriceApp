import { describe, expect, it } from "vitest";
import { newPreframeRow, normalizePreframeOrder, preframeShape, preframeWhatsappMessage, preframeTotals, rowMeters, rowsFromItems, totalHeightCm } from "../preframeOrder";
import { buildPreframeOrderPdf, preframeOrderCsv } from "../pdf/productionPdfs";
import type { LineItem } from "../../types";

describe("הזמנת פריקסטים", () => {
  it("counts running metres for 4 and 3 sides", () => {
    expect(rowMeters(newPreframeRow({ widthCm: 180, heightCm: 220, qty: 1, sides: 4 }))).toBeCloseTo(8);
    // 3 sides: one width + two heights, × qty
    expect(rowMeters(newPreframeRow({ widthCm: 100, heightCm: 210, qty: 2, sides: 3 }))).toBeCloseTo(10.4);
  });

  it("counts the outline of the T (shutter box on top of the window)", () => {
    // shutter 200×30 over window 160×150: horizontals 2×200, verticals 2×180 → 7.6 m
    const r = newPreframeRow({ shutterWidthCm: 200, shutterHeightCm: 30, widthCm: 160, heightCm: 150, qty: 1, sides: 4 });
    expect(totalHeightCm(r)).toBe(180);
    expect(rowMeters(r)).toBeCloseTo(7.6);
    // 3 sides leaves the window's bottom open, × 2 pieces
    expect(rowMeters({ ...r, sides: 3, qty: 2 })).toBeCloseTo((7.6 - 1.6) * 2);
    // half a shutter box (no height) = no shutter box
    expect(rowMeters({ ...r, shutterHeightCm: 0 })).toBeCloseTo((2 * 160 + 2 * 150) / 100);
  });

  it("centres the window under the shutter box", () => {
    const shape = preframeShape(newPreframeRow({ shutterWidthCm: 200, shutterHeightCm: 30, widthCm: 160, heightCm: 150 }));
    expect(shape).toMatchObject({ width: 200, height: 180, shutter: { x: 0, width: 200, height: 30 }, window: { x: 20, y: 30, width: 160, height: 150 } });
    expect(shape.outline).toHaveLength(8);
    expect(shape.bottom).toEqual([{ x: 180, y: 180 }, { x: 20, y: 180 }]);
    const plain = preframeShape(newPreframeRow({ widthCm: 100, heightCm: 120 }));
    expect(plain.shutter).toBeUndefined();
    expect(plain.outline).toHaveLength(4);
  });

  it("keeps the supplier phone and writes the WhatsApp message", () => {
    const order = { ...normalizePreframeOrder({ supplierPhone: "050-1234567" }), supplier: "פח בע״מ", material: "פח 1.5", rows: [newPreframeRow({ widthCm: 180, heightCm: 220, qty: 2 })] };
    expect(order.supplierPhone).toBe("050-1234567");
    expect(normalizePreframeOrder({}).supplierPhone).toBe("");
    const msg = preframeWhatsappMessage(order, { customerName: "משפחת כהן", quoteLabel: "הצעה מס׳ 0001", companyName: "אלום" });
    expect(msg).toContain("שלום פח בע״מ,");
    expect(msg).toContain("משפחת כהן (הצעה מס׳ 0001)");
    expect(msg).toContain("2 פריקסטים, 16 מטר רץ, פח 1.5.");
    expect(msg.split("\n").at(-1)).toBe("אלום");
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
    const saved = { rows: [{ id: "x", reference: "W1", location: "", widthCm: "120", heightCm: 130, qty: 1, sides: 3, note: "n" }, { id: "y", widthCm: 100, heightCm: 100, shutterWidthCm: "130", shutterHeightCm: 25, wallThicknessCm: "22" }], supplier: "ספק", material: "פח", notes: "", pricePerM: "40" };
    const n = normalizePreframeOrder(saved);
    // orders saved before the shutter box existed have none
    expect(n.rows[0]).toMatchObject({ id: "x", widthCm: 120, heightCm: 130, sides: 3, shutterWidthCm: 0, shutterHeightCm: 0 });
    expect(n.rows[1]).toMatchObject({ shutterWidthCm: 130, shutterHeightCm: 25, wallThicknessCm: 22 });
    expect(n.rows[0].wallThicknessCm).toBe(0);
    expect(n.pricePerM).toBe(40);
    expect(normalizePreframeOrder(undefined).rows).toEqual([]);
  });

  it("builds the supplier PDF and the Excel file", async () => {
    const order = { ...normalizePreframeOrder({}), supplier: "ספק", rows: [newPreframeRow({ reference: "W-01", widthCm: 180, heightCm: 220, qty: 2 }), newPreframeRow({ reference: "W-02", shutterWidthCm: 200, shutterHeightCm: 30, widthCm: 160, heightCm: 150, sides: 3 }), newPreframeRow({ reference: "W-03", wallThicknessCm: 25, shutterWidthCm: 120, shutterHeightCm: 25, widthCm: 100, heightCm: 120 }), newPreframeRow({ reference: "W-04", shutterWidthCm: 260, shutterHeightCm: 30, widthCm: 240, heightCm: 210 })], pricePerM: 55 };
    const ctx = { customerName: "משפחת כהן", quoteLabel: "הצעה מס׳ 0001", dateMs: Date.now() };
    const bytes = await buildPreframeOrderPdf(order, ctx, { withPrices: true });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const csv = preframeOrderCsv(order, false);
    expect(csv).toContain("W-01");
    expect(csv).toContain("תריס רוחב");
    expect(csv).toContain("עובי קיר");
    expect(csv).not.toContain("מחיר");
  }, 20000);
});
