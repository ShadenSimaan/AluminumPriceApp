import { afterEach, describe, expect, it } from "vitest";
import type { LineItem } from "../../types";
import { buildDiagram } from "../../rfq/diagram";
import { createRfqItem, setPanelCount } from "../../rfq/presets";
import { lineSupplierCost } from "../supplierCost";
import { applyProfileToLineItem, lineAfterProfileSync } from "../windowLine";
import { eklienConfigForSeries, missingEklienProfiles } from "../eklienCatalog";
import {
  applyEklienSettings, applyEklienToLine, computeEklienQuote, DEFAULT_EKLIEN_DEFAULTS as D, defaultEklienConfig, eklienDetails, EKLIEN_SERIES, findEklienSeries,
  glassTracksOf, hasIncludedScreen, screenNeedsSolution, type EklienLineConfig,
} from "../eklienPricing";
import { drawnConfiguration, eklienConfigFromShape, withEklienDrawing } from "../eklienShape";
import { completeSupplierGaps, markSupplierGapsSeen, newSupplierGaps, removeSupplierGaps, supplierGaps } from "../supplierGap";

const cfg = (patch: Partial<EklienLineConfig>): EklienLineConfig => ({ ...defaultEklienConfig("sliding_window", D), ...patch });
const usd = (c: EklienLineConfig, w: number, h: number) => computeEklienQuote(c, w, h)!.unitUsd;
const line = (c: EklienLineConfig, w: string, h: string, shape = createRfqItem({ id: "x", openingType: "sliding_window", unit: "cm", reference: "W-01" })): LineItem =>
  applyEklienToLine({ id: "a", profileId: undefined, widthCm: w, heightCm: h, qty: "1", unitPrice: "0", addons: [], subtotal: 0, configuration: { ...shape, widthCm: Number(w), heightCm: Number(h) } } as unknown as LineItem, c, Number);
const meshLines = (l: LineItem) => {
  const count = (s: ReturnType<typeof buildDiagram>) => s.shapes.filter((x) => x.kind === "line" && x.stroke === "#64748b").length;
  return count(buildDiagram(drawnConfiguration(l)!, { width: 200, height: 150, customPlaceholder: "", showDimensions: false }));
};

afterEach(() => applyEklienSettings(undefined));

describe("EKLIEN configurations against the internal price list", () => {
  it("prices the list's own examples", () => {
    // SWR110-3 two panels under the minimum, Low-E: 3 × (102 + 5)
    expect(usd(cfg({ seriesId: "SWR110-3", panels: 2, glassOptions: ["lowE"] }), 160, 112.5)).toBe(321);
    // AWR75 80×100: 84 + 95 + 7.50 + 30 = 216.50, sold at × 5.11
    const q = computeEklienQuote(cfg({ seriesId: "AWR75", operableSashes: 1, glassOptions: ["lowE"], screens: 1 }), 80, 100)!;
    expect(q.unitUsd).toBe(216.5);
    expect(Math.round(216.5 * 5.11 * 100) / 100).toBe(1106.32);
    // SLM minimums for 2, 3, 4, 6 and 8 panels
    for (const [n, m2] of [[2, 4.6], [3, 6.9], [4, 9.2], [6, 13.8], [8, 18.4]]) expect(computeEklienQuote(cfg({ seriesId: "SLM2-118", panels: n }), 100, 200)!.chargeableM2).toBe(m2);
  });

  it("holds each panel to the minimum when the panels are not equal", () => {
    const equal = computeEklienQuote(cfg({ seriesId: "SLM2-118", panels: 2 }), 300, 200)!;
    expect(equal.chargeableM2).toBe(6);
    // 4.5 m² and 1.5 m² (charged 2.3)
    expect(computeEklienQuote(cfg({ seriesId: "SLM2-118", panels: 2, panelShares: [0.75, 0.25] }), 300, 200)!.chargeableM2).toBe(6.8);
  });

  it("starts a three-track window with two glass panels and the screen on the third track", () => {
    const s = findEklienSeries("SWR110-3")!;
    const c = defaultEklienConfig("sliding_window", D);
    expect(c).toMatchObject({ seriesId: "SWR110-3", panels: 2 });
    expect([glassTracksOf(s, c), hasIncludedScreen(s, c)]).toEqual([2, true]);
    expect(eklienConfigForSeries("SWR110-3", cfg({ seriesId: "SLM3-182", panels: 3 }), undefined, D).panels).toBe(2);
    // A third glass panel takes the track: another screen has to be chosen, and it is charged once.
    const three = { ...c, panels: 3 };
    expect(hasIncludedScreen(s, three)).toBe(false);
    expect(screenNeedsSolution(s, three)).toBe(true);
    expect(computeEklienQuote(three, 300, 150)!.confirm.some((t) => /מסילת הרשת/.test(t))).toBe(true);
    const folding = { ...three, foldingMesh: true };
    expect(screenNeedsSolution(s, folding)).toBe(false);
    expect(computeEklienQuote(folding, 300, 150)!.parts.filter((p) => /רשת/.test(p.name))).toHaveLength(1);
    expect(screenNeedsSolution(s, { ...three, noScreen: true })).toBe(false);
    expect(eklienDetails(three)).not.toContain("כלולה");
    // The included screen itself never costs anything.
    expect(computeEklienQuote(c, 200, 150)!.parts.some((p) => /רשת/.test(p.name))).toBe(false);
  });

  it("charges every lift & slide set and electric panel, and asks how many when it was not said", () => {
    const door = cfg({ seriesId: "SLM3-182", panels: 3, liftSlide: true, liftSlideSet: "gu-1" });
    const plain = usd({ ...door, liftSlide: false }, 300, 230);
    expect(usd(door, 300, 230) - plain).toBeCloseTo(425, 2);
    expect(computeEklienQuote(door, 300, 230)!.confirm.some((t) => /כמה ערכות/.test(t))).toBe(true);
    expect(usd({ ...door, liftSlideCount: 2 }, 300, 230) - plain).toBeCloseTo(850, 2);
    expect(usd({ ...door, liftSlideSet: "yihuijia-electric", liftSlideCount: 2 }, 300, 230) - plain).toBeCloseTo(5500, 2);
  });

  it("offers series 86 without inventing a price", () => {
    expect(EKLIEN_SERIES).toHaveLength(7);
    const c = cfg({ seriesId: "SERIES86", operableSashes: 1 });
    const q = computeEklienQuote(c, 100, 120)!;
    expect(q.unpriced).toBe(true);
    expect(q.confirm.join()).toMatch(/לא אושרו/);
    const swr = line(cfg({}), "200", "150");
    const l = applyEklienToLine(swr, c, Number);
    expect(l.manualUnitPrice).toBe("");
    expect(applyEklienToLine({ ...l, manualUnitPrice: "900" }, { ...c, glassOptions: ["lowE"] }, Number).manualUnitPrice).toBe("900");
    expect(lineSupplierCost(l)?.unitCostIls).toBeDefined();
    applyEklienSettings({ prices: { series: { SERIES86: { usdPerM2: 90, sashWindow: 100 } } } });
    expect(computeEklienQuote(c, 100, 150)!.unitUsd).toBe(90 * 1.5 + 100);
    // Saved catalogs get only the new series; a deleted one stays deleted.
    expect(missingEklienProfiles([], D, 1).map((p) => p.id)).toEqual(["eklien-SERIES86"]);
    expect(missingEklienProfiles([], D)).toHaveLength(7);
  });

  it("draws the chosen screen as a mesh, and follows the panels", () => {
    const with3rd = line(cfg({}), "200", "150");
    expect(meshLines(with3rd)).toBeGreaterThan(10);
    expect(meshLines({ ...with3rd, eklien: { ...with3rd.eklien!, noScreen: true } })).toBe(0);
    const three = withEklienDrawing({ ...with3rd, eklien: { ...with3rd.eklien!, panels: 3 } });
    expect(three.configuration!.panels).toHaveLength(3);
    expect(meshLines(three)).toBe(0);
    expect(meshLines({ ...three, eklien: { ...three.eklien!, retractableScreen: "m2" } })).toBeGreaterThan(10);
    const casement = line(cfg({ seriesId: "AWR75", operableSashes: 1, screens: 1, tiltTurn: true }), "100", "120", createRfqItem({ id: "c", openingType: "casement_window", unit: "cm", reference: "W-02" }));
    expect(withEklienDrawing(casement).configuration!.openingType).toBe("tilt_turn_window");
    expect(meshLines(casement)).toBeGreaterThan(10);
    expect(eklienConfigFromShape(cfg({}), setPanelCount(with3rd.configuration!, 4)).panels).toBe(4);
  });
});

describe("the supplier's price against the calculated one", () => {
  const quoted = (seriesInQuote: string, price: number): LineItem => {
    const shape = createRfqItem({ id: "d", openingType: "sliding_door", unit: "cm", reference: "W-50" });
    const l = line(cfg({ seriesId: "SLM3-182", panels: 6, glassOptions: ["lowE"], blinds: true, blindsMotors: 6 }), "600", "240", { ...shape, glassSpec: { ...shape.glassSpec, coatings: ["low_e", "uv"] } });
    return { ...l, supplierCost: { supplierName: "EKLIEN", requestId: "r", reference: "W-50", currency: "USD", unitPriceOriginal: price, screenPriceOriginal: 0, lineTotalOriginal: price, exchangeRateToIls: 3.65, unitCostIls: price * 3.65, markupPercent: 40, widthCm: 600, heightCm: 240, quantity: 1, profileSeries: seriesInQuote, convertedAt: 0, source: "supplier_quote" } } as LineItem;
  };
  const list = usd(cfg({ seriesId: "SLM3-182", panels: 6, glassOptions: ["lowE"], blinds: true, blindsMotors: 6 }), 600, 240);

  it("names what has no price on the list, adds the difference, and takes it back", () => {
    const l = quoted("SLM3-182", list + 500);
    const [g] = supplierGaps([l]);
    expect(g).toMatchObject({ status: "missing", reference: "W-50", usd: 500, sellIls: 2555 });
    expect(g.missing.join()).toMatch(/UV/);
    const [done] = completeSupplierGaps([l]);
    expect(Number(done.manualUnitPrice)).toBe(Math.round(Math.round((list + 500) * 365) / 100 * 1.4));
    expect(done.eklien!.extraNote).toMatch(/UV/);
    expect(done.details).not.toMatch(/השלמה/);
    expect(supplierGaps([done])[0].status).toBe("done");
    expect(removeSupplierGaps([done])[0].manualUnitPrice).toBe(l.manualUnitPrice);
  });

  it("tells about a difference once, and again only when it is another one", () => {
    const l = quoted("SLM3-182", list + 500);
    expect(newSupplierGaps([l])).toHaveLength(1);
    expect(newSupplierGaps(completeSupplierGaps([l]))).toHaveLength(0);
    const [seen] = markSupplierGapsSeen([l]);
    expect(newSupplierGaps([seen])).toHaveLength(0);
    expect(seen.manualUnitPrice).toBe(l.manualUnitPrice);
    expect(newSupplierGaps([{ ...seen, supplierCost: { ...seen.supplierCost!, unitPriceOriginal: list + 700 } }])).toHaveLength(1);
    expect(newSupplierGaps([{ ...l, profileId: "alumil" }])).toHaveLength(0);
  });

  it("drops the EKLIEN options when another company's profile is chosen, and keeps them on an EKLIEN one", () => {
    const l = applyEklienToLine(quoted("SLM3-182", list), cfg({ seriesId: "AWR75" }), Number);
    const other = applyProfileToLineItem(l, { id: "a", name: "M9660", unitPrice: 2000, manufacturerId: "mfr-alumil" });
    expect(other.eklien).toBeUndefined();
    expect(other.details).toBe("");
    const opened = lineAfterProfileSync({ ...l, unitPrice: "1900", manualUnitPrice: undefined }, { id: "a", name: "M9660", unitPrice: 2000, manufacturerId: "mfr-alumil" }, true);
    expect(opened.eklien).toBeUndefined();
    expect(opened.unitPrice).toBe("1900");
    expect(applyProfileToLineItem(l, { id: "e", name: "EKLIEN AWR75", unitPrice: 1, manufacturerId: "mfr-eklein" }).eklien).toBeDefined();
  });

  it("leaves a window alone that changed after the quote, and costs it by the list", () => {
    const l = quoted("AWR75", 1332.66);
    expect(supplierGaps([l])[0].status).toBe("changed");
    expect(completeSupplierGaps([l])[0]).toBe(l);
    expect(lineSupplierCost(l)!.unitPriceOriginal).toBe(list);
    expect(lineSupplierCost(quoted("SLM3-182", 1332.66))!.unitPriceOriginal).toBe(1332.66);
  });
});
