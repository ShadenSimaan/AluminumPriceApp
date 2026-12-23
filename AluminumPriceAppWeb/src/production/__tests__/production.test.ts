import { describe, expect, it } from "vitest";
import { computeFormula, evaluateFormula, normalizeFormula } from "../formula";
import { optimizeCuts, barPatterns } from "../cutting";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, effectiveCatalog, newProject, normalizeProductionState } from "../catalog";
import { computeProject } from "../compute";
import { lineSeries, suggestTemplate, templateKind, templateSashCount } from "../matching";
import type { LineItem } from "../../types";

const line = (over: Partial<LineItem>): LineItem => ({
  id: over.id ?? "l1",
  widthCm: "176",
  heightCm: "173",
  qty: "1",
  unitPrice: "1800",
  addons: [],
  subtotal: 0,
  ...over,
});

describe("formula", () => {
  it("evaluates Alumin-Packer formulas", () => {
    expect(evaluateFormula("L/2-14", { L: 1200 })).toBe(586);
    expect(evaluateFormula("(L-110)/2-120", { L: 1810 })).toBe(730);
    expect(evaluateFormula("H-282-52-250-18+12", { H: 2000 })).toBe(1410);
    expect(evaluateFormula("H1-72.5", { H1: 1000 })).toBe(927.5);
  });
  it("repairs known typing slips and reports them", () => {
    expect(normalizeFormula("l/2-14").expr).toBe("L/2-14");
    expect(normalizeFormula("L-80-75\\2").expr).toBe("L-80-75/2");
    expect(normalizeFormula("L.2-124").expr).toBe("L/2-124");
    expect(normalizeFormula("(L110)/2").expr).toBe("(L-110)/2");
    expect(normalizeFormula("L-23H").expr).toBe("L-23");
    expect(normalizeFormula("H=30").expr).toBe("30");
    expect(normalizeFormula("h-9l").expr).toBe("H-91");
    expect(normalizeFormula("2L-170").expr).toBe("2*L-170");
    expect(evaluateFormula("H7-20", { H7: 520 })).toBe(500);
    for (const raw of ["L.2-124", "(L110)/2", "L-23H"]) expect(normalizeFormula(raw).fixes.length).toBeGreaterThan(0);
  });
  it("rejects formulas that cannot be read", () => {
    expect(computeFormula("+", { L: 1 }).value).toBeNull();
    expect(computeFormula("*", { L: 1 }).value).toBeNull();
    expect(computeFormula("H2-91", { H: 1 }).error).toMatch(/H2/);
  });
});

describe("cutting optimisation", () => {
  const o = { stockMm: 6000, kerfMm: 4, trimMm: 10, minReusableMm: 500 };
  it("never exceeds the usable bar length", () => {
    const pieces = [2980, 2980, 1500, 1500, 1500, 1500, 900, 900, 400].map((l, i) => ({ lengthMm: l, label: `p${i}` }));
    const plan = optimizeCuts(pieces, o);
    for (const bar of plan.bars) {
      const used = 10 + bar.cuts.reduce((s, c) => s + c.lengthMm + 4, 0);
      expect(used).toBeLessThanOrEqual(6000 - 10);
    }
    expect(plan.bars.reduce((s, b) => s + b.cuts.length, 0)).toBe(pieces.length);
    expect(plan.bars.length).toBe(3);
  });
  it("finds the tight fit first-fit decreasing misses", () => {
    // Usable 5980: 3000+2950 fits only when kerf is counted properly (3004+2954 = 5958).
    const pieces = [3000, 2950, 2000, 2000, 1950, 1000, 1000, 1000].map((l, i) => ({ lengthMm: l, label: `p${i}` }));
    const plan = optimizeCuts(pieces, o);
    expect(plan.bars.length).toBe(3);
  });
  it("reports oversize pieces", () => {
    const plan = optimizeCuts([{ lengthMm: 6500, label: "long" }], o);
    expect(plan.bars.length).toBe(0);
    expect(plan.oversize).toHaveLength(1);
  });
  it("groups identical bars", () => {
    const pieces = Array.from({ length: 8 }, (_, i) => ({ lengthMm: 2900, label: `p${i}` }));
    const pats = barPatterns(optimizeCuts(pieces, o));
    expect(pats).toHaveLength(1);
    expect(pats[0].count).toBe(4);
  });
});

describe("catalog and matching", () => {
  const catalog = effectiveCatalog(DEFAULT_COSTING_SETTINGS);
  it("ships the Kalil catalog from Alumin-Packer", () => {
    expect(KLIL_CATALOG.profiles.length).toBeGreaterThan(600);
    expect(KLIL_CATALOG.templates.length).toBeGreaterThan(90);
    const p = KLIL_CATALOG.profiles.find((x) => x.makat === "7541");
    expect(p?.weightGm).toBe(3142);
  });
  it("reads series and opening kind", () => {
    expect(lineSeries({ profileName: "7300 זכוכית ורשת" }, catalog.series)).toBe("7300");
    expect(templateKind({ name: "חלון דריי קיפ", series: "5600" })).toBe("tilt_turn");
    expect(templateKind({ name: "דלת 2 כנפיים", series: "7300" })).toBe("door");
    expect(templateSashCount({ name: "חלון 4 כנפיים עם נושק", series: "7300" })).toBe(4);
    expect(templateSashCount({ name: "חלון 2 כנפיים זכוכית  כנף אחת רשת", series: "7300" })).toBe(2);
  });
  it("suggests a matching template", () => {
    const s = suggestTemplate(line({ profileName: "7300 זכוכית ורשת" }), catalog);
    expect(s?.template.series).toBe("7300");
    expect(s?.template.name).not.toMatch(/דלת/);
  });
});

describe("project costing", () => {
  it("computes cutting, glass, costs and profit for a 7300 sliding window", () => {
    const settings = normalizeProductionState(undefined).settings;
    const catalog = effectiveCatalog(settings);
    const project = newProject("q1", settings);
    project.lines.l1 = { templateId: "t45" }; // 7300 חלון 2 כנפיים
    const result = computeProject(
      { items: [line({ subtotal: 1800 * 1.76 * 1.73 })], taxPercentText: "18" },
      project,
      settings,
      catalog
    );
    const l1 = result.lines[0];
    expect(l1.template?.id).toBe("t45");
    // Glass: L/2-91 × H-172 → 789 × 1558, two panes.
    expect(l1.glass[0]).toMatchObject({ widthMm: 789, heightMm: 1558, qty: 2, config: "6-8-6" });
    // Priced as its build-up from the glass price list: 6 + 6 mm panes + insulated assembly = ₪180/m².
    expect(l1.glass[0].pricePerM2).toBe(180);
    expect(l1.glassCost).toBeCloseTo(0.789 * 1.558 * 2 * 180, 1);
    // The "+" formula in Alumin-Packer is reported, not guessed.
    expect(l1.issues.some((i) => i.level === "warn" && i.text.includes("5965") && i.text.includes("לא נכלל"))).toBe(true);
    expect(result.groups.find((g) => g.makat === "5975")?.plan.bars.length).toBe(1);
    expect(result.costs.aluminum).toBeGreaterThan(0);
    expect(result.revenue).toBeCloseTo(1800 * 1.76 * 1.73, 0);
    expect(result.profit).toBeCloseTo(result.revenue - result.costs.total, 6);
    // Every 7300 item has a price on the suppliers' lists: nothing is estimated.
    expect(result.costs.hardware).toBeGreaterThan(0);
    expect(result.costs.estimatedBy.hardware ?? 0).toBe(0);
    // An item without a price is estimated (never ₪0) and listed.
    const rule = { ...settings.hardwareRules.find((r) => r.series === "7300")!, id: "x", accessoryId: undefined, makat: "ZZ", name: "פריט בלי מחיר" };
    const unpriced = computeProject({ items: [line({ subtotal: 1800 * 1.76 * 1.73 })], taxPercentText: "18" }, project, { ...settings, hardwareRules: [...settings.hardwareRules, rule] }, catalog);
    expect(unpriced.costs.estimatedBy.hardware).toBeGreaterThan(0);
    expect(unpriced.costs.estimatedBy.hardware).toBeLessThan(unpriced.costs.hardware);
    expect(unpriced.estimates.some((e) => e.category === "hardware" && e.what.includes("פרזול"))).toBe(true);
    expect(unpriced.missing.some((m) => m.includes("פרזול"))).toBe(true);
  });
});

describe("aluminium pricing by system", () => {
  it("prices profiles shared from another series at the window system's kg price", () => {
    const settings = normalizeProductionState(undefined).settings;
    const catalog = effectiveCatalog(settings);
    const project = newProject("q1", settings);
    project.lines.l1 = { templateId: "t110" }; // 7600 door with a few 7000-series profiles
    const r = computeProject({ items: [line({ widthCm: "300", heightCm: "230" })], taxPercentText: "18" }, project, settings, catalog);
    expect(r.missing.some((m) => m.includes("לק״ג"))).toBe(false);
    for (const g of r.groups) expect(g.kgPrice).toBe(48);
  });
});
