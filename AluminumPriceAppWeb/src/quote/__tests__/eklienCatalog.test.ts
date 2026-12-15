import { describe, expect, it } from "vitest";
import {
  eklienCatalogPricePerM2,
  eklienConfigForSeries,
  eklienSeriesForProfile,
  eklienSeriesInText,
  missingEklienProfiles,
  repriceEklienProfiles,
} from "../eklienCatalog";
import { applyEklienToLine, EKLIEN_SERIES, findEklienSeries } from "../eklienPricing";
import { EKLEIN_ID, KLIL_ID } from "../manufacturers";
import { analyzeProfileName } from "../profileSpec";
import { parseLooseNumber } from "../pricing";
import { normalizeState } from "../../appState";
import type { LineItem } from "../../types";

const D = { usdToIls: 3.7, markupPercent: 30 };

describe("EKLIEN price list in the catalog", () => {
  it("finds the series code in a profile name, however it is written", () => {
    expect(eklienSeriesInText("EKLIEN SLM2-118 — דלת הזזה")?.id).toBe("SLM2-118");
    expect(eklienSeriesInText("slm3 182")?.id).toBe("SLM3-182");
    expect(eklienSeriesInText("חלון ציר AWR 88")?.id).toBe("AWR88");
    expect(eklienSeriesInText("SWR110-3 חלון")?.id).toBe("SWR110-3");
    expect(eklienSeriesInText("7300 זכוכית ורשת")).toBeUndefined();
    expect(eklienSeriesInText("AWR750")).toBeUndefined();
  });

  it("only EKLEIN (or company-less) profiles are price-list profiles", () => {
    expect(eklienSeriesForProfile({ id: "a", name: "EKLIEN AWR75", unitPrice: 0, manufacturerId: EKLEIN_ID })?.id).toBe("AWR75");
    expect(eklienSeriesForProfile({ id: "b", name: "AWR75", unitPrice: 0 })?.id).toBe("AWR75");
    expect(eklienSeriesForProfile({ id: "c", name: "AWR75", unitPrice: 0, manufacturerId: KLIL_ID })).toBeUndefined();
  });

  it("adds one EKLEIN profile per series, skipping series already in the catalog", () => {
    const existing = [{ id: "x", name: "EKLIEN AWR75 שלי", unitPrice: 500, manufacturerId: EKLEIN_ID }];
    const added = missingEklienProfiles(existing, D);
    expect(added.map((p) => eklienSeriesForProfile(p)?.id)).toEqual(EKLIEN_SERIES.map((s) => s.id).filter((s) => s !== "AWR75"));
    expect(added.every((p) => p.manufacturerId === EKLEIN_ID && p.spec?.confirmed)).toBe(true);
    // 200 USD × 3.7 × 1.3
    expect(added.find((p) => p.name.includes("SLM2-118"))!.unitPrice).toBe(962);
    expect(missingEklienProfiles([...existing, ...added], D)).toEqual([]);
  });

  it("re-prices the guide price when the rate or markup is saved", () => {
    const profiles = missingEklienProfiles([], D);
    const next = repriceEklienProfiles(profiles, { usdToIls: 4, markupPercent: 25 });
    expect(next.find((p) => p.name.includes("SWR90-2"))!.unitPrice).toBe(eklienCatalogPricePerM2(findEklienSeries("SWR90-2")!, { usdToIls: 4, markupPercent: 25 }));
    expect(repriceEklienProfiles(next, { usdToIls: 4, markupPercent: 25 })).toBe(next);
  });

  it("saved data gets the series once; a series deleted later stays deleted", () => {
    const first = normalizeState({ profiles: [{ id: "k", name: "7300 זכוכית ורשת", unitPrice: 1800 }] } as never);
    expect(first.profiles.filter((p) => eklienSeriesForProfile(p)).length).toBe(EKLIEN_SERIES.length);
    const withoutOne = first.profiles.filter((p) => !p.name.includes("AWR88"));
    const again = normalizeState({ ...first, profiles: withoutOne } as never);
    expect(again.profiles.some((p) => p.name.includes("AWR88"))).toBe(false);
  });

  it("a hand-typed EKLIEN profile is read as a window or door of that series", () => {
    const door = analyzeProfileName("EKLIEN SLM2-118");
    expect(door.category).toBe("door");
    expect(door.opening).toBe("sliding");
    expect(door.series).toBe("SLM2-118");
    const casementDoor = analyzeProfileName("דלת ציר AWR75");
    expect(casementDoor.category).toBe("door");
    expect(casementDoor.manufacturerId).toBe(EKLEIN_ID);
    expect(analyzeProfileName("EKLIEN AWR88 חלון").category).toBe("window");
  });

  it("choosing a series profile prices the line in the calculator", () => {
    const line = { id: "l", widthCm: "240", heightCm: "220", qty: "1", unitPrice: "962", addons: [] } as unknown as LineItem;
    const cfg = eklienConfigForSeries("SLM3-182", undefined, "sliding_door", D);
    expect(cfg.panels).toBe(3);
    const priced = applyEklienToLine(line, cfg, parseLooseNumber);
    expect(priced.priceBasis).toBe("per_unit");
    // 5.28 m² in 3 panels of 1.76 → 3 × 2.3 = 6.9 m² × 220 = 1518 USD × 3.7 × 1.3
    expect(priced.manualUnitPrice).toBe(String(Math.round(Math.round(1518 * 3.7 * 100) / 100 * 1.3)));
    // Switching series keeps the line's own choices (glass, screens).
    const switched = eklienConfigForSeries("SLM2-118", { ...cfg, glassId: "triple" }, "sliding_door", D);
    expect(switched.glassId).toBe("triple");
    expect(switched.panels).toBe(2);
    expect(eklienConfigForSeries("AWR75", undefined, undefined, D, "EKLIEN AWR75 דלת").product).toBe("door");
  });
});

describe("EKLIEN price follows the drawn shape", () => {
  // Imported here so the shape helpers load with the catalog tests.
  it("a double hinged door prices two door sashes; a fixed window none; sliding per drawn panel", async () => {
    const { createRfqItem } = await import("../../rfq/presets");
    const { eklienConfigFromShape, withEklienShape } = await import("../eklienShape");
    const base = eklienConfigForSeries("AWR75", undefined, undefined, D);
    const door = eklienConfigFromShape(base, createRfqItem({ id: "d", openingType: "hinged_door_double", unit: "cm", reference: "D1" }));
    expect(door.product).toBe("door");
    expect(door.operableSashes).toBe(2);
    const fixed = eklienConfigFromShape(base, createRfqItem({ id: "f", openingType: "fixed_window", unit: "cm", reference: "W1" }));
    expect(fixed.product).toBe("window");
    expect(fixed.operableSashes).toBe(0);
    const sliding = createRfqItem({ id: "s", openingType: "sliding_window", unit: "cm", reference: "W2" });
    const slm = eklienConfigFromShape(eklienConfigForSeries("SWR110-3", undefined, "sliding_window", D), sliding);
    expect(slm.panels).toBe(sliding.panels.length);

    // The line is re-priced: 120×220 double door = 2.64 m² × $56 + 2 × $255
    const line = { id: "l", widthCm: "120", heightCm: "220", qty: "1", unitPrice: "0", addons: [] } as unknown as LineItem;
    const priced = applyEklienToLine(line, base, parseLooseNumber);
    const withDoor = withEklienShape({ ...priced, configuration: createRfqItem({ id: "d2", openingType: "hinged_door_double", unit: "cm", reference: "D1" }) });
    expect(withDoor.eklien?.operableSashes).toBe(2);
    expect(withDoor.manualUnitPrice).toBe(String(Math.round(Math.round((2.64 * 56 + 510) * 3.7 * 100) / 100 * 1.3)));
  });
});

describe("EKLIEN settings: supplier prices changed in the catalog", () => {
  it("are used by the calculator, shown to the customer in ₪ with the markup, and reset back", async () => {
    const { applyEklienPriceOverrides, normalizeEklienPriceOverrides, computeEklienQuote, eklienPartSellText, findEklienSeries } = await import("../eklienPricing");
    const cfg = eklienConfigForSeries("AWR75", undefined, "casement_window", D);
    try {
      applyEklienPriceOverrides(normalizeEklienPriceOverrides({ series: { AWR75: { usdPerM2: 60, sashWindow: 100 } }, casementMin: { window: 1 } }));
      expect(findEklienSeries("AWR75")?.usdPerM2).toBe(60);
      const q = computeEklienQuote(cfg, 100, 100)!;
      // 1 m² minimum × $60 + 1 sash × $100
      expect(q.unitUsd).toBe(160);
      // Customer text: ₪ with the markup, no dollars.
      const text = q.parts.map((p) => eklienPartSellText(p, D)).join(" ");
      expect(text).not.toContain("$");
      expect(text).toContain(`₪${Math.round(60 * 3.7 * 1.3)}`);
      // Values equal to the printed list are not kept as changes.
      expect(normalizeEklienPriceOverrides({ glass: { nope: 3 }, options: { lowE: -1 } })).toBeUndefined();
    } finally {
      applyEklienPriceOverrides(undefined);
    }
    expect(findEklienSeries("AWR75")?.usdPerM2).toBe(56);
    expect(computeEklienQuote(cfg, 100, 100)!.unitUsd).toBe(179);
  });
});
