import { describe, expect, it } from "vitest";
import { createRfqItem } from "../../rfq/presets";
import type { RfqOpeningType, SupplierLineCost } from "../../rfq/types";
import type { LineItem, Profile } from "../../types";
import { EKLEIN_ID, KLIL_ID } from "../manufacturers";
import { eklienMatchRows, needsEklienPricing, priceLinesByEklienList } from "../eklienLink";
import { lineItemFromWindow, withSubtotal } from "../windowLine";

const D = { usdToIls: 3.7, markupPercent: 30 };
const profiles: Profile[] = [
  { id: "eklien-AWR75", name: "EKLIEN AWR75 — חלון / דלת ציר", unitPrice: 269, manufacturerId: EKLEIN_ID },
  { id: "kalil-5600", name: "5600 חלון ציר", unitPrice: 900, manufacturerId: KLIL_ID },
];

/** A line as the RFQ → customer quote conversion makes it: supplier cost + markup, no catalog link. */
function imported(ref: string, type: RfqOpeningType, w: number, h: number, series: string, extra: (it: ReturnType<typeof createRfqItem>) => void = () => {}, cost = 500): LineItem {
  const item = createRfqItem({ id: ref, openingType: type, unit: "mm", reference: ref });
  item.widthCm = w;
  item.heightCm = h;
  extra(item);
  const line = lineItemFromWindow(item, [], { profileName: `EKLIEN · ${series}`, unitPrice: "0", priceBasis: "per_unit", details: "" });
  const supplierCost = { supplierName: "Ekleindoor / KLEIN", profileSeries: series, unitCostIls: cost, markupPercent: 40, reference: ref } as SupplierLineCost;
  return withSubtotal({ ...line, manualUnitPrice: "1624.98", priceBasis: "per_unit", supplierCost });
}

describe("linking imported EKLIEN windows to the catalog and the price list", () => {
  it("prices a sliding window by its series, panel count and the panel minimum", () => {
    const line = imported("W-01", "sliding_window", 160, 112.5, "SWR110-3");
    expect(needsEklienPricing(line, profiles)).toBe(true);
    const { items, count } = priceLinesByEklienList([line], profiles, D);
    expect(count).toBe(1);
    const out = items[0];
    // 1.8 m² over 2 panels, 1.5 m² minimum a panel → 3 m² × $102 × 3.7 × 1.3
    expect(out.eklien?.seriesId).toBe("SWR110-3");
    expect(out.eklien?.panels).toBe(2);
    expect(out.manualUnitPrice).toBe("1472");
    expect(out.subtotal).toBe(1472);
    // The supplier's real price stays as the cost.
    expect(out.supplierCost?.unitCostIls).toBe(500);
    expect(needsEklienPricing(out, profiles)).toBe(false);
  });

  it("prices by the configuration list only, and reprices a window that still carries an old cost-matching extra", () => {
    const [line] = priceLinesByEklienList([imported("W-01", "sliding_window", 160, 112.5, "SWR110-3", () => {}, 1160.7)], profiles, D).items;
    // List: 3 m² × $102 × 3.7 × 1.3 — no extra to reach the supplier's ₪1,160.7
    expect(line.eklien!.extraUsd).toBe(0);
    expect(line.manualUnitPrice).toBe("1472");
    const old = { ...line, eklien: { ...line.eklien!, extraUsd: 7.7 }, manualUnitPrice: "1509" };
    expect(needsEklienPricing(old, profiles)).toBe(true);
    expect(priceLinesByEklienList([old], profiles, D).items[0].manualUnitPrice).toBe("1472");
  });

  it("matches a sample supplier quote AWR75 Tilt & Turn window: 1.5 m² × ($56 + $5 Low-E) + $95 HOPO + $30 screen = $216.50", () => {
    const line = imported("W-04", "casement_window", 80.5, 106.5, "AWR75", (it) => {
      it.glassSpec.coatings = ["low_e"];
    });
    line.supplierCost = { ...line.supplierCost!, currency: "USD", unitPriceOriginal: 186.5, screenPriceOriginal: 30, remarks: "Fixed security diamond mesh screen" };
    const rows = eklienMatchRows([line], profiles, { usdToIls: 3.65, markupPercent: 40 });
    expect(rows[0]).toMatchObject({ listUsd: 216.5, quotedUsd: 216.5 });
  });

  it("reads a series written without its track suffix (SWR110)", () => {
    const { items } = priceLinesByEklienList([imported("W-02", "sliding_window", 159, 112.5, "SWR110")], profiles, D);
    expect(items[0].eklien?.seriesId).toBe("SWR110-3");
  });

  it("adds the screens and Low-E the window asks for; a fixed window has no opening sash", () => {
    const casement = imported("W-04", "casement_window", 80.5, 106.5, "AWR75", (it) => {
      it.insectScreen = "required";
      it.glassSpec.coatings = ["low_e"];
    });
    const fixed = imported("W-34", "fixed_window", 607, 245, "AWR75");
    const { items } = priceLinesByEklienList([casement, fixed], profiles, D);
    expect(items[0].eklien).toMatchObject({ seriesId: "AWR75", product: "window", operableSashes: 1, screens: 1, glassOptions: ["lowE"] });
    expect(items[1].eklien).toMatchObject({ seriesId: "AWR75", operableSashes: 0, screens: 0 });
    // 14.87 m² × $56 × 3.7 × 1.3
    expect(items[1].manualUnitPrice).toBe(String(Math.round(Math.round(14.8715 * 56 * 100) / 100 * 3.7 * 1.3)));
  });

  it("prices blinds (צילון) the request asks for at $65 a m² of the window, at the settings' rate and markup", () => {
    const withBlinds = imported("W-31", "casement_window", 200, 150, "AWR75", (it) => {
      it.shading = [{ id: "s", type: "interior", appliesTo: [], customType: "", location: "", color: "", operation: "motorized", control: "", dimensions: "", installation: "", notes: "", confirmation: "not_verified" }];
    });
    const R = { usdToIls: 3.65, markupPercent: 40 };
    const [plain] = priceLinesByEklienList([imported("W-30", "casement_window", 200, 150, "AWR75")], profiles, R).items;
    const [blinds] = priceLinesByEklienList([withBlinds], profiles, R).items;
    expect(blinds.eklien?.blinds).toBe(true);
    expect(plain.eklien?.blinds).toBe(false);
    // Motorized: 3 m² × $65 + one $75 motor (one glass unit), × 3.65 × 1.4
    expect(blinds.eklien?.blindsMotors).toBe(1);
    expect(Number(blinds.manualUnitPrice) - Number(plain.manualUnitPrice)).toBeCloseTo((3 * 65 + 75) * 3.65 * 1.4, -1);
    expect(blinds.details).toContain("צילון");
  });

  it("leaves lines linked to another company's profile and lines already in the calculator", () => {
    const kalil = { ...imported("W-05", "casement_window", 60, 70, "AWR75"), profileId: "kalil-5600", profileName: "5600 חלון ציר" };
    const first = priceLinesByEklienList([imported("W-06", "casement_window", 60, 70, "AWR75")], profiles, D).items[0];
    const res = priceLinesByEklienList([kalil, first], profiles, { usdToIls: 4, markupPercent: 50 });
    expect(res.count).toBe(0);
    expect(res.items[0]).toBe(kalil);
    expect(res.items[1]).toBe(first);
  });
});
