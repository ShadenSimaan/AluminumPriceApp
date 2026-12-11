import { describe, expect, it } from "vitest";
import { toCustomerPdfItem } from "../customerPayload";
import {
  applyEklienToLine,
  computeEklienQuote,
  defaultEklienConfig,
  eklienProfileName,
  type EklienLineConfig,
} from "../eklienPricing";
import { lineTotal, parseLooseNumber } from "../pricing";
import type { LineItem } from "../../types";

const D = { usdToIls: 3.7, markupPercent: 30 };

function cfg(patch: Partial<EklienLineConfig>): EklienLineConfig {
  return { ...defaultEklienConfig(undefined, D), ...patch };
}

describe("EKLIEN price list", () => {
  it("sliding: price per m² with the minimum per panel", () => {
    // 2.4 × 2.2 m = 5.28 m², 2 panels of 2.64 m² (> 2.3 min) → 5.28 × 200
    const q = computeEklienQuote(cfg({ seriesId: "SLM2-118", panels: 2 }), 240, 220)!;
    expect(q.chargeableM2).toBe(5.28);
    expect(q.unitUsd).toBe(1056);
    // 1.2 × 1.0 m in 3 panels of 0.4 m² → 3 × 1.5 m² (SWR110-3)
    const small = computeEklienQuote(cfg({ seriesId: "SWR110-3", panels: 3 }), 120, 100)!;
    expect(small.chargeableM2).toBe(4.5);
    expect(small.unitUsd).toBe(459);
  });

  it("casement: fixed rate, minimum per unit, sashes, screens, glass and options", () => {
    const q = computeEklienQuote(
      cfg({ seriesId: "AWR75", product: "window", operableSashes: 2, screens: 2, glassId: "triple", glassOptions: ["lowE", "argon"] }),
      100,
      100
    )!;
    // 1 m² → 1.5 m² minimum; 1.5×56 + 2×95 + (27−18)×1.5 + 5×1.5 + 2×1.5 + 2×30
    expect(q.chargeableM2).toBe(1.5);
    expect(q.unitUsd).toBe(84 + 190 + 13.5 + 7.5 + 3 + 60);
    expect(q.unitCostIls).toBe(Math.round(q.unitUsd * 3.7 * 100) / 100);
    expect(q.unitSellIls).toBe(Math.round(q.unitCostIls * 1.3));
    const door = computeEklienQuote(cfg({ seriesId: "AWR88", product: "door", operableSashes: 2, screens: 1 }), 160, 220)!;
    expect(door.unitUsd).toBe(Math.round((3.52 * 80 + 2 * 275 + 147) * 100) / 100);
  });

  it("SWR110-3 includes its screen; standard glass adds nothing", () => {
    const q = computeEklienQuote(cfg({ seriesId: "SWR110-3", panels: 2, screens: 3 }), 200, 150)!;
    expect(q.parts).toHaveLength(1);
  });

  it("writes the price and name into the line, and keeps the costs off the customer document", () => {
    const line: LineItem = { id: "l1", widthCm: "100", heightCm: "100", qty: "2", unitPrice: "450", addons: [], subtotal: 0, profileId: "p1" };
    const c = cfg({ seriesId: "AWR75", operableSashes: 1, markupPercent: 25 });
    const next = applyEklienToLine(line, c, parseLooseNumber);
    const q = computeEklienQuote(c, 100, 100)!;
    expect(next.profileName).toBe("חלון ציר · EKLIEN · AWR75");
    expect(next.profileId).toBeUndefined();
    expect(next.priceBasis).toBe("per_unit");
    expect(next.manualUnitPrice).toBe(String(q.unitSellIls));
    expect(lineTotal(next)).toBe(q.unitSellIls * 2);
    expect(next.details).toContain("פרזול HOPO");
    const pdf = toCustomerPdfItem(next) as unknown as Record<string, unknown>;
    expect(pdf.eklien).toBeUndefined();
    expect(JSON.stringify(pdf)).not.toContain("markupPercent");
  });

  it("keeps details the estimator wrote", () => {
    const line: LineItem = { id: "l2", widthCm: "100", heightCm: "100", qty: "1", unitPrice: "0", addons: [], subtotal: 0, details: "טקסט שלי" };
    expect(applyEklienToLine(line, cfg({}), parseLooseNumber).details).toBe("טקסט שלי");
  });

  it("names the product from the series and sashes", () => {
    expect(eklienProfileName(cfg({ seriesId: "SLM3-182" }))).toBe("דלת הזזה · EKLIEN · SLM3-182");
    expect(eklienProfileName(cfg({ seriesId: "AWR75", product: "door", operableSashes: 2 }))).toBe("דלת ציר דו־כנפית · EKLIEN · AWR75");
    expect(eklienProfileName(cfg({ seriesId: "AWR75", operableSashes: 0 }))).toBe("חלון קבוע · EKLIEN · AWR75");
  });
});
