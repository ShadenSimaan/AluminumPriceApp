import { describe, expect, it } from "vitest";
import { DEFAULT_COSTING_SETTINGS, effectiveCatalog } from "../catalog";
import { resolveTemplateCuts, shapeKey } from "../cutShapes";
import { evaluateFormula } from "../formula";
import { ALUMIL_SYSTEM, alumilInfo } from "../alumilSystem";

const catalog = effectiveCatalog({ ...DEFAULT_COSTING_SETTINGS });

describe("Alumil S350 catalogue layer", () => {
  it("adds the S350 profiles with the catalogue weights", () => {
    const byMakat = (m: string) => [...catalog.profiles.values()].find((p) => p.series === "S350" && p.makat === m);
    expect(byMakat("S352")?.weightGm).toBe(1610);
    expect(byMakat("S384")?.weightGm).toBe(1625);
    expect(byMakat("S398")?.weightGm).toBe(2145);
    expect(byMakat("S384")?.supplier).toBe("Alumil");
    expect(byMakat("S384")?.stockLengthMm).toBe(6000);
    expect(alumilInfo("s362")?.use).toBe("INTERLOCK PROFILE");
  });

  it("keeps the workshop's own s350 (S350 LT) profiles untouched", () => {
    expect(catalog.profiles.get("p678")?.makat).toBe("s35398");
    expect(catalog.templates.find((t) => t.id === "t115")).toBeTruthy();
  });

  it("every template part refers to a catalog profile and evaluates", () => {
    for (const t of ALUMIL_SYSTEM.templates) {
      expect(catalog.templates.find((x) => x.id === t.id)).toBeTruthy();
      for (const p of t.parts) {
        expect(catalog.profiles.get(p.profileId), `${t.id} ${p.profileId}`).toBeTruthy();
        expect(evaluateFormula(p.eq, { L: 3000, H: 2200 })).toBeGreaterThan(0);
      }
      for (const g of t.glass) expect(evaluateFormula(g.eqW, { L: 3000, H: 2200 })).toBeGreaterThan(0);
    }
  });

  it("two-sash S352 (catalogue p46): mitred frame and sashes, square hook, catalogue source", () => {
    const t = catalog.templates.find((x) => x.id === "at-s350-p46")!;
    const cuts = resolveTemplateCuts(t, (id) => catalog.profiles.get(id));
    const at = (makat: string, axis: string) => cuts[t.parts.findIndex((p) => catalog.profiles.get(p.profileId)?.makat === makat && p.label === axis)]!;
    expect(shapeKey(at("S352", "L").shape)).toBe("45t|45t");
    expect(shapeKey(at("S352", "H").shape)).toBe("45b|45b");
    expect(shapeKey(at("S384", "H").shape)).toBe("45b|45b");
    expect(shapeKey(at("S362", "H").shape)).toBe("90|90");
    expect(at("S362", "H").status).toBe("catalog");
    expect(at("S362", "H").source).toBe("Alumil S350 · עמ׳ 46");
    // Sw = Fw/2 + 9.7; Sh = Fh - 62.2; hook = Sh - 70
    expect(evaluateFormula(t.parts.find((p) => p.label === "L" && p.eq.startsWith("L/2"))!.eq, { L: 2000, H: 1500 })).toBeCloseTo(1009.7);
    expect(evaluateFormula(t.parts.find((p) => p.profileId.endsWith("S362"))!.eq, { L: 2000, H: 1500 })).toBeCloseTo(1367.8);
  });
});
