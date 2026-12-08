import { describe, expect, it } from "vitest";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog, linkCatalog } from "../catalog";
import { profileUnitCost, profileUnitCosts, SAMPLE_WASTE } from "../profileUnitCost";
import { organizeProfiles } from "../../quote/profileSpec";
import type { Profile } from "../../types";

const settings = DEFAULT_COSTING_SETTINGS;
const catalog = effectiveCatalog(settings);
const raw: Profile[] = [
  { id: "a", name: "7300 זכוכית ורשת", unitPrice: 1800 },
  { id: "b", name: "4300 זכוכית", unitPrice: 1400 },
  { id: "c", name: "שירות תיקון", unitPrice: 300 },
];
const profiles = organizeProfiles(raw, linkCatalog(settings));

describe("expense of 1 m² per profile", () => {
  it("costs a 1 × 1 m window of the profile, part by part", () => {
    const cost = profileUnitCost(profiles[0], settings, catalog, profiles);
    expect(cost.total).toBeGreaterThan(0);
    expect(cost.total).toBeCloseTo(cost.parts.reduce((s, p) => s + p.amount, 0), 6);
    expect(cost.parts.map((p) => p.category)).toContain("aluminum");
    expect(cost.parts.map((p) => p.category)).toContain("glass");
    expect(cost.profit).toBeCloseTo(1800 - cost.total, 6);
    expect(cost.margin).toBeCloseTo((1800 - cost.total) / 1800, 6);
    for (const p of cost.parts) expect(p.estimated).toBeLessThanOrEqual(p.amount + 1e-9);
  });

  it("uses a waste allowance, not the whole bars a single window would buy", () => {
    const cost = profileUnitCost(profiles[0], settings, catalog, profiles);
    const alu = cost.parts.find((p) => p.category === "aluminum")!;
    // A 1 m² window cuts a few metres of profile; whole 6 m bars of every makat would cost far more.
    if (cost.templateName) expect(alu.amount).toBeLessThan(2000);
    expect(SAMPLE_WASTE).toBeGreaterThan(0);
  });

  it("computes every profile without throwing and keys them by id", () => {
    const all = profileUnitCosts(profiles, settings, catalog);
    expect([...all.keys()].sort()).toEqual(["a", "b", "c"]);
  });

  it("follows the production price list: a higher labour rate raises the expense", () => {
    const base = profileUnitCost(profiles[1], settings, catalog, profiles).total;
    const dearer = { ...settings, labor: { ...settings.labor, manufacturingPerM2: settings.labor.manufacturingPerM2 + 500 } };
    expect(profileUnitCost(profiles[1], dearer, effectiveCatalog(dearer), profiles).total).toBeGreaterThan(base);
  });
});
