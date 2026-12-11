import { existsSync } from "fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_COSTING_SETTINGS, KLIL_CATALOG, PROFILE_CORRECTIONS, effectiveCatalog } from "../catalog";
import { computeFormula } from "../formula";
import { KLIL_SYSTEM, klilImageUrl, klilInfo, klilKey } from "../klilSystem";
import { templateKind, templateSashCount } from "../matching";
import { makatImageUrl } from "../profileImages";

const catalog = effectiveCatalog(DEFAULT_COSTING_SETTINGS);
const template = (name: string) => catalog.templates.find((t) => t.series === "2600" && t.name.includes(name))!;
const cuts = (name: string, L: number, H: number) =>
  template(name).parts.map((p) => ({ makat: catalog.profiles.get(p.profileId)!.makat, label: p.label, mm: computeFormula(p.eq, { L, H }).value, qty: p.qty }));

describe("Klil professional-centre data", () => {
  it("matches makats written with or without Klil's leading zero", () => {
    expect(klilKey(" 07704 ")).toBe("7704");
    expect(klilInfo("7704")?.name).toBe("כנף");
    expect(klilInfo("07704")?.weightGm).toBe(2547);
  });

  it("bundles a picture file for every Klil makat it points to", () => {
    for (const makat of ["7704", "7717", "66002", "5987"]) {
      const url = klilImageUrl(makat)!;
      expect(url, makat).toMatch(/^\/klil\//);
      expect(existsSync(`public${url}`), url).toBe(true);
    }
  });

  it("keeps the data and drawing of a makat that Alumin-Packer uses for another item", () => {
    // 4400 "כנף פתיחה פנימה" 5264 is a glazing bead on the Klil website.
    const m = KLIL_SYSTEM.mismatches.find((x) => x.makat === "5264")!;
    expect(m.klilName).toContain("סרגל");
    expect(klilInfo("5264")).toBeUndefined();
    expect(makatImageUrl("5264")).not.toMatch(/^\/klil\//);
    const p = catalog.profiles.get(m.id)!;
    expect(p.weightGm).toBe(852);
  });

  it("takes Klil's weight under the user's own edits", () => {
    const id = Object.keys(PROFILE_CORRECTIONS).find((k) => KLIL_CATALOG.profiles.find((p) => p.id === k)?.makat === "2943")!;
    expect(catalog.profiles.get(id)!.weightGm).toBe(976);
    const edited = effectiveCatalog({ ...DEFAULT_COSTING_SETTINGS, profileOverrides: { [id]: { weightGm: 400 } } });
    expect(edited.profiles.get(id)!.weightGm).toBe(400);
  });

  it("adds the Klil series the app did not have", () => {
    for (const s of ["2600", "1600", "7800", "5500", "9200"]) expect(catalog.series, s).toContain(s);
    const p2600 = [...catalog.profiles.values()].filter((p) => p.series === "2600");
    expect(p2600.length).toBeGreaterThanOrEqual(46);
    expect(p2600.find((p) => p.makat === "07717")?.weightGm).toBe(333);
    // The website prints 07825 as 213 g/m; the series catalog (and its 25.7×3.8 section) says 123.
    expect(p2600.find((p) => p.makat === "07825")?.weightGm).toBe(123);
    expect(catalog.accessories.filter((a) => a.series === "2600" && a.image?.startsWith("/klil/")).length).toBeGreaterThan(70);
  });
});

describe("2600 lift-and-slide templates (Klil series catalog, chapter ב)", () => {
  it("are doors with the sash count of their name", () => {
    const ts = catalog.templates.filter((t) => t.series === "2600");
    expect(ts).toHaveLength(7);
    for (const t of ts) expect(templateKind(t), t.name).toBe("door");
    expect(templateSashCount(template("2 נתיבים 2 כנפיים – זיגוג 24"))).toBe(2);
    expect(templateSashCount(template("3 נתיבים 3 כנפיים – זיגוג 24"))).toBe(3);
    expect(templateSashCount(template("כנף אחת וקבוע צד"))).toBe(1);
  });

  it("cuts every part of every template", () => {
    for (const t of catalog.templates.filter((x) => x.series === "2600")) {
      for (const p of t.parts) {
        expect(catalog.profiles.get(p.profileId), `${t.name} ${p.profileId}`).toBeTruthy();
        const r = computeFormula(p.eq, { L: 3000, H: 2400 });
        expect(r.error, `${t.name} ${p.eq}`).toBeUndefined();
        expect(r.value!, `${t.name} ${p.eq}`).toBeGreaterThan(0);
      }
      for (const g of t.glass) expect(computeFormula(g.eqW, { L: 3000, H: 2400 }).value!).toBeGreaterThan(0);
    }
  });

  it("follows the page ב-2 table: 2 lanes, 2 sashes, 24 mm glazing", () => {
    const c = cuts("2 נתיבים 2 כנפיים – זיגוג 24", 3000, 2400);
    expect(c).toContainEqual({ makat: "07707", label: "מסילה עליונה", mm: 2943, qty: 1 });
    expect(c).toContainEqual({ makat: "07705", label: "שולב צר ל-2 כנפיים", mm: 2294, qty: 2 });
    expect(c).toContainEqual({ makat: "07704", label: "כנף – רוחב", mm: 1516, qty: 4 });
    expect(c).toContainEqual({ makat: "07717", label: "סרגל זיגוג – גובה לשולב חיצוני", mm: 2223, qty: 1 });
    const g = template("2 נתיבים 2 כנפיים – זיגוג 24").glass[0];
    expect([computeFormula(g.eqW, { L: 3000, H: 2400 }).value, computeFormula(g.eqH, { L: 3000, H: 2400 }).value, g.qty]).toEqual([1392, 2213, 2]);
  });

  it("reads 2L/3 and the screen height H1 = H-6 of the page ב-12 table", () => {
    const c = cuts("3 כנפיים זכוכית + רשת", 4500, 2400);
    expect(c).toContainEqual({ makat: "07825", label: "מכסה למסילה תחתונה", mm: 2905, qty: 1 });
    expect(c).toContainEqual({ makat: "07631", label: "כנף רשת – גובה (H1-40)", mm: 2354, qty: 4 });
    expect(c).toContainEqual({ makat: "07630", label: "מזוזה 2 נתיבים (רשת, H1)", mm: 2394, qty: 2 });
  });
});
